/**
 * 码页可信度（plausibility）判据 —— 用于判定「这一段字节更像是哪个码页」。
 *
 * 为什么不能只靠「能不能解码」：
 *   GBK 与 Shift_JIS 的字节空间高度重叠，同一串字节往往在两种码页下都能解出「合法字符」，
 *   只是其中一种是乱码。例如「結婚編１」的字节 8C 8B 8C 8E 95 55 82 50：
 *     cp932 → 結婚編１（正确）
 *     cp936 → 寢崶曇侾（合法但无意义）
 *   两者都不产生非法字节，所以「非法字节率」区分不了。
 *
 * 判据：常用字区命中率。
 *   每种东亚码页都把最常用的字放在一个固定的「区」里，而乱码通常落在符号区/次常用区：
 *     GB2312 一级汉字   lead 0xB0-0xD7, trail 0xA1-0xFE   （3755 个最常用汉字）
 *     JIS X 0208 一级   lead 0x88-0x9F, trail 0x40-0xFC   （第 16-47 区）
 *     Big5 常用字       lead 0xA4-0xC6
 *     KS X 1001 常用谚文 lead 0xB0-0xC8
 *   真实文本（尤其人名、地图名、界面用语）几乎全落在这些区里；乱码则不会。
 *
 * 单串判定 → 多串投票：一段文本可能有脏字节，但整个工程里成百上千个字符串的投票很稳。
 */
import { getCodec, bytesOf } from './codecs.mjs';

/** 各码页的「常用区」 */
const REGION = {
  // GBK：0xA1-0xA9 符号/全角假名，0xB0-0xD7 GB2312 一级汉字。
  // 全角假名区必须算进来 —— 中文译制工程常把日文名用 GBK 写入。
  cp936: (l, t) => ((l >= 0xa1 && l <= 0xa9) || (l >= 0xb0 && l <= 0xd7)) && t >= 0xa1 && t <= 0xfe,
  // Shift_JIS：0x81-0x84 符号/假名，0x88-0x9F JIS 一级汉字
  cp932: (l, t) => ((l >= 0x81 && l <= 0x84) || (l >= 0x88 && l <= 0x9f)) && t >= 0x40 && t <= 0xfc && t !== 0x7f,
  cp950: (l, t) => l >= 0xa4 && l <= 0xc6 && ((t >= 0x40 && t <= 0x7e) || (t >= 0xa1 && t <= 0xfe)),
  cp949: (l, t) => l >= 0xb0 && l <= 0xc8 && t >= 0x41 && t <= 0xfe,
  eucjp: (l, t) => l >= 0xb0 && l <= 0xcf && t >= 0xa1 && t <= 0xfe,
};

/** 该码页的双字节序列判定（lead, trail 合法性） */
const PAIR = {
  cp936: (l, t) => l >= 0x81 && l <= 0xfe && t >= 0x40 && t <= 0xfe && t !== 0x7f,
  cp932: (l, t) => ((l >= 0x81 && l <= 0x9f) || (l >= 0xe0 && l <= 0xfc)) && t >= 0x40 && t <= 0xfc && t !== 0x7f,
  cp950: (l, t) => l >= 0x81 && l <= 0xfe && ((t >= 0x40 && t <= 0x7e) || (t >= 0xa1 && t <= 0xfe)),
  cp949: (l, t) => l >= 0x81 && l <= 0xfe && t >= 0x41 && t <= 0xfe,
  eucjp: (l, t) => l >= 0xa1 && l <= 0xfe && t >= 0xa1 && t <= 0xfe,
};

/**
 * 对一段字节串评估某个码页的可信度。
 * @returns {{nonAscii:number, pairs:number, inRegion:number, fallback:number, plaus:number, usable:boolean}}
 */
export function plausibility(bytes, encoding) {
  const pairOk = PAIR[encoding];
  const inRegion = REGION[encoding];
  if (!pairOk || !inRegion) {
    return { nonAscii: 0, pairs: 0, inRegion: 0, fallback: 0, plaus: 0, usable: false };
  }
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
  // 回退字符（码页里根本不存在的字节组合）也是强负面信号
  let fallback = 0;
  try {
    const s = getCodec(encoding).decode(bytes);
    for (const ch of s) if (ch.codePointAt(0) >= 0xf0000) fallback++;
  } catch {
    fallback = 1;
  }
  const plaus = pairs ? hits / pairs : 0;
  return {
    nonAscii,
    pairs,
    inRegion: hits,
    fallback,
    plaus: fallback > 0 ? -1 : plaus,
    usable: nonAscii > 0,
  };
}

/**
 * 多串投票判定码页。
 * 每条字符串只在「含非 ASCII 字节」时投票；投给 plaus 最高者（并列则比较 inRegion 总数）。
 * @param byteStrs latin1 字节串数组
 * @param candidates 候选码页列表
 * @returns {{encoding:string, votes:Record<string,number>, detail:any[], margin:number}}
 */
export function voteEncoding(byteStrs, candidates = ['cp936', 'cp932', 'cp949', 'cp950']) {
  const votes = Object.fromEntries(candidates.map((c) => [c, 0]));
  const totals = Object.fromEntries(candidates.map((c) => [c, { inRegion: 0, pairs: 0, fallback: 0 }]));
  let voters = 0;
  const detail = [];

  for (const raw of byteStrs ?? []) {
    if (!raw) continue;
    const bytes = typeof raw === 'string' ? bytesOf(raw) : raw;
    const scored = candidates.map((enc) => ({ enc, ...plausibility(bytes, enc) }));
    const usable = scored.filter((s) => s.usable);
    if (!usable.length) continue;
    voters++;
    for (const s of scored) {
      totals[s.enc].inRegion += s.inRegion;
      totals[s.enc].pairs += s.pairs;
      totals[s.enc].fallback += s.fallback;
    }
    usable.sort((a, b) => b.plaus - a.plaus || b.inRegion - a.inRegion);
    const top = usable[0];
    const second = usable[1];
    // 只在有明显优势时计票，避免把中性/歧义字符串算进来
    if (!second || top.plaus - second.plaus >= 0.15) votes[top.enc]++;
    if (detail.length < 40) detail.push({ enc: top.enc, plaus: +top.plaus.toFixed(2), text: top.enc });
  }

  const ranked = candidates
    .map((enc) => ({ encoding: enc, votes: votes[enc], ...totals[enc] }))
    .sort((a, b) => b.votes - a.votes || a.fallback - b.fallback || b.inRegion - a.inRegion);
  const best = ranked[0];
  const second = ranked[1];
  const margin = voters ? (best.votes - (second?.votes ?? 0)) / voters : 0;
  return { encoding: best.encoding, votes, ranked, voters, margin, detail };
}
