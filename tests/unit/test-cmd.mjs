// `cmd` 参数查询的冒烟测试：覆盖原版、Maniac 3000 段、2k3 英文版扩展
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', '..', 'skills', 'rpgmaker-lcf', 'tools', 'lcf.mjs');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log(`ok   ${name}`); pass++; }
  catch (e) { console.log(`FAIL ${name}\n     ${e.message}`); fail++; }
}
function run(...args) {
  return execFileSync(process.execPath, [cli, ...args, '--unicode'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
function assert(c, m) { if (!c) throw new Error(m); }

t('原版指令带参数布局与版本', () => {
  const out = run('cmd', '11110');
  assert(out.includes('`p[0]`'), '应列出参数');
  assert(out.includes('自 2k3 1.12+ 起'), '应标注参数版本');
  assert(out.includes('Maniac'), '应标注 Maniac 参数');
});

t('Maniac 3000 段指令有完整参数表', () => {
  const out = run('cmd', '3012', '3020', '3027');
  assert(out.includes('3012') && out.includes('3020') && out.includes('3027'), '应返回三条');
  assert(out.includes('输出变量的起点'), '3012 应有输出变量说明');
  assert(out.includes('byte0 操作'), '3020 应有 op 枚举');
  assert(out.includes('动作大类'), '3027 应有动作分类');
});

t('Maniac 后加的四条指令也在库里', () => {
  for (const code of ['3030', '3031', '3032', '3033']) {
    const out = run('cmd', code);
    assert(out.includes(`### ${code}`), `缺少 ${code}`);
  }
});

t('2k3 英文版专有指令标了版本', () => {
  const out = run('cmd', '5001');
  assert(out.includes('2k3 英文版'), '5001 应标 2k3 英文版');
  assert(out.includes('参数: 无'), '5001 应无参数');
});

t('按分类列候选', () => {
  const out = run('cmd', '--cat', 'battle');
  assert(out.includes('1006'), '战斗类应含 1006');
  assert(out.includes('3010'), '战斗类应含 Maniac 的 3010');
});

t('未知指令报错', () => {
  let err = '';
  try { run('cmd', '99999'); } catch (e) { err = String(e.stderr || e.message); }
  assert(err.length > 0, '应报错');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
