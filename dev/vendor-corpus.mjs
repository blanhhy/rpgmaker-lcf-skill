#!/usr/bin/env node
/**
 * 把一个真实工程整理成可入库的测试语料：
 *   - 删掉可执行文件与动态库（RPG_RT.exe、*.dll）
 *   - 删掉与 RTP 同名的素材（作者为了避免 RTP 版本差异塞进工程的副本）
 *   - 保留 lcf 数据、存档、工程自带素材
 *
 * 用法：node dev/vendor-corpus.mjs <源工程目录> <目标目录>
 */
import fs from 'node:fs';
import path from 'node:path';
import { CATEGORIES } from '../skills/rpgmaker-lcf/tools/lib/assets.mjs';
import { isKnownRtp } from '../skills/rpgmaker-lcf/tools/lib/rtp.mjs';
import { openProject } from '../skills/rpgmaker-lcf/tools/lib/project.mjs';

const argv = process.argv.slice(2);
const dropLargeAt = argv.indexOf('--drop-large');
const maxMediaBytes =
  dropLargeAt >= 0 ? Number(argv[dropLargeAt + 1] ?? 1024) * 1024 : Number.POSITIVE_INFINITY;
if (dropLargeAt >= 0) argv.splice(dropLargeAt, 2);

const [src, dst] = argv;
if (!src || !dst) {
  console.error('用法: node dev/vendor-corpus.mjs <源工程目录> <目标目录> [--drop-large <KB>]');
  process.exit(2);
}

/** 目录名（小写）→ 我们的素材分类 */
const DIR_TO_CAT = new Map(
  Object.entries(CATEGORIES).map(([cat, dir]) => [dir.toLowerCase(), cat]),
);

const { engine } = openProject(src);
const other = engine === '2k3' ? '2k' : '2k3';

const removed = { exe: 0, rtp: 0, large: 0, bytes: 0 };
const kept = { files: 0, bytes: 0 };
const rtpSamples = [];
const largeSamples = [];

function walk(from, to, rel) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const s = path.join(from, e.name);
    const d = path.join(to, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (/^\.(git|rmm-backup)/i.test(e.name)) continue;
      walk(s, d, r);
      continue;
    }
    const size = fs.statSync(s).size;
    if (/\.(exe|dll)$/i.test(e.name)) {
      removed.exe++;
      removed.bytes += size;
      continue;
    }
    const dirName = rel.split('/')[0] ?? '';
    const cat = DIR_TO_CAT.get(dirName.toLowerCase());
    const stem = e.name.replace(/\.[^.]+$/, '');
    if (cat && (isKnownRtp(stem, cat, engine) || isKnownRtp(stem, cat, other))) {
      removed.rtp++;
      removed.bytes += size;
      if (rtpSamples.length < 5) rtpSamples.push(`${r} (${(size / 1024).toFixed(0)} KB)`);
      continue;
    }
    if (size > maxMediaBytes) {
      removed.large++;
      removed.bytes += size;
      if (largeSamples.length < 5) largeSamples.push(`${r} (${(size / 1024).toFixed(0)} KB)`);
      continue;
    }
    fs.copyFileSync(s, d);
    kept.files++;
    kept.bytes += size;
  }
}

walk(src, dst, '');
console.log(`引擎 ${engine}`);
console.log(`保留 ${kept.files} 个文件 ${(kept.bytes / 1024 / 1024).toFixed(2)} MB`);
console.log(
  `剔除 exe/dll ${removed.exe} 个、RTP 素材 ${removed.rtp} 个、超限大文件 ${removed.large} 个，共 ${(removed.bytes / 1024 / 1024).toFixed(2)} MB`,
);
if (rtpSamples.length) console.log('  RTP 例: ' + rtpSamples.join(' | '));
if (largeSamples.length) console.log('  大文件例: ' + largeSamples.join(' | '));
