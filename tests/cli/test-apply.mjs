#!/usr/bin/env node
// text 导出 → 改译文 → apply 写回 → 读回，验证翻译流程与路径语义。
// 用合成工程，不依赖本机任何真实游戏。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildFixture } from '../lib/fixture.mjs';
import { CLI } from '../lib/cli.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lcf-apply-'));
const game = buildFixture(path.join(tmp, 'game'));

const lcf = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args, '--unicode'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout;
};

let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };

// 1. 按事件过滤导出
const items = JSON.parse(lcf('text', game, '--map', '1', '--event', '1', '--json'));
check('按事件过滤只导出该事件', items.every((x) => x.loc.startsWith('lmu:1.events[1].')));
check('导出包含 eventCommands', items.some((x) => x.loc.includes('eventCommands[')));

// 2. 改一条译文写回
const target = items.find((x) => x.loc.includes('eventCommands') && x.text.length);
target.translation = '自动化测试译文';
const patch = path.join(tmp, 'patch.json');
fs.writeFileSync(patch, JSON.stringify([target], null, 1));
lcf('apply', game, patch);
const back = JSON.parse(lcf('get', game, target.loc));
check('apply 写回成功', back === '自动化测试译文');

// 3. 路径语义
check('pages[#0] 按位置可读', lcf('get', game, 'lmu:1.events[1].pages[#0].trigger').trim().length > 0);
const r = spawnSync(process.execPath, [CLI, 'get', game, 'lmu:1.events[1].pages[0].trigger', '--unicode'], { encoding: 'utf8' });
check('pages[0] 给出可用提示', r.status !== 0 && /\[#0\]/.test(r.stderr));

// 4. 自检仍通过（未改文件透传）
try { lcf('check', game); check('check 退出码 0（无 error）', true); } catch { check('check 退出码 0（无 error）', false); }

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
