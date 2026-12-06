/**
 * 无损码页编解码器（RM2kx 专用）
 *
 * 为什么需要它：
 *   iconv-lite 对"非法/截断的多字节序列"是有损的 —— 解码成 U+FFFD，再编码就变成 '?'(0x3F)。
 *   真实的 RM 工程里这种脏字节非常常见（编辑器留下的截断双字节、被别的工具写坏的文本），
 *   只要有一处，整份 ldb/lmu 就会在"解码→编码"后静默改变，且玩家看到的是问号。
 *
 * 本模块的做法：
 *   1. 先把码页里所有"合法且可逆"的字节序列建成双向表（单字节 + 双字节）。
 *   2. 解码时，合法序列 → 正常字符；非法/截断字节 → 映射到 Unicode 私用区 U+F0000+byte。
 *   3. 编码时，私用区字符 → 原字节；表里没有的新字符 → 抛错（绝不静默变 '?'）。
 *
 * 因此对任意字节串恒有 encode(decode(x)) === x，同时合法文本保持可读。
 * 已被 cp936 全量验证：24066 个 lead/trail 组合里 21791 个合法对全部可逆，
 * 剩余非法组合与全部孤立高位字节都走私用区回退。
 */

import { iconv } from '../vendor/deps.mjs';

/** 私用区回退字符的基址（Plane 15 Private Use）：孤立/非法字节用。 */
const FALLBACK_BASE = 0xF0000;
/** 私用区"别名对"基址（Plane 16 Private Use）：同一字符有多个字节表示时，非规范表示用。 */
const ALIAS_BASE = 0x100000;

export class UnencodableCharacterError extends Error {
  constructor(char, encoding) {
    const cp = char.codePointAt(0);
    super(
      `字符 ${JSON.stringify(char)} (U+${cp.toString(16).toUpperCase().padStart(4, '0')}) ` +
        `无法用 ${encoding} 表示。请改写该字符，或改用其它码页的工程。`,
    );
    this.name = 'UnencodableCharacterError';
    this.char = char;
    this.encoding = encoding;
  }
}

const cache = new Map();

/**
 * 为某个码页构建无损双向表。结果按码页缓存。
 * @param {string} encoding iconv-lite 编码名，如 'cp936' / 'cp932' / 'cp1252'
 */
export function buildLosslessCodec(encoding) {
  const key = String(encoding).toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;

  const singleToChar = new Map(); // byte / (lead<<8|trail) -> char
  const charToBytes = new Map(); // char -> Uint8Array
  const aliasPair = new Map(); // (lead<<8|trail) -> U+100000+n（同一字符的另一种字节表示）
  const aliasBytes = []; // n -> [lead, trail]

  const enc = (ch) => iconv.encode(ch, key);

  // 单字节区
  for (let b = 0; b < 0x100; b++) {
    const decoded = iconv.decode(Buffer.from([b]), key);
    if (decoded.length !== 1) continue;
    if (decoded.codePointAt(0) === 0xfffd) continue;
    const back = enc(decoded);
    if (back.length === 1 && back[0] === b) {
      singleToChar.set(b, decoded);
      if (!charToBytes.has(decoded)) charToBytes.set(decoded, Uint8Array.of(b));
    }
  }

  // 双字节区：只有"解码成 1 个字符且能原样编回"的才算合法对
  for (let lead = 0x80; lead <= 0xff; lead++) {
    for (let trail = 0x00; trail <= 0xff; trail++) {
      const pair = Buffer.from([lead, trail]);
      const decoded = iconv.decode(pair, key);
      if (decoded.length !== 1) continue;
      if (decoded.codePointAt(0) === 0xfffd) continue;
      const back = enc(decoded);
      if (back.length === 2 && back[0] === lead && back[1] === trail) {
        charToBytes.set(decoded, Uint8Array.of(lead, trail));
        singleToChar.set((lead << 8) | trail, decoded);
      } else if (back.length === 1 || back.length === 2) {
        // 同一字符有多个字节表示（cp932 的 NEC/IBM 重复映射等）。
        // 解码仍给出可读字符，但编码只能回到"规范"字节 —— 为了字节往返，
        // 这些非规范表示改映射到私用区别名码点，显示时仍是原字符。
        if (!charToBytes.has(decoded)) charToBytes.set(decoded, Uint8Array.from(back));
        const idx = aliasBytes.length;
        aliasBytes.push([lead, trail]);
        aliasPair.set((lead << 8) | trail, ALIAS_BASE + idx);
      }
    }
  }

  const codec = {
    encoding: key,
    /** @param {Uint8Array} bytes */
    decode(bytes) {
      let out = '';
      const n = bytes.length;
      let i = 0;
      while (i < n) {
        const b = bytes[i];
        if (b < 0x80) {
          out += String.fromCharCode(b);
          i++;
          continue;
        }
        if (i + 1 < n) {
          const key2 = (b << 8) | bytes[i + 1];
          const ch = singleToChar.get(key2);
          if (ch !== undefined) {
            out += ch;
            i += 2;
            continue;
          }
          const alias = aliasPair.get(key2);
          if (alias !== undefined) {
            out += String.fromCodePoint(alias);
            i += 2;
            continue;
          }
        }
        const single = singleToChar.get(b);
        if (single !== undefined) {
          out += single;
        } else {
          out += String.fromCodePoint(FALLBACK_BASE + b);
        }
        i++;
      }
      return out;
    },
    /** @param {string} text */
    encode(text) {
      const parts = [];
      let total = 0;
      for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp < 0x80) {
          parts.push(Uint8Array.of(cp));
          total += 1;
          continue;
        }
        if (cp >= FALLBACK_BASE && cp <= FALLBACK_BASE + 0xff) {
          parts.push(Uint8Array.of(cp - FALLBACK_BASE));
          total += 1;
          continue;
        }
        if (cp >= ALIAS_BASE && cp < ALIAS_BASE + aliasBytes.length) {
          const [lead, trail] = aliasBytes[cp - ALIAS_BASE];
          parts.push(Uint8Array.of(lead, trail));
          total += 2;
          continue;
        }
        const bytes = charToBytes.get(ch);
        if (!bytes) throw new UnencodableCharacterError(ch, key);
        parts.push(bytes);
        total += bytes.length;
      }
      const out = new Uint8Array(total);
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    },
    /** 表里是否有该字符（用于"能否安全写入"的预检）。 */
    canEncode(text) {
      for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp < 0x80) continue;
        if (cp >= FALLBACK_BASE && cp <= FALLBACK_BASE + 0xff) continue;
        if (cp >= ALIAS_BASE && cp < ALIAS_BASE + aliasBytes.length) continue;
        if (!charToBytes.has(ch)) return false;
      }
      return true;
    },
    /** 把不可打印的回退字符显示成 \xDD / \u{...}，便于人工审阅。 */
    display(text) {
      let out = '';
      for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp >= FALLBACK_BASE && cp <= FALLBACK_BASE + 0xff) {
          out += `\\x${(cp - FALLBACK_BASE).toString(16).toUpperCase().padStart(2, '0')}`;
        } else if (cp >= ALIAS_BASE && cp < ALIAS_BASE + aliasBytes.length) {
          const [lead, trail] = aliasBytes[cp - ALIAS_BASE];
          out += `\\x${lead.toString(16).toUpperCase().padStart(2, '0')}\\x${trail
            .toString(16)
            .toUpperCase()
            .padStart(2, '0')}`;
        } else out += ch;
      }
      return out;
    },
    stats: {
      singleBytes: [...singleToChar.keys()].filter((k) => k < 0x100).length,
      pairs: [...singleToChar.keys()].filter((k) => k >= 0x100).length,
      chars: charToBytes.size,
      aliasPairs: aliasBytes.length,
    },
  };
  cache.set(key, codec);
  return codec;
}

/** 单个字节是否落在私用区回退字符里。 */
export function isFallbackChar(ch) {
  const cp = ch.codePointAt(0);
  return cp >= FALLBACK_BASE && cp <= FALLBACK_BASE + 0xff;
}

/** 文本里是否含回退字符（说明原始字节有脏数据）。 */
export function hasFallback(text) {
  for (const ch of text) if (isFallbackChar(ch)) return true;
  return false;
}
