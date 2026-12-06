// 路径解析回归：对象/数组/下标/id 语义
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFixture } from '../lib/fixture.mjs';
import { run, createSuite } from '../lib/cli.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lcf-path-'));
const GAME = buildFixture(path.join(tmp, 'game'));
const { t, assert, done } = createSuite();

t('读取成长曲线', () => {
  const r = run('get', GAME, 'ldb.actors[1].parameters.maxhp[4]');
  assert(r.code === 0 && /^\s*-?\d+/.test(r.out), r.out.slice(0, 120));
});

t('对象上使用下标报错', () => {
  const r = run('get', GAME, 'ldb.actors[1].parameters[0]');
  assert(r.code !== 0 && /可用字段/.test(r.out + r.err), (r.out + r.err).slice(0, 160));
});

t('未知字段报错', () => {
  const r = run('set', GAME, 'ldb.actors[1].parameters.nosuch[0]', '1');
  assert(r.code !== 0 && /没有字段/.test(r.out + r.err), (r.out + r.err).slice(0, 160));
});

t('未知字段的数组下标也报错', () => {
  const r = run('get', GAME, 'ldb.actors[1].pages[1]');
  assert(r.code !== 0, (r.out + r.err).slice(0, 120));
});

t('事件页 [#0] 按下标', () => {
  const r = run('get', GAME, 'lmu:1.events[1].pages[#0].trigger');
  assert(r.code === 0, (r.out + r.err).slice(0, 120));
});

t('事件页 [0] 按 id 报错并提示 [#0]', () => {
  const r = run('get', GAME, 'lmu:1.events[1].pages[0].trigger');
  assert(r.code !== 0 && /\[#0\]/.test(r.out + r.err), (r.out + r.err).slice(0, 160));
});

done();
fs.rmSync(tmp, { recursive: true, force: true });
