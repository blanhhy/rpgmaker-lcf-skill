// 素材引用统计：事件指令里的文件名（EventCommand.string）必须被算进去。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFixture } from '../lib/fixture.mjs';
import { run, createSuite } from '../lib/cli.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lcf-assets-'));
const GAME = buildFixture(path.join(tmp, 'game'));

const { t, assert, done } = createSuite();

function assets() {
  return JSON.parse(run('assets', GAME, '--json').out);
}

t('事件指令里的图片被计为已引用', () => {
  const r = assets();
  assert(r.picture.被引用数 >= 1, `picture 应至少 1 条引用，实际 ${r.picture.被引用数}`);
  assert(r.picture.未使用.length === 0, `picture 不应有未使用文件：${r.picture.未使用}`);
  assert(r.picture.缺失.length === 0, `picture 不应有缺失：${r.picture.缺失}`);
});

t('事件指令里的 BGM 与 SE 被计为已引用', () => {
  const r = assets();
  assert(r.music.引用来源.Bgm1, 'music 应记录 Bgm1');
  assert(r.music.引用来源.Bgm1.some((s) => s.includes('11510')), 'Bgm1 的来源应含 11510');
  assert(r.sound.引用来源.Se1, 'sound 应记录 Se1');
  assert(r.sound.引用来源.Se1.some((s) => s.includes('11550')), 'Se1 的来源应含 11550');
});

t('事件页行走图被计为已引用', () => {
  const r = assets();
  assert(r.charset.引用来源.People1, 'charset 应记录 People1');
  assert(r.charset.引用来源.People1.some((s) => s.includes('事件 1')), '来源应指明地图事件');
});

t('引用来源标注位置与指令码', () => {
  const r = assets();
  const from = r.picture.引用来源.Pic1;
  assert(from && from.some((s) => /公共事件 4/.test(s) && /11110/.test(s)), `来源应形如「公共事件 4「素材引用」 11110」，实际 ${JSON.stringify(from)}`);
});

t('缺失与未使用为空时输出为 0', () => {
  const out = run('assets', GAME).out;
  assert(/缺失 0/.test(out), '汇总行应显示缺失 0');
});

done();
fs.rmSync(tmp, { recursive: true, force: true });
