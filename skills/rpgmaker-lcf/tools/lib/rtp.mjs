import fs from 'node:fs';
import path from 'node:path';
import { iconv } from '../vendor/deps.mjs';

/**
 * RTP 识别。
 *
 * 判断「引用的素材是不是 RTP」不需要安装 RTP：
 * `data/rtp-mapping.json` 是各语言版本的 RTP 文件名对照表（一行 = 同一个素材在日/英/中/韩… 下的不同名字），
 * `data/rtp-files.json` 是 RTP 自带文件的完整清单。
 *
 * 素材名按 Windows 规则不区分大小写。
 */

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dataDir = path.resolve(here, '../../data');
const mapping = JSON.parse(fs.readFileSync(path.join(dataDir, 'rtp-mapping.json'), 'utf8'));
const rtpFiles = JSON.parse(fs.readFileSync(path.join(dataDir, 'rtp-files.json'), 'utf8'));

/** category（我们的写法）→ RTP 子目录名（小写） */
const CATEGORY_TO_RTP_DIR = {
  battle: 'battle',
  battle2: 'battle',
  battlecharset: 'battlecharset',
  battleweapon: 'battleweapon',
  charset: 'charset',
  faceset: 'faceset',
  chipset: 'chipset',
  panorama: 'panorama',
  backdrop: 'backdrop',
  music: 'music',
  sound: 'sound',
  system: 'system',
  system2: 'system2',
  title: 'title',
  gameover: 'gameover',
  monster: 'monster',
  picture: 'picture',
  movie: 'movie',
  frame: 'system',
};

function variants(name) {
  const out = [name];
  const pairs = [
    ['big5', 'gbk'],
    ['gbk', 'big5'],
    ['shift_jis', 'gbk'],
    ['gbk', 'shift_jis'],
  ];
  for (const [a, b] of pairs) {
    try {
      out.push(iconv.decode(iconv.encode(name, a), b));
    } catch { /* ignore */ }
  }
  return out;
}

/** engine → dir → lowercase name → row */
function buildIndex(engine) {
  const table = mapping.tables[engine];
  const idx = new Map();
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const dir = String(row[0] ?? '').toLowerCase();
    if (!dir) continue;
    if (!idx.has(dir)) idx.set(dir, new Map());
    const m = idx.get(dir);
    for (let col = 1; col < row.length; col++) {
      const name = row[col];
      if (!name || typeof name !== 'string') continue;
      for (const v of variants(name)) {
        const k = v.toLowerCase();
        if (!m.has(k)) m.set(k, i);
      }
    }
  }
  return idx;
}

const INDEX = { '2k': buildIndex('2k'), '2k3': buildIndex('2k3') };

/** engine → dir → Set(lowercase stem) */
const FILE_SET = {};
for (const eng of ['2k', '2k3']) {
  FILE_SET[eng] = new Map();
  for (const [dir, list] of Object.entries(rtpFiles[eng] ?? {})) {
    FILE_SET[eng].set(dir.toLowerCase(), new Set(list.map((f) => String(f).toLowerCase())));
  }
}

/** 这个素材名是否对应某个 RTP 素材（任何语言版本，不要求安装 RTP） */
export function isKnownRtp(name, category, engine = '2k') {
  if (!name) return false;
  const dir = CATEGORY_TO_RTP_DIR[String(category).toLowerCase()];
  const key = String(name).trim().toLowerCase();
  if (key === '(off)') return false;
  const engines = engine === '2k3' ? ['2k3', '2k'] : ['2k', '2k3'];
  for (const eng of engines) {
    const row = INDEX[eng].get(dir)?.get(key);
    if (row !== undefined) return true;
    if (FILE_SET[eng].get(dir)?.has(key)) return true;
  }
  return false;
}

/** 猜测本机 RTP 目录（只用于需要读取真实文件的场景；判定是否为 RTP 不需要它） */
export function guessRtpDirs(gameDir, engine) {
  const out = [];
  const push = (p) => {
    try {
      if (p && fs.existsSync(p) && fs.statSync(p).isDirectory()) out.push(p);
    } catch { /* ignore */ }
  };
  const names = engine === '2k3' ? ['RTP', 'RTP2003'] : ['RTP', 'RTP2000'];
  for (const n of names) {
    push(path.resolve(gameDir, '..', n));
    push(path.resolve(gameDir, n));
  }
  const pf = process.env['ProgramFiles(x86)'] || process.env.ProgramFiles || 'C:/Program Files (x86)';
  const steamRoots = [
    'D:/Program Files (x86)/Steam/steamapps/common',
    'C:/Program Files (x86)/Steam/steamapps/common',
    path.join(pf, 'Steam/steamapps/common'),
  ];
  const apps = engine === '2k3' ? ['RPG Maker 2003'] : ['RPG Maker 2000'];
  for (const root of steamRoots) for (const app of apps) push(path.join(root, app, 'RTP'));
  return [...new Set(out)];
}
