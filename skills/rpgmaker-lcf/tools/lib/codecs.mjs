/**
 * 码页对象的小仓库 + 字节/字符串互转工具。
 * 单独成文件，避免 project.mjs 与 plausibility.mjs 互相 import 形成环。
 */
import { buildLosslessCodec } from './encoding.mjs';

const cache = new Map();

export function getCodec(encoding) {
  const key = String(encoding).toLowerCase();
  if (!cache.has(key)) cache.set(key, buildLosslessCodec(key));
  return cache.get(key);
}

/** latin1 字节串 → Uint8Array */
export function bytesOf(str) {
  const b = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 0xff;
  return b;
}

/** Uint8Array → latin1 字节串 */
export function latin1Of(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
}

/** latin1 伪码页：字节原样进出，>255 抛错（保证不会静默写 '?'） */
export const LATIN1 = {
  encoding: 'latin1',
  decode: latin1Of,
  encode: (t) => {
    const out = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      if (c > 255) throw new Error(`字符「${t[i]}」无法用 latin1 表示（该文本段没有可用码页）`);
      out[i] = c;
    }
    return out;
  },
  display: (t) => t,
};

export function codecFor(name) {
  return name && name !== 'latin1' ? getCodec(name) : LATIN1;
}
