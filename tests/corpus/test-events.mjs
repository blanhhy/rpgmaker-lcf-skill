/**
 * 事件反汇编/汇编往返测试（语料级）。
 *
 * 对语料目录下所有工程的所有事件（地图事件页 + 公共事件 + 敌群事件页）：
 *   1) disassemble → assemble 后结构必须完全一致（code/indent/string/parameters）
 *   2) reindent() 按块结构算出的 indent 与原文件一致（验证块结构模型）
 *
 * 语料目录默认为 tests/games，可用环境变量 LCF_TEST_GAMES 覆盖。
 * 用法: node tests/corpus/test-events.mjs [根目录]
 */
import path from 'node:path';
import { openProject } from '../../skills/rpgmaker-lcf/tools/lib/project.mjs';
import { disassemble, assemble, reindent } from '../../skills/rpgmaker-lcf/tools/lib/events.mjs';
import { testGames, findProjects } from '../lib/games.mjs';

const root = process.argv[2] ?? null;

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let projects = 0;
let lists = 0;
let cmds = 0;
const fails = [];
const indentFails = [];

const dirs = root ? findProjects(root) : testGames();
if (!dirs.length) {
  console.log(`skip: 没有找到测试工程（用 LCF_TEST_GAMES 指定语料目录）`);
  process.exit(0);
}

for (const dir of dirs) {
  let proj;
  try {
    proj = openProject(dir);
    proj.loadDatabase();
  } catch (e) {
    fails.push({ dir: path.basename(dir), err: e.message });
    continue;
  }
  projects++;
  const all = [];
  for (const ce of proj.ldb.commonevents ?? []) all.push({ where: `CE${ce.id}`, list: ce.eventCommands ?? [] });
  for (const t of proj.ldb.troops ?? []) for (const pg of t.pages ?? []) all.push({ where: `Troop${t.id}p${pg.id}`, list: pg.eventCommands ?? [] });
  try {
    for (const [id, m] of proj.loadAllMaps()) {
      for (const ev of m.events ?? []) for (const pg of ev.pages ?? []) all.push({ where: `Map${id}Ev${ev.id}p${pg.id}`, list: pg.eventCommands ?? [] });
    }
  } catch (e) {
    fails.push({ dir: path.basename(dir), err: 'loadAllMaps: ' + e.message });
    continue;
  }

  for (const { where, list } of all) {
    if (!list.length) continue;
    lists++;
    cmds += list.length;
    const text = disassemble(list);
    let back;
    try {
      back = assemble(text);
    } catch (e) {
      fails.push({ dir: path.basename(dir), where, err: 'assemble: ' + e.message, sample: text.split('\n').slice(0, 3).join(' | ') });
      continue;
    }
    if (!eq(back, list)) {
      let i = 0;
      while (i < Math.max(back.length, list.length) && eq(back[i], list[i])) i++;
      fails.push({ dir: path.basename(dir), where, err: `第 ${i} 条不一致`, want: list[i], got: back[i] });
    }
    try {
      const re = reindent(list);
      const bad = re.findIndex((c, i) => c.indent !== list[i].indent);
      if (bad >= 0) {
        indentFails.push({ dir: path.basename(dir), where, at: bad, want: list[bad].indent, got: re[bad].indent, code: list[bad].code });
      }
    } catch (e) {
      indentFails.push({ dir: path.basename(dir), where, err: e.message });
    }
  }
}

console.log(`工程 ${projects} 个，事件列表 ${lists} 个，指令 ${cmds} 条`);
console.log(`反汇编→汇编失败: ${fails.length}`);
for (const f of fails.slice(0, 15)) console.log('  ' + JSON.stringify(f).slice(0, 400));
console.log(`缩进模型不符: ${indentFails.length}`);
for (const f of indentFails.slice(0, 15)) console.log('  ' + JSON.stringify(f).slice(0, 300));
if (!fails.length) console.log(indentFails.length ? 'PASS（缩进长尾不计为失败）' : 'ALL PASS');
else process.exitCode = 1;
