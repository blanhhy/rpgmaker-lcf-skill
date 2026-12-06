/**
 * 文本段（segment）层 —— 按 RPG Rewriter 的文本分类模型处理 LCF 字符串。
 *
 * 为什么需要这一层：
 *   LCF 的字符串字段没有编码标记，而且**不同文本段实际上可以有不同的码页**。
 *   译制工程最常见的情况是：台词被翻译工具转成了 GBK，而地图名、事件名、开关名、
 *   素材文件名仍是原作者留下的 Shift_JIS —— 甚至同一个文件里两者并存
 *   （实测：某工程 lmt 里游戏标题「体验版」是 GBK，地图名「結婚編１」是 Shift_JIS）。
 *   所以「一个文件一个码页」必然有一半乱码。
 *
 * 模型（取自 vgperson RPG Rewriter，Source/RPGRewriter.cs:77-90、Command.cs:2967）：
 *   text     S_TOTRANSLATE  玩家可见文字（台词、选项、角色名、道具名、用语…）
 *   misc     S_UNTRANSLATED 编辑器内部名字（事件名、地图名、开关/变量名、敌群名、注释）
 *   filename S_FILENAME     素材引用（必须与磁盘文件名逐字节一致）
 *   constant S_CONSTANT     文件头 magic（ASCII）
 *
 * 无损策略（关键）：
 *   解码时同时保留两棵树——
 *     raw   latin1 字节树（每个码点 = 一个原始字节，双射，绝不失真）
 *     tree  按字符串各自判定的码页解出的可读树
 *   写回时逐字段比对：**可读值没有变化的字段，直接写回原始字节**；只有真正被改过的
 *   字段才用码页重新编码。这样即使码页判定有偏差，未改动的部分也永远字节级不变。
 */
import fs from 'node:fs';
import { getCodec, codecFor, bytesOf, latin1Of } from './codecs.mjs';

export const SEGMENTS = JSON.parse(
  fs.readFileSync(new URL('../../data/segments.json', import.meta.url), 'utf8'),
);

/** 顶层容器键 → 结构名 */
const CONTAINER_STRUCT = {
  actors: 'Actor',
  classes: 'Class',
  skills: 'Skill',
  items: 'Item',
  enemies: 'Enemy',
  troops: 'Troop',
  states: 'State',
  attributes: 'Attribute',
  terrains: 'Terrain',
  chipsets: 'Chipset',
  animations: 'Animation',
  battleranimations: 'BattlerAnimation',
  battlecommands: 'BattleCommands',
  commonevents: 'CommonEvent',
  switches: 'Switch',
  variables: 'Variable',
  terms: 'Terms',
  system: 'System',
  maps: 'MapInfo',
  events: 'Event',
  pages: 'EventPage',
  eventCommands: 'EventCommand',
  moveCommands: 'MoveCommand',
  members: 'TroopMember',
  timings: 'AnimationTiming',
  frames: 'AnimationFrame',
  cells: 'AnimationCellData',
  poses: 'BattlerAnimationPose',
  weapons: 'BattlerAnimationWeapon',
  commands: 'BattleCommand',
  pictures: 'SavePicture',
};

/** 每个结构的子字段 → 子结构名（用于递归时把 kind 传下去） */
const CHILD_STRUCT = {
  Troop: { members: 'TroopMember', pages: 'TroopPage' },
  TroopPage: { condition: 'TroopPageCondition', eventCommands: 'EventCommand' },
  Event: { pages: 'EventPage' },
  EventPage: { condition: 'EventPageCondition', moveRoute: 'MoveRoute', eventCommands: 'EventCommand' },
  MoveRoute: { moveCommands: 'MoveCommand' },
  Animation: { timings: 'AnimationTiming', frames: 'AnimationFrame' },
  AnimationTiming: { soundEffect: 'Sound' },
  AnimationFrame: { cells: 'AnimationCellData' },
  BattlerAnimation: { poses: 'BattlerAnimationPose', weapons: 'BattlerAnimationWeapon' },
  BattleCommands: { commands: 'BattleCommand' },
  System: {
    titleMusic: 'Music', battleMusic: 'Music', battleEndMusic: 'Music', innMusic: 'Music',
    gameoverMusic: 'Music', boatMusic: 'Music', shipMusic: 'Music', airshipMusic: 'Music',
    cursorSe: 'Sound', decisionSe: 'Sound', cancelSe: 'Sound', buzzerSe: 'Sound',
    battleSe: 'Sound', escapeSe: 'Sound', enemyAttackSe: 'Sound', enemyDamagedSe: 'Sound',
    actorDamagedSe: 'Sound', dodgeSe: 'Sound', enemyDeathSe: 'Sound', itemSe: 'Sound',
  },
  MapInfo: { music: 'Music' },
  Database: {
    actors: 'Actor', classes: 'Class', skills: 'Skill', items: 'Item', enemies: 'Enemy',
    troops: 'Troop', states: 'State', attributes: 'Attribute', terrains: 'Terrain',
    chipsets: 'Chipset', animations: 'Animation', battleranimations: 'BattlerAnimation',
    battlecommands: 'BattleCommands', commonevents: 'CommonEvent', switches: 'Switch',
    variables: 'Variable', terms: 'Terms', system: 'System',
  },
  MapUnit: { events: 'Event' },
  TreeMap: { maps: 'MapInfo' },
  Save: {
    system: 'SaveSystem', pictures: 'SavePicture', actors: 'SaveActor',
    mapInfo: 'SaveMapInfo', partyLocation: 'SavePartyLocation',
    boatLocation: 'SaveVehicleLocation', shipLocation: 'SaveVehicleLocation',
    airshipLocation: 'SaveVehicleLocation',
  },
};

/** 这些结构里未列出的字段默认当 misc（内部名字），其余默认当 text */
const MISC_STRUCTS = new Set([
  'Event', 'MapInfo', 'CommonEvent', 'Switch', 'Variable', 'Troop',
  'SaveMapInfo', 'SaveEventExecState', 'EventPageCondition',
]);

/** 该结构、该字段属于哪个文本类别 */
export function categoryOf(struct, field) {
  const map = SEGMENTS.structs[struct];
  if (map && map[field]) return map[field];
  if (MISC_STRUCTS.has(struct)) return 'misc';
  return 'text';
}

/** 该指令的 string 属于哪个文本类别 */
export function categoryOfCommand(code) {
  return SEGMENTS.commandString[String(code)] ?? 'text';
}

/**
 * 遍历树，对每个字符串字段调用 fn(category, value, key, owner, struct, path)。
 * **不修改输入树**，返回新树（这样同一棵树可以反复编码，不会退化）。
 * path 形如 `TreeMap.maps[1].name`，用于把「原始字节 / 选定码页」和字段一一对应。
 */
export function mapStrings(node, kind, fn, key = null, parent = null, path = '') {
  if (typeof node === 'string') {
    const cat = kind === 'EventCommand' && key === 'string'
      ? categoryOfCommand(parent?.code)
      : categoryOf(kind, key);
    const out = fn(cat, node, key, parent, kind, path);
    return out === undefined ? node : out;
  }
  if (Array.isArray(node)) {
    const arr = new Array(node.length);
    for (let i = 0; i < node.length; i++) {
      arr[i] = mapStrings(node[i], kind, fn, key, parent, path ? `${path}[${i}]` : `[${i}]`);
    }
    return arr;
  }
  if (node && typeof node === 'object') {
    const childMap = CHILD_STRUCT[kind] ?? {};
    const out = {};
    for (const k of Object.keys(node)) {
      // _unknown / _header 等元数据不是文本字段，原样保留（latin1 字节串）
      if (k.startsWith('_')) { out[k] = node[k]; continue; }
      const childKind = childMap[k] ?? (kind === 'Database' ? CONTAINER_STRUCT[k] : undefined);
      const childPath = path ? `${path}.${k}` : k;
      if (childKind) {
        out[k] = mapStrings(node[k], childKind, fn, k, node, childPath);
      } else {
        out[k] = mapStrings(node[k], kind, fn, k, node, childPath);
      }
    }
    return out;
  }
  return node;
}

/** 该类别默认用哪个码页 */
function codecOfCategory(codecs, cat) {
  return codecs[cat] ?? codecs.text ?? codecs.misc;
}

/**
 * 解码：rawTree（latin1 字节树）→ 可读树。
 * 每个字符串**独立**判定码页（用 plausibility 投票），并把「原始字节 + 选定码页」记进 meta。
 *
 * @param rawTree latin1 字节树
 * @param kind    顶层结构名
 * @param codecs  {text,misc,filename} 各类别的默认码页名
 * @param picker  (bytes, category, candidates) => encodingName，可选；默认用 plausibility
 * @returns {{tree:any, meta:Map<string,{raw:string, encoding:string}>}}
 */
export function decodeSegments(rawTree, kind, codecs, picker = null) {
  const meta = new Map();
  const tree = mapStrings(rawTree, kind, (cat, value, key, parent, struct, path) => {
    if (!value) return value;
    const bytes = bytesOf(value);
    const preferred = codecOfCategory(codecs, cat);
    // 显示文本由引擎用同一个码页整体解码，必须统一；逐串猜测只用于 misc / filename。
    const encoding = cat === 'text'
      ? (preferred || 'latin1')
      : (picker ? picker(bytes, cat, preferred) : pickCodecForString(bytes, preferred));
    meta.set(path, { raw: value, encoding, cat });
    return codecFor(encoding).decode(bytes);
  });
  return { tree, meta };
}

/**
 * 单串码页选择。策略（顺序很重要）：
 *   1. 纯 ASCII → 用工程默认码页
 *   2. cp932 解出假名且无非法字节 → 日文（最可靠信号）
 *   3. cp949 解出谚文且无非法字节 → 韩文
 *   4. 默认码页的「常用字区命中率」够高 → 保持默认
 *   5. cp932 的常用区命中率明显更高 → 切到 cp932（用于日文原作的遗留地图名等）
 *   6. 否则保持默认
 * 不主动切到 cp950：它的常用区判据偏宽，容易把 GBK 的半角假名文本抢走。
 */
export function pickCodecForString(bytes, preferred) {
  let nonAscii = 0, question = 0;
  for (const b of bytes) { if (b >= 0x80) nonAscii++; if (b === 0x3f) question++; }
  if (!nonAscii) return preferred ?? 'latin1';
  const P = preferred && PAIR[preferred] ? preferred : 'cp936';
  // 已被别的工具写成 '?' 的损坏串：任何码页都救不回来，保持默认，别做无意义的猜测
  if (question >= 3 && question * 3 >= bytes.length) return P;

  const sP = quickPlausibility(bytes, P);
  if (!sP.usable) return P;

  // 对默认码页和其余候选一起打分，取最可信者。默认码页只有在「没有被明显更优的候选超越」时才保留。
  // fallback>0 表示该码页解出了非法字节（PUA 回退），直接排除。
  // cp950 不参与主动切换：它的字节空间几乎覆盖全部 GBK，会抢走 GBK 文本。
  const scored = [];
  for (const enc of ['cp936', 'cp932', 'cp949']) {
    if (enc === P) continue;
    const s = quickPlausibility(bytes, enc);
    if (!s.usable || s.fallback > 0) continue;
    if (s.plaus < 0.35) continue;
    let ok = true;
    if (enc === 'cp932') {
      // 有假名 → 可靠；无假名（纯汉字日文名）则要求命中率极高
      if (s.kana === 0 && s.plaus < 0.9) ok = false;
    } else if (enc === 'cp949') {
      if (s.hangul === 0) ok = false;             // 必须有谚文
    }
    if (!ok) continue;
    scored.push({ enc, score: s.plaus });
  }
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // 默认码页自己就解不干净（有非法字节）→ 有干净候选就换
  if (sP.fallback > 0 && best && best.score >= 0.5) return best.enc;
  if (!best) return P;
  // 默认码页可解但明显不如候选可信 → 换
  if (best.score > sP.plaus + 0.15) return best.enc;
  return P;
}

const KANA = /[\u3040-\u309f\u30a0-\u30ff]/;
const HANGUL = /[\uac00-\ud7af]/;

const REGION = {
  // GBK 里「正常文本」的常用区：假名区 0xA4-0xA5、一级汉字 0xB0-0xD7。
  // 刻意排除 0x81-0xA0 前导 —— 那正是 Shift_JIS 假名(0x81-0x84)与 JIS 一级汉字(0x88-0x9F)的地盘。
  cp936: (l, t) => ((l >= 0xa4 && l <= 0xa5) || (l >= 0xb0 && l <= 0xd7)) && t >= 0xa1 && t <= 0xfe,
  // Shift_JIS：0x81-0x84 符号/假名，0x88-0x9F JIS 一级汉字
  cp932: (l, t) => ((l >= 0x81 && l <= 0x84) || (l >= 0x88 && l <= 0x9f)) && t >= 0x40 && t <= 0xfc && t !== 0x7f,
  cp950: (l, t) => l >= 0xa4 && l <= 0xc6,
  cp949: (l, t) => l >= 0xb0 && l <= 0xc8,
};
const PAIR = {
  cp936: (l, t) => l >= 0x81 && l <= 0xfe && t >= 0x40 && t <= 0xfe && t !== 0x7f,
  cp932: (l, t) => ((l >= 0x81 && l <= 0x9f) || (l >= 0xe0 && l <= 0xfc)) && t >= 0x40 && t <= 0xfc && t !== 0x7f,
  cp950: (l, t) => l >= 0x81 && l <= 0xfe && ((t >= 0x40 && t <= 0x7e) || (t >= 0xa1 && t <= 0xfe)),
  cp949: (l, t) => l >= 0x81 && l <= 0xfe && t >= 0x41 && t <= 0xfe,
};

export function quickPlausibility(bytes, enc) {
  const pairOk = PAIR[enc];
  const inRegion = REGION[enc];
  if (!pairOk) return { plaus: 0, usable: false, fallback: 0, kana: 0, hangul: 0 };
  let nonAscii = 0, pairs = 0, hits = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) continue;
    nonAscii++;
    const t = bytes[i + 1];
    if (t !== undefined && pairOk(b, t)) {
      pairs++;
      if (inRegion(b, t)) hits++;
      i++;
    }
  }
  if (!nonAscii) return { plaus: 0, usable: false, fallback: 0, kana: 0, hangul: 0 };
  // 有落单/非法字节 → 该码页明显不对
  const consumed = pairs * 2;
  const badTail = nonAscii - consumed;
  let plaus = pairs ? hits / pairs : 0;
  if (badTail > 0) plaus -= badTail / nonAscii;

  let fallback = 0, kana = 0, hangul = 0;
  try {
    const s = getCodec(enc).decode(bytes);
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (cp >= 0xf0000) { fallback++; continue; }
      if (KANA.test(ch)) kana++;
      else if (HANGUL.test(ch)) hangul++;
    }
  } catch {
    fallback = 1;
  }
  return { plaus, pairs, hits, usable: true, fallback, kana, hangul };
}

/**
 * 编码：可读树 → rawTree（latin1 字节树）。
 * meta 里记录了每个字段的原始字节；**值没变的字段直接写回原始字节**。
 *
 * @param tree   可读树（可能已被修改）
 * @param kind   顶层结构名
 * @param codecs {text,misc,filename} 各类别默认码页名
 * @param meta   decodeSegments 返回的 meta（可省略）
 */
export function encodeSegments(tree, kind, codecs, meta = null, opts = null) {
  const replace = opts?.replace;
  return mapStrings(tree, kind, (cat, value, key, parent, struct, path) => {
    const rec = meta?.get(path);
    if (rec && !rec.force && !opts?.forceAll && rec.raw === value) return rec.raw;
    const text = opts?.foldKana ? foldKana(replace ? applyReplace(value, replace) : value) : (replace ? applyReplace(value, replace) : value);
    // 显示文本必须和游戏码页一致，不能逐串换码页（否则运行时必然有一半乱码）；
    // 杂项与文件名没有统一标准，允许沿用该串原来的码页。
    if (rec && cat !== 'text') {
      const own = codecFor(rec.encoding);
      if (safeCanEncode(own, text)) return latin1Of(own.encode(text));
    }
    const codec = codecFor(codecOfCategory(codecs, cat));
    if (!safeCanEncode(codec, text)) {
      if (cat === 'text') {
        throw new Error(
          `显示文本「${path || key}」含 ${codec.encoding} 无法表示的字符：${firstBad(codec, text)}。\n` +
          `游戏的显示文本必须整体使用同一个码页。要把本工程转成中文（cp936），先运行：\n` +
          `  node tools/lcf.mjs normalize "<游戏目录>" --to cp936 --categories text --set-ini\n` +
          `（--set-ini 会同时把 RPG_RT.ini 的 [EasyRPG] Encoding 改成 936）然后再改文本。`,
        );
      }
      throw new Error(
        `文本段「${path || key}」含码页 ${codec.encoding} 无法表示的字符：${firstBad(codec, text)}。` +
        `请改用 --encoding 指定正确码页，或先替换该字符。`,
      );
    }
    return latin1Of(codec.encode(text));
  });
}

function applyReplace(text, map) {
  let out = text;
  for (const [from, to] of map) out = out.split(from).join(to);
  return out;
}

/** 半角片假名 → 全角（GBK/BIG5/EUC-KR 都不含半角假名）。仅用于转码时的字符折叠。 */
const KANA_MAP = { '｡': '。', '｢': '「', '｣': '」', '､': '、', '･': '·', 'ｰ': 'ー', 'ﾞ': '゛', 'ﾟ': '゜' };
export function foldKana(text) {
  return String(text).replace(/[\uFF61-\uFF9F]/g, (ch) => KANA_MAP[ch] ?? ch.normalize('NFKC'));
}

function safeCanEncode(codec, text) {
  if (typeof codec.canEncode === 'function') return codec.canEncode(text);
  try { codec.encode(text); return true; } catch { return false; }
}

function firstBad(codec, text) {
  if (typeof codec.canEncode !== 'function') return text;
  for (const ch of text) {
    if (!codec.canEncode(ch)) return `「${ch}」U+${ch.codePointAt(0).toString(16).toUpperCase()}`;
  }
  return '';
}

/** 从字节树里按类别取样（返回 latin1 字节串数组），用于逐类别判定码页 */
export function sampleByCategory(rawTree, kind) {
  const out = { text: [], misc: [], filename: [] };
  mapStrings(rawTree, kind, (cat, value) => {
    if (!value) return undefined;
    if (!out[cat]) out[cat] = [];
    out[cat].push(value);
    return undefined;
  });
  return out;
}

/** 统计各码页在每个类别里的分布（调试用） */
export function encodingStats(meta) {
  const out = {};
  for (const { encoding } of meta.values()) {
    out[encoding] = (out[encoding] ?? 0) + 1;
  }
  return out;
}
