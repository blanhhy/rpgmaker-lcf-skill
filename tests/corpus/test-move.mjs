// 移动路线编解码往返测试：对语料里所有 11330 指令做 decode→encode 比对。
// 语料目录默认 tests/games，可用 LCF_TEST_GAMES 覆盖。
import path from 'node:path';
import { openProject } from '../../skills/rpgmaker-lcf/tools/lib/project.mjs';
import { codecFor } from '../../skills/rpgmaker-lcf/tools/lib/codecs.mjs';
import { decodeRoute, encodeRoute, routeToText } from '../../skills/rpgmaker-lcf/tools/lib/move.mjs';
import { testGames } from '../lib/games.mjs';

const games = testGames();
if (!games.length) {
  console.log('skip: 没有找到测试工程（用 LCF_TEST_GAMES 指定语料目录）');
  process.exit(0);
}

let total = 0, ok = 0, bad = 0, samples = [];
const badSamples = [];

for (const dir of games) {
  let proj;
  try { proj = openProject(dir); } catch { continue; }
  const codec = codecFor(proj.encodings.text);
  const encodeText = (s) => codec.encode(s);
  const decodeText = (b) => codec.decode(b);
  proj.loadDatabase();
  const lists = [];
  for (const ce of proj.ldb.commonevents ?? []) lists.push(ce.eventCommands ?? []);
  for (const t of proj.ldb.troops ?? []) for (const p of t.pages ?? []) lists.push(p.eventCommands ?? []);
  try {
    for (const m of proj.loadAllMaps()) {
      for (const ev of m.events ?? []) for (const p of ev.pages ?? []) lists.push(p.eventCommands ?? []);
    }
  } catch { /* 跳过坏地图 */ }

  for (const cmds of lists) {
    for (const c of cmds) {
      if (c.code !== 11330) continue;
      total++;
      const ints = c.parameters.slice(4);
      const route = decodeRoute(ints, decodeText);
      const back = encodeRoute(route, encodeText);
      const same = back.length === ints.length && back.every((v, i) => v === ints[i]);
      if (same) ok++;
      else {
        bad++;
        if (badSamples.length < 5) badSamples.push({ dir, ints, back, route });
      }
      if (samples.length < 3) samples.push({ dir: path.basename(dir), route, text: routeToText(route) });
    }
  }
}

console.log(`工程数 ${games.length}；11330 指令 ${total}；往返一致 ${ok}；不一致 ${bad}`);
for (const s of samples) {
  console.log(`\n--- 样例 ${s.dir} ---`);
  console.log(s.text);
}
if (bad) {
  console.log('\n=== 失败样例 ===');
  for (const b of badSamples) {
    console.log(b.dir);
    console.log('原 ', JSON.stringify(b.ints));
    console.log('新 ', JSON.stringify(b.back));
    console.log('解 ', JSON.stringify(b.route));
  }
}
if (!total) console.log('skip: 语料里没有 11330 指令');
process.exit(bad ? 1 : 0);
