/**
 * 测试语料定位。
 *
 * 默认语料是 `tests/games/` 下的工程（已剔除 exe/dll 与 RTP 同名素材）。
 * 需要更大语料时用环境变量覆盖：
 *   LCF_TEST_GAMES=D:\Games        指向一个装着多个工程的目录（递归查找）
 *   LCF_TEST_GAME=<单个工程目录>    指向单个工程
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CORPUS = path.join(ROOT, 'tests', 'games');

/** 目录本身是不是一个工程 */
export function isProject(dir) {
  return fs.existsSync(path.join(dir, 'RPG_RT.ldb'));
}

/** 递归找出目录下的所有工程 */
export function findProjects(dir, out = [], depth = 0) {
  if (depth > 4) return out;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  if (ents.some((e) => e.isFile() && e.name.toLowerCase() === 'rpg_rt.ldb')) {
    out.push(dir);
    return out;
  }
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    if (/^(node_modules|\.git|\.rmm-backup)$/i.test(e.name)) continue;
    findProjects(path.join(dir, e.name), out, depth + 1);
  }
  return out;
}

/**
 * 返回测试用工程目录列表。
 * 设置了 LCF_TEST_GAMES 时优先用它，否则用内置语料。
 */
export function testGames() {
  const env = process.env.LCF_TEST_GAMES;
  const base = env ? path.resolve(env) : CORPUS;
  return findProjects(base).sort();
}

/** 按名字取一个工程（用于需要特定结构的测试） */
export function gameNamed(name) {
  const env = process.env.LCF_TEST_GAME;
  if (env && path.basename(path.resolve(env)) === name) return path.resolve(env);
  const hit = testGames().find((d) => path.basename(d) === name);
  return hit ?? null;
}

/**
 * 取第一个满足条件的工程。找不到时返回 null，调用方应跳过测试。
 */
export function firstGame(predicate) {
  for (const d of testGames()) {
    try {
      if (!predicate || predicate(d)) return d;
    } catch {
      /* 跳过读不了的工程 */
    }
  }
  return null;
}
