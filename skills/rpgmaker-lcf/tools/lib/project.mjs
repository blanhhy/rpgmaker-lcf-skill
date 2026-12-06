/**
 * 工程层：打开一个 RM2k/2k3 工程，判定引擎与「各文本段的码页」，提供解码/编码/写回。
 *
 * 编码模型（关键，见 docs 或 SKILL.md 的「编码」章节）：
 *   一个工程不是「一个码页」。同一份文件里，台词可能是 GBK（翻译产物），
 *   而地图名/事件名/素材名仍是原作者留下的 Shift_JIS。
 *   因此本实现按**字符串**判定码页，并保留原始字节，做到：
 *     - 未改动的字段字节级不变（无损往返）
 *     - 改动过的字段用「该字段原来的码页」重新编码
 *     - 装不下时报错，绝不静默写 '?'
 *
 * 引擎判定不依赖码页（用 latin1 试解，看 system.ldbId / classes / battleranimations）。
 * 所有写回都走「备份 + 原子写」，写前必做字节往返自检。
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  decodeDatabase, encodeDatabase,
  decodeMapUnit, encodeMapUnit,
  decodeTreeMap, encodeTreeMap,
  decodeSave, encodeSave,
  latin1Transcoder,
  chardet,
} from '../vendor/deps.mjs';
import { getCodec, codecFor, bytesOf, latin1Of } from './codecs.mjs';
import { decodeSegments, encodeSegments, sampleByCategory, encodingStats } from './segments.mjs';
import { voteEncoding } from './plausibility.mjs';

const MAP_RE = /^Map(\d{4})\.lmu$/i;
const SAVE_RE = /^Save(\d{2})\.lsd$/i;

export { getCodec, codecFor, bytesOf, latin1Of };

/** 引擎判定：2k 或 2k3。只看 ldb 的结构特征，与码页无关。 */
export function detectEngine(ldbBytes) {
  let db;
  try {
    db = decodeDatabase(ldbBytes, { engine: '2k', transcoder: latin1Transcoder });
  } catch {
    return '2k3';
  }
  const is3 =
    (db.system && db.system.ldbId !== 0) ||
    (db.classes && db.classes.length > 0) ||
    (db.battleranimations && db.battleranimations.length > 0);
  return is3 ? '2k3' : '2k';
}

/** 从 RPG_RT.ini 读 [EasyRPG] Encoding（这是「显示文本」的码页）。 */
export function encodingFromIni(gameDir) {
  const p = path.join(gameDir, 'RPG_RT.ini');
  if (!fs.existsSync(p)) return null;
  const text = fs.readFileSync(p, 'latin1');
  const m = text.match(/^\s*Encoding\s*=\s*(\d+)\s*$/im);
  if (!m) return null;
  return codePageToName(Number(m[1]));
}

export function codePageToName(n) {
  if (n === 932 || n === 943) return 'cp932';
  if (n === 936 || n === 54936) return 'cp936';
  if (n === 949) return 'cp949';
  if (n === 950) return 'cp950';
  if (n === 1252 || n === 0) return 'cp1252';
  if (n === 65001) return 'utf8';
  return 'cp' + n;
}

const KANA = /[\u3040-\u309f\u30a0-\u30ff]/;
const HANGUL = /[\uac00-\ud7af]/;
const HANZI = /[\u4e00-\u9fff]/;

let commonHanzi = null;
function loadCommonHanzi() {
  if (commonHanzi) return commonHanzi;
  try {
    const p = new URL('../../data/commonHanzi.json', import.meta.url);
    commonHanzi = new Set(JSON.parse(fs.readFileSync(p, 'utf8')));
  } catch {
    commonHanzi = new Set();
  }
  return commonHanzi;
}

/** 给候选码页打分：非法字节越少越好，文字系统越吻合越好（整体判定用）。 */
export function scoreCodec(byteStrs, encoding) {
  const codec = getCodec(encoding);
  const hanziSet = loadCommonHanzi();
  let total = 0, fallback = 0, kana = 0, hangul = 0, hanzi = 0, common = 0;
  for (const raw of byteStrs) {
    const bytes = typeof raw === 'string' ? bytesOf(raw) : raw;
    if (!bytes.length) continue;
    const s = codec.decode(bytes);
    for (const ch of s) {
      total++;
      const cp = ch.codePointAt(0);
      if (cp >= 0xf0000) { fallback++; continue; }
      if (KANA.test(ch)) kana++;
      else if (HANGUL.test(ch)) hangul++;
      else if (HANZI.test(ch)) { hanzi++; if (hanziSet.has(ch)) common++; }
    }
  }
  if (total === 0) return { encoding, score: -1, bad: 1, total: 0 };
  const bad = fallback / total;
  let bonus = 0;
  if (encoding === 'cp932') bonus = (kana * 3) / total;
  else if (encoding === 'cp949') bonus = (hangul * 3) / total;
  else if (encoding === 'cp936') bonus = (common * 2 + hanzi * 0.2) / total;
  else if (encoding === 'cp950') bonus = (hanzi * 0.3) / total;
  return { encoding, score: bonus - bad * 4, bad, fallback, total, kana, hangul, hanzi, common };
}

const CHARDET_MAP = {
  'GB18030': 'cp936', 'GBK': 'cp936', 'GB2312': 'cp936',
  'SHIFT_JIS': 'cp932', 'SHIFT-JIS': 'cp932', 'SJIS': 'cp932',
  'EUC-JP': 'eucjp', 'EUCJP': 'eucjp',
  'BIG5': 'cp950',
  'EUC-KR': 'cp949', 'EUCKR': 'cp949',
  'WINDOWS-1252': 'cp1252', 'ISO-8859-1': 'cp1252', 'ISO-8859-2': 'iso-8859-2',
};

const CANDIDATES = ['cp936', 'cp932', 'cp949', 'cp950'];

function concatBytes(list, limit) {
  let total = 0;
  const parts = [];
  for (const b of list) {
    if (total >= limit) break;
    parts.push(b);
    total += b.length;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function chardetGuess(byteStrs) {
  try {
    const flat = concatBytes(byteStrs.slice(0, 4000).map((s) => (typeof s === 'string' ? bytesOf(s) : s)), 60000);
    if (!flat.length) return null;
    const raw = chardet.detect(flat);
    return CHARDET_MAP[String(raw).toUpperCase()] ?? null;
  } catch {
    return null;
  }
}

/**
 * 对一批字节串判定码页（整体层面，用于「这个类别的默认码页」）。
 * 判据顺序：chardet → 常用区投票 → 非法字节率。
 */
export function detectEncodingForStrings(byteStrs, preferred = null) {
  const strs = (byteStrs ?? []).filter((s) => s && (typeof s !== 'string' || s.length > 0));
  if (!strs.length) {
    if (preferred) return { encoding: preferred, source: 'inherit', candidates: [] };
    return { encoding: 'latin1', source: 'empty', candidates: [] };
  }

  const vote = voteEncoding(strs, CANDIDATES);
  const candidates = CANDIDATES.map((e) => scoreCodec(strs, e));

  // 工程通常整体用同一码页。先按显示文本的码页试解，不产生任何非法字节就沿用 ——
  // 个别字符串码页不同（常见于翻译过的工程）留给逐串判定处理。
  if (preferred) {
    const p = scoreCodec(strs, preferred);
    if (p.bad === 0) return { encoding: preferred, source: 'inherit', candidates, vote };
  }

  // 投票有明显多数时直接采信（它对「合法但乱码」最敏感）
  if (vote.voters > 0 && vote.margin >= 0.3 && vote.ranked[0].fallback === 0) {
    return { encoding: vote.encoding, source: 'region-vote', candidates, vote };
  }

  const guess = chardetGuess(strs);
  if (guess) {
    const s = scoreCodec(strs, guess);
    if (s.bad <= 0.35) {
      const alt = candidates.filter((c) => c.encoding !== guess).sort((a, b) => b.score - a.score)[0];
      if (alt && alt.bad + 0.05 < s.bad && alt.score > s.score + 0.5) {
        return { encoding: alt.encoding, source: 'heuristic', candidates, vote };
      }
      return { encoding: guess, source: 'chardet', candidates, vote };
    }
  }
  if (preferred) {
    const p = scoreCodec(strs, preferred);
    if (p.bad <= 0.35) return { encoding: preferred, source: 'inherit', candidates, vote };
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates[0].bad > 0.35) return { encoding: 'latin1', source: 'fallback', candidates, vote };
  return { encoding: candidates[0].encoding, source: 'heuristic', candidates, vote };
}

/**
 * 文件名类别的判定：用「磁盘上是否真有这个文件」做强验证。
 */
export function detectFilenameEncoding(byteStrs, gameDir, preferred = null) {
  const strs = (byteStrs ?? []).filter((s) => s && s.length > 0);
  if (!strs.length) return { encoding: preferred ?? 'latin1', source: 'empty', candidates: [], hits: 0 };
  const disk = collectAssetNames(gameDir);
  const tries = CANDIDATES.concat(preferred && !CANDIDATES.includes(preferred) ? [preferred] : [])
    .map((enc) => {
      const codec = getCodec(enc);
      let hits = 0, usable = 0;
      for (const raw of strs) {
        const s = codec.decode(bytesOf(raw));
        if (!s || hasFallback(s)) continue;
        const base = s.replace(/\\/g, '/').split('/').pop().toLowerCase();
        if (!base) continue;
        usable++;
        if (disk.has(base)) hits++;
      }
      return { encoding: enc, hits, usable, rate: usable ? hits / usable : 0 };
    });
  tries.sort((a, b) => b.rate - a.rate || b.hits - a.hits);
  const best = tries[0];
  if (!best || best.hits === 0) {
    const d = detectEncodingForStrings(strs, preferred);
    return { ...d, candidates: tries, hits: 0 };
  }
  return { encoding: best.encoding, source: 'disk', candidates: tries, hits: best.hits };
}

function hasFallback(s) {
  for (const ch of s) if (ch.codePointAt(0) >= 0xf0000) return true;
  return false;
}

const assetNameCache = new Map();
function collectAssetNames(gameDir) {
  if (assetNameCache.has(gameDir)) return assetNameCache.get(gameDir);
  const set = new Set();
  const walk = (dir, depth) => {
    if (depth > 3) return;
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else set.add(e.name.replace(/\.[^.]+$/, '').toLowerCase());
    }
  };
  walk(gameDir, 0);
  assetNameCache.set(gameDir, set);
  return set;
}

export class Project {
  constructor(dir, { engine, encodings, sources, forced = false }) {
    this.dir = dir;
    this.engine = engine;
    this.encodings = encodings;       // 各类别的默认码页 {text,misc,filename}
    this.encodingSources = sources;
    this.encoding = encodings.text;   // 兼容旧字段
    this.encodingForced = forced;
    this.ldb = null;
    this.lmt = null;
    this.maps = new Map();
    this.mapBytes = new Map();
    this.ldbBytes = null;
    this.lmtBytes = null;
    this.meta = new Map();            // fileKey -> Map(path -> {raw, encoding})
    this.snapshots = new Map();       // fileKey -> 加载时的 JSON 快照
  }

  get ldbPath() { return path.join(this.dir, 'RPG_RT.ldb'); }
  get lmtPath() { return path.join(this.dir, 'RPG_RT.lmt'); }
  mapPath(id) { return path.join(this.dir, `Map${String(id).padStart(4, '0')}.lmu`); }
  savePath(n) { return path.join(this.dir, `Save${String(n).padStart(2, '0')}.lsd`); }

  fileKey(kind, id) {
    if (kind === 'Database') return 'ldb';
    if (kind === 'TreeMap') return 'lmt';
    if (kind === 'MapUnit') return `map${id}`;
    return `save${id}`;
  }

  /** 字节 → 可读树（同时记录每个字符串的原始字节与码页） */
  decode(kind, bytes, key) {
    const opts = { engine: this.engine, transcoder: latin1Transcoder };
    let raw;
    if (kind === 'Database') raw = decodeDatabase(bytes, opts);
    else if (kind === 'MapUnit') raw = decodeMapUnit(bytes, opts);
    else if (kind === 'TreeMap') raw = decodeTreeMap(bytes, opts);
    else if (kind === 'Save') raw = decodeSave(bytes, opts);
    else throw new Error(`未知文件类型：${kind}`);
    const { tree, meta } = decodeSegments(raw, kind, this.encodings);
    this.meta.set(key, meta);
    // 记录加载时的快照：保存时若树未变化，直接写回原始字节（100% 无损）
    this.snapshots.set(key, JSON.stringify(tree));
    return tree;
  }

  /** 该文件自加载以来是否未被修改 */
  isUnchanged(key, tree) {
    const snap = this.snapshots.get(key);
    return snap !== undefined && snap === JSON.stringify(tree);
  }

  /** 可读树 → 字节（未改动的字符串写回原始字节） */
  encode(kind, tree, key) {
    const opts = { engine: this.engine, transcoder: latin1Transcoder };
    const raw = encodeSegments(tree, kind, this.encodings, this.meta.get(key) ?? null, this.encodeOptions);
    if (kind === 'Database') return encodeDatabase(raw, opts);
    if (kind === 'MapUnit') return encodeMapUnit(raw, opts);
    if (kind === 'TreeMap') return encodeTreeMap(raw, opts);
    if (kind === 'Save') return encodeSave(raw, opts);
    throw new Error(`未知文件类型：${kind}`);
  }

  loadDatabase() {
    this.ldbBytes = new Uint8Array(fs.readFileSync(this.ldbPath));
    this.ldb = this.decode('Database', this.ldbBytes, 'ldb');
    return this.ldb;
  }
  loadTreeMap() {
    if (!fs.existsSync(this.lmtPath)) return null;
    this.lmtBytes = new Uint8Array(fs.readFileSync(this.lmtPath));
    this.lmt = this.decode('TreeMap', this.lmtBytes, 'lmt');
    return this.lmt;
  }
  loadMap(id) {
    const b = new Uint8Array(fs.readFileSync(this.mapPath(id)));
    this.mapBytes.set(id, b);
    const u = this.decode('MapUnit', b, `map${id}`);
    this.maps.set(id, u);
    return u;
  }
  loadAllMaps() {
    for (const f of fs.readdirSync(this.dir)) {
      const m = MAP_RE.exec(f);
      if (m) this.loadMap(Number(m[1]));
    }
    return this.maps;
  }
  loadSave(n) {
    const b = new Uint8Array(fs.readFileSync(this.savePath(n)));
    return this.decode('Save', b, `save${n}`);
  }
  listSaves() {
    const out = [];
    for (const f of fs.readdirSync(this.dir)) {
      const m = SAVE_RE.exec(f);
      if (m) out.push(Number(m[1]));
    }
    return out.sort((a, b) => a - b);
  }

  /** 各文件里实际用到的码页分布 */
  encodingReport() {
    const out = {};
    for (const [key, meta] of this.meta) {
      out[key] = encodingStats(meta);
    }
    return out;
  }

  /** 字节往返自检：返回 [{file, equal, before, after}] */
  verifyRoundtrip() {
    const report = [];
    const check = (file, key, tree, bytes, encode) => {
      // 未修改 → 保存时会直接写回原始字节，恒等
      if (this.isUnchanged(key, tree)) {
        report.push({ file, equal: true, before: bytes.length, after: bytes.length, passThrough: true });
        return;
      }
      let out;
      try { out = encode(); } catch (e) {
        report.push({ file, equal: false, before: bytes.length, after: 0, error: e.message });
        return;
      }
      const equal = out.length === bytes.length && out.every((v, i) => v === bytes[i]);
      report.push({ file, equal, before: bytes.length, after: out.length });
    };
    if (this.ldbBytes && this.ldb) check('RPG_RT.ldb', 'ldb', this.ldb, this.ldbBytes, () => this.encode('Database', this.ldb, 'ldb'));
    if (this.lmtBytes && this.lmt) check('RPG_RT.lmt', 'lmt', this.lmt, this.lmtBytes, () => this.encode('TreeMap', this.lmt, 'lmt'));
    for (const [id, u] of this.maps) {
      const b = this.mapBytes.get(id);
      if (b) check(`Map${String(id).padStart(4, '0')}.lmu`, `map${id}`, u, b, () => this.encode('MapUnit', u, `map${id}`));
    }
    return report;
  }

  /** 强制重编码并验证语义幂等（不写盘、不改 meta）。用于 check：确认改动之后仍能完好读出。 */
  verifySemantics() {
    const report = [];
    const prev = this.encodeOptions;
    this.encodeOptions = { ...(prev ?? {}), forceAll: true };
    const check = (file, kind, key, tree) => {
      let out;
      try {
        out = this.encode(kind, tree, key);
      } catch (e) {
        report.push({ file, ok: false, error: e.message });
        return;
      }
      try {
        const opts = { engine: this.engine, transcoder: latin1Transcoder };
        const raw = kind === 'Database' ? decodeDatabase(out, opts)
          : kind === 'MapUnit' ? decodeMapUnit(out, opts)
          : kind === 'TreeMap' ? decodeTreeMap(out, opts)
          : decodeSave(out, opts);
        const again = decodeSegments(raw, kind, this.encodings).tree;
        report.push({ file, ok: JSON.stringify(again) === JSON.stringify(tree), bytes: out.length });
      } catch (e) {
        report.push({ file, ok: false, error: e.message });
      }
    };
    if (this.ldb) check('RPG_RT.ldb', 'Database', 'ldb', this.ldb);
    if (this.lmt) check('RPG_RT.lmt', 'TreeMap', 'lmt', this.lmt);
    for (const [id, u] of this.maps) check(`Map${String(id).padStart(4, '0')}.lmu`, 'MapUnit', `map${id}`, u);
    this.encodeOptions = prev;
    return report;
  }

  /** 保存：未修改的文件不重写（避免任何无谓的字节变动） */
  saveDatabase() {
    if (this.isUnchanged('ldb', this.ldb)) return { skipped: true };
    this.writeAtomic(this.ldbPath, this.encode('Database', this.ldb, 'ldb'));
    return { skipped: false };
  }
  saveTreeMap() {
    if (this.isUnchanged('lmt', this.lmt)) return { skipped: true };
    this.writeAtomic(this.lmtPath, this.encode('TreeMap', this.lmt, 'lmt'));
    return { skipped: false };
  }
  saveMap(id) {
    const key = `map${id}`;
    if (this.isUnchanged(key, this.maps.get(id))) return { skipped: true };
    this.writeAtomic(this.mapPath(id), this.encode('MapUnit', this.maps.get(id), key));
    return { skipped: false };
  }
  saveSave(n, save) {
    const key = `save${n}`;
    if (this.isUnchanged(key, save)) return { skipped: true };
    this.writeAtomic(this.savePath(n), this.encode('Save', save, key));
    return { skipped: false };
  }

  /** 备份 + 原子写。备份后缀 .lcfskill-bak，只保留第一次的原始副本。 */
  writeAtomic(target, bytes) {
    const bak = target + '.lcfskill-bak';
    if (fs.existsSync(target) && !fs.existsSync(bak)) {
      fs.copyFileSync(target, bak);
    }
    const tmp = target + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, target);
  }
}

/**
 * 打开工程。options.encoding 可强制所有类别的码页；options.engine 可强制引擎。
 */
export function openProject(dir, options = {}) {
  const ldbPath = path.join(dir, 'RPG_RT.ldb');
  if (!fs.existsSync(ldbPath)) {
    throw new Error(`不是 RM2k/2k3 工程目录（缺少 RPG_RT.ldb）：${dir}`);
  }
  const ldbBytes = new Uint8Array(fs.readFileSync(ldbPath));
  const engine = options.engine ?? detectEngine(ldbBytes);
  const raw = decodeDatabase(ldbBytes, { engine, transcoder: latin1Transcoder });
  const samples = sampleByCategory(raw, 'Database');

  let encodings, sources;
  if (options.encoding) {
    if (options.encoding === 'utf8') {
      throw new Error('该工程声明为 UTF-8（EasyRPG 扩展）。请用 --encoding cp936 等显式指定，或使用 EasyRPG 工具链。');
    }
    encodings = { text: options.encoding, misc: options.encoding, filename: options.encoding };
    sources = { text: 'forced', misc: 'forced', filename: 'forced' };
  } else {
    const ini = encodingFromIni(dir);
    const text = ini && ini !== 'utf8'
      ? { encoding: ini, source: 'ini' }
      : detectEncodingForStrings(samples.text);
    const misc = detectEncodingForStrings(samples.misc, text.encoding);
    const filename = detectFilenameEncoding(samples.filename, dir, text.encoding);
    encodings = { text: text.encoding, misc: misc.encoding, filename: filename.encoding };
    sources = { text: text.source, misc: misc.source, filename: filename.source };
  }

  const proj = new Project(dir, { engine, encodings, sources });
  proj.rawSamples = samples;
  proj.candidates = {
    text: detectEncodingForStrings(samples.text).candidates ?? [],
    misc: detectEncodingForStrings(samples.misc).candidates ?? [],
    filename: [],
  };
  return proj;
}
