// 查询类命令（plot / refs / codes / flow / ev）的冒烟测试，跑在合成工程上。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFixture } from '../lib/fixture.mjs';
import { run, createSuite } from '../lib/cli.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lcf-query-'));
const GAME = buildFixture(path.join(tmp, 'game'));

const { t, assert, done } = createSuite();

t('plot 按地图提取台词', () => {
  const out = run('plot', GAME, '--map', '1').out;
  assert(out.includes('地图 1'), '缺少地图标题');
  assert(/台词 \d+ 条/.test(out), '缺少台词统计');
});

t('plot 全局按地图输出', () => {
  const out = run('plot', GAME).out;
  assert(out.includes('公共事件'), '缺少公共事件段落');
  assert(/共 \d+ 处，台词 \d+ 条/.test(out), '缺少统计行');
});

t('refs 变量能列出引用', () => {
  const out = run('refs', GAME, 'var', '1').out;
  assert(/共 \d+ 处引用/.test(out), '缺少引用统计');
  assert(out.includes('12010'), '应至少有一条条件分歧引用变量 1');
});

t('refs 开关包含事件页出现条件', () => {
  const out = run('refs', GAME, 'sw', '1').out;
  assert(out.includes('出现条件'), '应列出事件页的出现条件');
  assert(out.includes('10210'), '应同时列出开关操作指令');
});

t('flow 输出起点与跳转', () => {
  const out = run('flow', GAME).out;
  assert(out.includes('起点'), '缺少起点');
  assert(/共 \d+ 条跳转/.test(out), '缺少跳转统计');
});

t('ev 带行号，evset 能读回', () => {
  const out = run('ev', GAME, '--ce', '3').out;
  assert(/^\s*1\|/m.test(out), '事件反汇编应带行号');
  const f = path.join(tmp, 'ev.txt');
  fs.writeFileSync(f, out, 'utf8');
  const back = run('evset', GAME, f, '--ce', '3', '--dry');
  assert(back.code === 0 && back.out.trim().length > 0, 'evset 应能解析带行号的文本');
});

t('refs 未知类型报错', () => {
  const r = run('refs', GAME, 'nope', '1');
  assert(r.code !== 0 && /switch|var|item|actor/.test(r.err + r.out), '错误信息应说明可用类型');
});

t('codes 直方图', () => {
  const out = run('codes', GAME, '--top', '5').out;
  assert(/指令 \d+ 条，\d+ 种/.test(out), '缺少统计行');
  assert(out.includes('10110'), '应列出显示文章');
});

done();
fs.rmSync(tmp, { recursive: true, force: true });
