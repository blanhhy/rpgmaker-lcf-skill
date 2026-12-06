/**
 * 移动路线（MoveRoute）编解码。
 *
 * LCF 里 11330 移动事件的路线不在 string 字段，而在 parameters[4..]，
 * 是一段「每个 int 当一个字节用」的打包字节流。
 *
 * 指令格式（EasyRPG-Player game_interpreter_shared.cpp DecodeMove）：
 *   command_id            1 个 int
 *   32/33 开关ON/OFF      + 1 个 BER 整数（开关 ID）
 *   34 更换行走图         + BER 长度 + 该长度字节 + 1 个 BER（图像索引）
 *   35 播放 SE            + BER 长度 + 该长度字节 + 3 个 BER（音量/节拍/平衡）
 *   其余 (0~31, 36~41)    无参数
 *
 * BER：value<<=7 | (b & 0x7F)，b & 0x80 表示后面还有字节（大端 7 位分组）。
 */

export const MOVE_COMMANDS = {
  0: '向上移动', 1: '向右移动', 2: '向下移动', 3: '向左移动',
  4: '向右上移动', 5: '向右下移动', 6: '向左下移动', 7: '向左上移动',
  8: '随机移动', 9: '接近主角', 10: '远离主角', 11: '前进一步',
  12: '面向上', 13: '面向右', 14: '面向下', 15: '面向左',
  16: '右转90度', 17: '左转90度', 18: '转180度', 19: '随机转向',
  20: '随机面向', 21: '面向主角', 22: '背对主角',
  23: '等待', 24: '开始跳跃', 25: '结束跳跃',
  26: '锁定朝向', 27: '解除锁定朝向',
  28: '加速', 29: '减速', 30: '提高移动频率', 31: '降低移动频率',
  32: '开关ON', 33: '开关OFF', 34: '更换行走图', 35: '播放SE',
  36: '允许穿透', 37: '禁止穿透', 38: '停止动画', 39: '开始动画',
  40: '增加透明度', 41: '减少透明度',
};

const NEEDS_SWITCH = new Set([32, 33]);
const NEEDS_GRAPHIC = new Set([34]);
const NEEDS_SOUND = new Set([35]);

// ── BER ──────────────────────────────────────────────
export function encodeBer(value) {
  const bytes = [value & 0x7f];
  let v = value >>> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

export function decodeBer(read) {
  let value = 0;
  for (;;) {
    const b = read();
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return value;
}

// ── 路线 → int[] ─────────────────────────────────────
/**
 * @param {Array} route  [{id, switchId?, name?, index?, volume?, tempo?, balance?}]
 * @param {(s:string)=>Uint8Array} encodeText 文本→字节（用工程码页）
 */
export function encodeRoute(route, encodeText) {
  const out = [];
  for (const step of route) {
    const id = step.id;
    out.push(id);
    if (NEEDS_SWITCH.has(id)) {
      out.push(...encodeBer(step.switchId ?? 1));
    } else if (NEEDS_GRAPHIC.has(id)) {
      const bytes = encodeText(step.name ?? '');
      out.push(...encodeBer(bytes.length));
      for (const b of bytes) out.push(b);
      out.push(...encodeBer(step.index ?? 0));
    } else if (NEEDS_SOUND.has(id)) {
      const bytes = encodeText(step.name ?? '');
      out.push(...encodeBer(bytes.length));
      for (const b of bytes) out.push(b);
      out.push(...encodeBer(step.volume ?? 100));
      out.push(...encodeBer(step.tempo ?? 100));
      out.push(...encodeBer(step.balance ?? 50));
    }
  }
  return out;
}

/**
 * @param {number[]} ints parameters[4..]
 * @param {(bytes:Uint8Array)=>string} decodeText
 */
export function decodeRoute(ints, decodeText) {
  let i = 0;
  const read = () => ints[i++];
  const route = [];
  while (i < ints.length) {
    const id = read();
    if (id === undefined) break;
    const step = { id, cn: MOVE_COMMANDS[id] ?? `未知(${id})` };
    if (NEEDS_SWITCH.has(id)) {
      step.switchId = decodeBer(read);
    } else if (NEEDS_GRAPHIC.has(id)) {
      const len = decodeBer(read);
      const bytes = [];
      for (let k = 0; k < len; k++) bytes.push(read());
      step.name = decodeText(Uint8Array.from(bytes));
      step.index = decodeBer(read);
    } else if (NEEDS_SOUND.has(id)) {
      const len = decodeBer(read);
      const bytes = [];
      for (let k = 0; k < len; k++) bytes.push(read());
      step.name = decodeText(Uint8Array.from(bytes));
      step.volume = decodeBer(read);
      step.tempo = decodeBer(read);
      step.balance = decodeBer(read);
    }
    route.push(step);
  }
  return route;
}

/** 文本形式：每行一个移动指令，如 `34 更换行走图 "Hero" 0` */
export function routeToText(route) {
  return route
    .map((s) => {
      const parts = [String(s.id), s.cn];
      if (s.switchId !== undefined) parts.push('开关=' + s.switchId);
      if (s.name !== undefined) parts.push(JSON.stringify(s.name));
      if (s.index !== undefined) parts.push('索引=' + s.index);
      if (s.volume !== undefined) parts.push(`音量=${s.volume} 节拍=${s.tempo} 平衡=${s.balance}`);
      return parts.join(' ');
    })
    .join('\n');
}
