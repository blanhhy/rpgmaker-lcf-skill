// 小脚本（script 命令的 DSL）生成结果的结构检查
import assert from 'node:assert';
import { compileScript } from '../../skills/rpgmaker-lcf/tools/lib/events.mjs';

let passed = 0, failed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
}
const gen = (src, engine = '2k') => compileScript(src, { engine });

t('say / cont', () => {
  const r = gen('say 你好\ncont 第二行');
  assert.deepEqual(r.map((c) => c.code), [10110, 20110]);
  assert.equal(r[0].string, '你好');
});

t('if / else 回填 hasElse', () => {
  const r = gen('if 开关 1 开\n  say 开\nelse\n  say 关\nendif');
  assert.equal(r[0].code, 12010);
  assert.equal(r[0].parameters[5], 1);
  assert.equal(r[0].indent, 0);
  assert.equal(r[1].indent, 1);
  assert.equal(r[2].code, 22010);
  assert.equal(r[2].indent, 0);
});

t('choice / opt / endchoice 缩进', () => {
  const r = gen('choice 禁止\nopt 1\n  say a\nopt 2\n  say b\nendchoice');
  assert.deepEqual(r.map((c) => c.code), [10140, 20140, 10110, 20140, 10110, 20141]);
  assert.deepEqual(r.map((c) => c.indent), [0, 0, 1, 0, 1, 0]);
  assert.equal(r[0].parameters[0], 4);
});

t('battle / win / lose / endbattle', () => {
  const r = gen('battle 3 先制\nwin\n  say 赢\nlose\n  say 输\nendbattle');
  assert.deepEqual(r.map((c) => c.code), [10710, 20710, 10110, 20712, 10110, 20713]);
  assert.deepEqual(r.map((c) => c.indent), [0, 0, 1, 0, 1, 0]);
  assert.equal(r[0].parameters[1], 3);
  assert.equal(r[0].parameters[5], 1); // 2k：先制标志
  assert.equal(r[0].parameters.length, 6);

  const r3 = gen('battle 3 先制\nwin\n  say 赢\nendbattle', '2k3');
  assert.equal(r3[0].parameters[5], 0);
  assert.equal(r3[0].parameters[6], 1); // 2k3：战斗条件=先制
  assert.equal(r3[0].parameters.length, 10);
});

t('battle 没有分支要报错', () => {
  assert.throws(() => gen('battle 1\nendbattle'), /至少要有一个/);
});

t('shop / inn', () => {
  const r = gen('shop 买 4 12\ninn 50');
  assert.equal(r[0].code, 10720);
  assert.equal(r[0].parameters[0], 1); // 只卖
  assert.deepEqual(r[0].parameters.slice(4), [4, 12]);
  assert.equal(r[1].code, 10730);
  assert.equal(r[1].parameters[1], 50);
});

t('timer 生成设置 + 开始两条', () => {
  const r = gen('timer 60');
  assert.deepEqual(r.map((c) => c.code), [10230, 10230]);
  assert.equal(r[0].parameters[0], 0);
  assert.equal(r[0].parameters[2], 60);
  assert.equal(r[1].parameters[0], 1);
});

t('movepic 时长在 p14、opts 在 p15', () => {
  const r = gen('movepic 1 200 240 2');
  assert.equal(r[0].code, 11120);
  assert.equal(r[0].parameters.length, 16);
  assert.equal(r[0].parameters[14], 20);
  assert.equal(r[0].parameters[15], 0);
});

t('2k3 的 movepic 补到 22 参', () => {
  const r = gen('movepic 1 200 240 2', '2k3');
  assert.equal(r[0].parameters.length, 22);
});

t('walk / turn', () => {
  const r = gen('walk 10005 下 2\nturn 10005 左');
  assert.equal(r[0].code, 11330);
  assert.deepEqual(r[0].parameters, [10005, 8, 0, 0, 2, 2]);
  assert.deepEqual(r[1].parameters, [10005, 8, 0, 0, 15]);
});

t('var 运算符', () => {
  const r = gen('var 10 = 5\nvar 10 加 1');
  assert.deepEqual(r[0].parameters, [0, 10, 10, 0, 0, 5, 0]);
  assert.deepEqual(r[1].parameters, [0, 10, 10, 1, 0, 1, 0]);
});

t('tint 的颜色值是百分比，默认等待', () => {
  const r = gen('tint 70 70 70 80 1 是\ntint 0 0 0 100 2 否');
  assert.deepEqual(r[0].parameters, [70, 70, 70, 80, 10, 1]);
  assert.deepEqual(r[1].parameters, [0, 0, 0, 100, 20, 0]);
});

t('flash / shake 的等待与方式', () => {
  const r = gen('flash 31 0 0 20 0.5 是\nshake 8 8 0.3 否', '2k3');
  assert.deepEqual(r[0].parameters, [31, 0, 0, 20, 5, 1, 0]);
  assert.deepEqual(r[1].parameters, [8, 8, 3, 0, 0]);
  const r2 = gen('flash 31 0 0 20 0 开始\nflash 0 0 0 0 0 结束', '2k3');
  assert.equal(r2[0].parameters[6], 1);
  assert.equal(r2[1].parameters[6], 2);
  assert.throws(() => gen('flash 31 0 0 20 0 开始'), /2k3/);
  assert.throws(() => gen('shake 5 5 1 是 开始'), /2k3/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
