#!/usr/bin/env node
/**
 * 真实 Agent 验收：把工程复制到隔离目录，再让一个 agent 跑一条任务。
 *
 * 用法：
 *   node dev/agent-test.mjs <名字> <源工程目录> "<任务提示词>"
 *   node dev/agent-test.mjs <名字> <源工程目录> @提示词文件
 *
 * 提示词里的 {game} 会替换成副本目录的绝对路径。
 * 环境变量：
 *   LCF_AGENT_CMD      agent 命令（默认 opencode run "{prompt}" --format json --thinking --auto --archived）
 *   LCF_AGENT_OUT      输出根目录（默认 .work/agent-tests）
 *   LCF_AGENT_MODEL    模型（默认 opencode-go/deepseek-v4.1-flash）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const [name, src, promptArg] = process.argv.slice(2);
if (!name || !src || !promptArg) {
  console.error('用法: node dev/agent-test.mjs <名字> <源工程目录> "<任务提示词>"');
  console.error('提示词很长时可以先写文件，再用 @文件路径 传入。');
  process.exit(1);
}
const prompt = promptArg.startsWith('@') ? fs.readFileSync(promptArg.slice(1), 'utf8') : promptArg;

const outRoot = path.resolve(process.env.LCF_AGENT_OUT ?? path.join(ROOT, '.work', 'agent-tests'));
let root = path.join(outRoot, name);
try {
  fs.rmSync(root, { recursive: true, force: true });
} catch {
  root = `${root}-${Date.now()}`;
  console.warn(`目录被占用，改用 ${root}`);
}
const game = path.join(root, 'game');
fs.mkdirSync(root, { recursive: true });

const SKIP = new Set(['.rmm-backup', 'node_modules', '.git', 'StringScripts', 'StringScripts_Origin']);
function copy(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const s = path.join(srcDir, e.name), d = path.join(dstDir, e.name);
    if (e.isDirectory()) copy(s, d);
    else fs.copyFileSync(s, d);
  }
}
copy(src, game);

const text = prompt.replaceAll('{game}', game);
const model = process.env.LCF_AGENT_MODEL ?? 'opencode-go/deepseek-v4.1-flash';
const cmd =
  process.env.LCF_AGENT_CMD ??
  `opencode run ${JSON.stringify(text)} --model ${model} --format json --thinking --auto --archived`;

const out = fs.createWriteStream(path.join(root, 'transcript.jsonl'));
const r = spawnSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 50 * 60 * 1000, shell: true });

const stdout = r.stdout ? r.stdout.toString('utf8') : '';
const stderr = r.stderr ? r.stderr.toString('utf8') : '';
out.write(stdout);
out.end();
fs.writeFileSync(path.join(root, 'stderr.txt'), stderr + `\nexit=${r.status}\n`);

const lines = stdout.split(/\r?\n/).filter(Boolean);
let tools = 0;
const texts = [];
for (const l of lines) {
  let o;
  try {
    o = JSON.parse(l);
  } catch {
    continue;
  }
  const pt = o.part || {};
  if (pt.type === 'tool') tools++;
  if (pt.type === 'text') texts.push(pt.text);
}
fs.writeFileSync(
  path.join(root, 'summary.txt'),
  `exit=${r.status} lines=${lines.length} tools=${tools}\n\n=== FINAL ===\n${texts.at(-1) || '(none)'}\n`
);
console.log(`done ${name}: exit=${r.status} lines=${lines.length} tools=${tools}`);
