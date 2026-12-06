#!/usr/bin/env node
/**
 * run-evals.mjs —— 批量准备 Skill 验收任务
 *
 * 用法：
 *   node evals/run-evals.mjs prepare <iteration>   准备沙盒副本（每个配置一份，互不干扰）
 *   node evals/run-evals.mjs list <iteration>      打印每个 run 的 prompt 与目录
 *   node evals/run-evals.mjs run <iteration> <agent 命令>   在 with_skill 沙盒里跑 agent
 *
 * 每个配置一份副本：eval 会写工程，若 with_skill 与 without_skill 共用目录，
 * 后跑的会看到先跑的改动，结果不可比。
 *
 * 工程来源默认取 tests/games 语料（随仓库走），可用环境变量覆盖：
 *   LCF_EVAL_GAME=<工程目录>   指定所有 eval 用的工程
 *   LCF_EVAL_WORKSPACE=<目录>  指定工作区根目录
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const EVALS = JSON.parse(fs.readFileSync(path.join(HERE, 'evals.json'), 'utf8')).evals;
const CORPUS = path.join(ROOT, 'tests', 'games');

const [, , action, iterArg, ...rest] = process.argv;
const iter = iterArg ?? 'iteration-1';
const WS = process.env.LCF_EVAL_WORKSPACE
  ? path.resolve(process.env.LCF_EVAL_WORKSPACE, iter)
  : path.resolve(ROOT, '.work', 'evals', iter);

/** eval 用的源工程；null = 只读任务，不需要副本 */
function sourceFor(ev) {
  if (process.env.LCF_EVAL_GAME) return path.resolve(process.env.LCF_EVAL_GAME);
  if (!ev.game) return null;
  const dir = path.join(CORPUS, ev.game);
  return fs.existsSync(dir) ? dir : null;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

const CONFIGS = ['with_skill', 'without_skill'];

if (action === 'prepare') {
  let prepared = 0;
  for (const cfg of CONFIGS) {
    for (const ev of EVALS) {
      const dir = path.join(WS, `eval-${ev.id}-${ev.name}`, cfg);
      fs.mkdirSync(dir, { recursive: true });
      const src = sourceFor(ev);
      let sandbox = null;
      if (src) {
        sandbox = path.join(dir, 'game');
        if (!fs.existsSync(sandbox)) copyDir(src, sandbox);
      }
      fs.writeFileSync(
        path.join(dir, 'eval_metadata.json'),
        JSON.stringify(
          {
            eval_id: ev.id,
            eval_name: ev.name,
            sandbox,
            prompt: ev.prompt.replace('{sandbox}', sandbox ?? ''),
            assertions: ev.assertions ?? [],
          },
          null,
          2
        )
      );
      prepared++;
    }
  }
  console.log(`已准备 ${prepared} 个 run：${WS}`);
} else if (action === 'list') {
  for (const cfg of CONFIGS) {
    for (const ev of EVALS) {
      const dir = path.join(WS, `eval-${ev.id}-${ev.name}`, cfg);
      const src = sourceFor(ev);
      const sandbox = src ? path.join(dir, 'game') : '';
      console.log(`\n=== eval-${ev.id} ${ev.name} [${cfg}] ===`);
      console.log(`dir: ${dir}`);
      console.log(`prompt: ${ev.prompt.replace('{sandbox}', sandbox)}`);
    }
  }
} else if (action === 'run') {
  const cmd = rest.join(' ');
  if (!cmd) {
    console.log('用法: node evals/run-evals.mjs run <iteration> "<agent 命令，用 {prompt} 占位>"');
    process.exit(1);
  }
  for (const cfg of CONFIGS) {
    for (const ev of EVALS) {
      const dir = path.join(WS, `eval-${ev.id}-${ev.name}`, cfg);
      const metaFile = path.join(dir, 'eval_metadata.json');
      if (!fs.existsSync(metaFile)) continue;
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      const line = cmd.replace('{prompt}', meta.prompt).replace('{dir}', dir);
      console.log(`\n=== eval-${ev.id} [${cfg}] ===`);
      const r = spawnSync(line, { cwd: dir, shell: true, stdio: 'inherit' });
      if (r.status !== 0) console.log(`(退出码 ${r.status})`);
    }
  }
} else {
  console.log('用法: node evals/run-evals.mjs prepare|list|run [iteration]');
}
