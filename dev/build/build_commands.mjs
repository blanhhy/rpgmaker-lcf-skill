/**
 * 合并：源码参数事实 + 真实语料 arity + 中文语义覆盖层 → skills/rpgmaker-lcf/data/commands.json
 *
 * 输入优先读 dev/build/inputs/（随仓库走），其次读 .work/（本地重建产物）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
import { OVERLAY } from './cmd-overlay-a.mjs';
import { OVERLAY_B } from './cmd-overlay-b.mjs';
import { OVERLAY_C } from './cmd-overlay-c.mjs';
import { OVERLAY_EXT } from './cmd-overlay-ext.mjs';

/** 依次尝试 dev/build/inputs/ 与 .work/ */
function readInput(name, workName = name) {
  for (const p of [path.join(ROOT, 'dev', 'build', 'inputs', name), path.join(ROOT, '.work', workName)]) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  throw new Error(`缺少输入 ${name}：dev/build/inputs/ 与 .work/ 下都没有`);
}

const resolved = readInput('params-resolved.json');
const codes = readInput('codes.json', 'schema/codes.json');
const arity = readInput('arity.json');
const nameOf = new Map(codes.map((c) => [c.code, c.name]));
const overlay = { ...OVERLAY, ...OVERLAY_B, ...OVERLAY_C, ...OVERLAY_EXT };

/**
 * 版本标注。只标有源码依据的门槛，不猜。
 * 依据：EasyRPG Player 源码里 IsRPG2k3Commands / IsRPG2k3ECommands 等判定的注释。
 */
const VERSION_BY_CODE = {
  1005: '2k3', 1006: '2k3', 1007: '2k3', 1008: '2k3', 1009: '2k3',
  5001: '2k3 英文版', 5002: '2k3 英文版', 5003: '2k3 英文版',
  5004: '2k3 英文版', 5005: '2k3 英文版',
};

/** 参数级版本：只在参数个数随版本变化的地方标。 */
const PARAM_VERSION = {
  11110: {
    14: '2k3', 15: '2k3 1.12+', 16: '2k3 1.12+', 17: '2k3 1.12+',
    18: '2k3 1.12+', 19: '2k3 1.12+', 20: '2k3 1.12+', 21: '2k3 1.12+',
    22: 'Maniac', 23: 'Maniac', 24: 'Maniac', 25: 'Maniac', 26: 'Maniac',
    27: 'Maniac', 28: 'Maniac', 29: 'Maniac',
  },
  11120: {
    16: 'Maniac', 17: '2k3 1.12+', 18: '2k3 1.12+', 19: '2k3 1.12+',
    20: '2k3 1.12+', 21: '2k3 1.12+',
  },
  11130: { 1: '2k3 1.12+', 2: '2k3 1.12+' },
  11040: { 6: '2k3' },
  11050: { 4: '2k3' },
  11410: { 1: '2k3', 2: 'Maniac' },
  11610: { 5: '2k3 1.05+', 6: '2k3 1.05+', 7: '2k3 1.05+', 8: '2k3 1.05+', 9: '2k3 1.05+' },
  10710: { 6: '2k3', 7: '2k3', 8: '2k3', 9: '2k3' },
  10230: { 5: '2k3' },
  10810: { 3: '2k3' },
  10860: { 4: '2k3' },
};

const seen = new Set();
const out = [];

function pickArity(code, engine) {
  const a = arity[code];
  if (!a) return null;
  const list = engine === '2k' ? a.engines['2k'] : a.engines['2k3'];
  const src = list?.length ? list : a.top;
  if (!src?.length) return null;
  return src[0].len; // 出现最多的长度
}

function add(code, fallbackName, r) {
  if (seen.has(code)) return;
  seen.add(code);
  const o = overlay[code] ?? {};
  const vanilla = o.vanilla ?? (code < 2000 || (code > 10000 && code < 20000) || (code >= 5000 && code < 6000));
  const params = o.params ?? [];
  const pv = PARAM_VERSION[code];
  if (pv) {
    for (const p of params) {
      if (pv[p.i]) p.since = pv[p.i];
    }
  }
  out.push({
    code,
    name: nameOf.get(code) ?? fallbackName,
    cn: o.cn ?? '',
    category: o.category ?? 'other',
    engine: o.engine ?? 'both',
    vanilla,
    version: o.version ?? VERSION_BY_CODE[code] ?? (code >= 3000 && code < 3100 ? 'Maniac' : '') ?? (o.engine === '2k3' ? '2k3' : ''),
    arity2k: pickArity(code, '2k'),
    arity2k3: pickArity(code, '2k3'),
    srcMin: r?.min ?? null,
    srcMax: r?.max ?? null,
    params,
    block: o.block ?? null,
    note: o.note ?? '',
    source: r?.where ?? '',
  });
}

/**
 * liblcf 与 EasyRPG 都没有收录的 Maniac 指令（只有 Maniac 补丁本体与 CSA 示例里有）。
 * 参数表见 cmd-overlay-ext.mjs。
 */
const EXTRA_CODES = [
  { code: 3030, name: 'Maniac_Script', version: 'Maniac' },
  { code: 3031, name: 'Maniac_ScriptContinuation', version: 'Maniac' },
  { code: 3032, name: 'Maniac_Zoom', version: 'Maniac' },
  { code: 3033, name: 'Maniac_Console', version: 'Maniac' },
];

for (const r of resolved) add(r.code, r.fn, r);
for (const c of codes) add(c.code, c.name, null);
for (const c of EXTRA_CODES) add(c.code, c.name, null);
out.sort((a, b) => a.code - b.code);

const vanilla = out.filter((c) => c.vanilla);
const syntax = out.filter((c) => !c.vanilla && c.code >= 20000 && c.code < 30000);
const ext = out.filter((c) => !c.vanilla && c.code < 20000);

const DATA = path.join(ROOT, 'skills', 'rpgmaker-lcf', 'data');
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'commands.json'), JSON.stringify({ all: out, vanilla, syntax, ext }, null, 1), 'utf8');

console.log('total', out.length, 'vanilla', vanilla.length, 'syntax', syntax.length, 'ext', ext.length);
const isVariadic = (c) => c.params.some((p) => p.variadic);
const mismatch = out.filter(
  (c) => c.arity2k != null && c.params.length > 0 && c.params.length < c.arity2k && !isVariadic(c),
);
console.log('参数表比实际短:', mismatch.map((c) => `${c.code}(${c.params.length}<${c.arity2k})`).join(' ') || 'none');
const noParams = vanilla.filter((c) => c.params.length === 0 && c.arity2k > 0);
console.log('有实参但无参数表:', noParams.map((c) => c.code + ' ' + c.cn + ':' + c.arity2k).join(', ') || 'none');

