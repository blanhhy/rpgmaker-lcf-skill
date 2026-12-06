/** 测试里调用 CLI 的小工具。 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './games.mjs';

export const CLI = path.join(ROOT, 'skills', 'rpgmaker-lcf', 'tools', 'lcf.mjs');

/** 运行 CLI，返回 {code, out, err}；不抛错，便于断言失败路径 */
export function run(...args) {
  const r = spawnSync(process.execPath, [CLI, ...args, '--unicode'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? 1, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** 运行 CLI，失败即抛错（stdout 原文作为错误信息） */
export function must(...args) {
  const r = run(...args);
  if (r.code !== 0) throw new Error(r.err || r.out);
  return r.out;
}

/** 极简测试计数 */
export function createSuite() {
  let pass = 0;
  let fail = 0;
  return {
    t(name, fn) {
      try {
        fn();
        console.log(`ok   ${name}`);
        pass++;
      } catch (e) {
        console.log(`FAIL ${name}\n     ${e.message}`);
        fail++;
      }
    },
    assert(cond, msg) {
      if (!cond) throw new Error(msg);
    },
    done() {
      console.log(`\n${pass} passed, ${fail} failed`);
      if (fail) process.exitCode = 1;
      return fail;
    },
  };
}
