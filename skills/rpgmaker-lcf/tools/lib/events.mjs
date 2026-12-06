/**
 * 事件指令的「文本 ⇄ LCF 结构」转换。
 *
 * LCF 里事件是一串扁平的 {code, indent, string, parameters}。
 * 本模块提供两个方向的转换：
 *   disassemble(commands)  → 可读文本（用于阅读/审阅/交给模型改写）
 *   assemble(text)         → 结构（用于写回）
 *
 * 文本格式（每行一条指令）：
 *
 *   <缩进><code> <中文名> "<正文>" 参数名=值 参数名=值 …
 *
 * 例：
 *   10130 显示脸图 "16477" 脸图编号=2 显示在右侧=否 左右翻转=否
 *   10110 显示文章 "我要为黑市唱首歌"
 *   12010 条件分歧 条件类型=变量 参数1=1 参数2=0 参数3=0 比较运算符=等于 存在否则分支=否
 *     10110 显示文章 "分支内的台词"
 *   22010 除此以外
 *   22011 分歧结束
 *
 * 约定：
 * - 中文名只是给人看的，解析时只看行首的 code；行首没有 code 的行会被当成上一行正文的续行。
 * - 正文用双引号包裹并按 JSON 规则转义（\n 表示换行，\" 表示引号）。
 * - 参数用 `名字=值`；没被指令元数据覆盖的下标写成 `p7=0`。
 * - 缩进用两个空格，表示 indent。解析时可以自动重算（assemble(text, {reindent:true})）。
 */
import { COMMANDS } from './commands-data.mjs';

/** code -> 指令元数据 */
const BY_CODE = new Map(COMMANDS.map((c) => [c.code, c]));

export function commandInfo(code) {
  return BY_CODE.get(code) ?? null;
}

// ── 块结构 ───────────────────────────────────────────────────────────────
/** 开块：其后的指令 indent+1 */
const OPENER = new Set([
  10140, // 显示选项（后面跟 20140 分支）
  12010, // 条件分歧
  12210, // 循环
  13310, // 条件分歧（战斗）
  10710, // 敌人出现（战斗事件：后面跟 20710/20711/20712 分支）
  10720, // 商店
  10730, // 旅馆
]);
/** 分界：与开块同层，其后的指令 indent+1 */
const MIDDLE = new Set([
  20140, // 选项分支
  22010, // 除此以外
  23310, // 除此以外（战斗）
  20710, 20711, 20712, // 胜利/逃跑/失败
  20720, 20721, // 交易/不交易
  20730, 20731, // 住宿/不住宿
]);
/** 闭块：回到开块的上一层 */
const CLOSER = new Set([20141, 22011, 22210, 23311, 20713, 20722, 20732]);

export const BLOCK = { OPENER, MIDDLE, CLOSER };

/**
 * 按块结构重算每条指令的 indent。
 *
 * 真实工程里存在**没有配平**的事件（商店/旅馆块可以不带 20722、10710 敌人出现没有战斗
 * 分支、条件分歧只写 22011 不写 22010 等），原版编辑器并不强制配平，且未闭合的块
 * 其内容**不会缩进**。所以这里先按标准模型算，结束时把仍未闭合的开块视为普通指令
 * 再算一遍，直到没有未闭合的开块为止。
 */
export function reindent(commands, warnings = []) {
  const res = simulate(commands);
  if (res.unclosed.length) {
    warnings.push(`块结构未闭合：结束时还有 ${res.unclosed.length} 层（原版编辑器允许，故不报错）`);
  }
  return res.out;
}

function simulate(commands, demoted = new Set()) {
  const stack = [];
  const out = commands.map((c, i) => {
    const isMiddle = MIDDLE.has(c.code);
    const isClose = CLOSER.has(c.code);
    // 分界与闭块都和「开块」同层：先退出一层
    if (isMiddle || isClose) {
      if (stack.length) stack.pop();
    }
    const indent = stack.length;
    if (isMiddle) stack.push(-1); // 分界之后又是新的一层
    else if (isOpenerAt(commands, i) && !demoted.has(i)) stack.push(i);
    return { ...c, indent };
  });
  return { out, unclosed: stack.filter((x) => x >= 0) };
}

/**
 * 该位置是否真的是「开块」。
 * 特例：10710 敌人出现只有在后面跟着 20710/20711/20712 战斗分支时才算开块
 * （不带战斗分支的 10710 在原版编辑器里不产生缩进）。
 */
function isOpenerAt(commands, i) {
  const code = commands[i].code;
  if (!OPENER.has(code)) return false;
  // 10710 敌人出现：只有后面跟着 20710/20711/20712 战斗分支时才开块
  if (code === 10710) return followedBy(commands, i, [20710, 20711, 20712]);
  // 10720 商店 / 10730 旅馆：只有后面跟着对应分支时才开块
  if (code === 10720) return followedBy(commands, i, [20720, 20721]);
  if (code === 10730) return followedBy(commands, i, [20730, 20731]);
  return true;
}

/** 跳过 code 10 占位，看下一条指令是否属于给定集合 */
function followedBy(commands, i, codes) {
  for (let j = i + 1; j < commands.length; j++) {
    const c = commands[j].code;
    if (c === 10) continue;
    return codes.includes(c);
  }
  return false;
}

/** 严格校验块结构，返回问题列表（空数组=完全配平） */
export function validateBlocks(commands) {
  const warnings = [];
  reindent(commands, warnings);
  return warnings;
}

// ── 反汇编 ───────────────────────────────────────────────────────────────
const NAME_BY_PARAM = new Map(); // code -> Map(name -> index)
for (const c of COMMANDS) {
  const m = new Map();
  for (const p of c.params ?? []) if (p.name) m.set(p.name, p.i);
  NAME_BY_PARAM.set(c.code, m);
}

function quote(s) {
  return JSON.stringify(s ?? '');
}

/** 值里含空格时必须加引号，否则汇编时的分词会把它切开 */
function maybeQuote(s) {
  return /[\s"\\]/.test(s) ? JSON.stringify(s) : s;
}

function formatValue(meta, p, v) {
  // 只有 0/1 才渲染成 是/否：真实语料里 bool 位可能被塞进任意整数（Maniac/脏数据），
  // 一律渲染成 是/否 会把数值丢掉，反汇编→汇编就不再是恒等变换。
  if (p.type === 'bool' && (v === 0 || v === 1)) return v ? '是' : '否';
  if (p.type === 'enum' && p.values && p.values[v] !== undefined) {
    return maybeQuote(String(p.values[v]));
  }
  return String(v);
}

/** 反汇编：EventCommand[] -> 文本 */
export function disassemble(commands, opts = {}) {
  const lines = [];
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i];
    const pad = '  '.repeat(c.indent ?? 0);
    const meta = BY_CODE.get(c.code);
    const label = meta ? `${meta.code} ${meta.cn || meta.name}` : `${c.code} (未知指令)`;
    let line = pad + label;
    if (c.string) line += ' ' + quote(c.string);
    const parts = [];
    const params = c.parameters ?? [];
    if (params.length) {
      const names = NAME_BY_PARAM.get(c.code) ?? new Map();
      const byIndex = new Map((meta?.params ?? []).map((p) => [p.i, p]));
      for (let k = 0; k < params.length; k++) {
        const v = params[k];
        const p = byIndex.get(k);
        if (p && p.name && !p.variadic) parts.push(`${p.name}=${formatValue(meta, p, v)}`);
        else if (p && p.variadic) {
          // 变长段：一次输出全部剩余元素
          parts.push(`${p.name}=${params.slice(k).join(',')}`);
          break;
        } else parts.push(`p${k}=${v}`);
      }
    }
    if (parts.length) line += '  ' + parts.join(' ');
    lines.push(opts.numbers ? `${String(i + 1).padStart(3)}|${line}` : line);
  }
  return lines.join('\n');
}

// ── 汇编 ─────────────────────────────────────────────────────────────────
/**
 * 按空白切分参数，但尊重双引号（枚举文字可能含空格，如 "Game Over"）。
 */
function tokenizeParams(s) {
  const out = [];
  let cur = '';
  let inQ = false;
  let esc = false;
  for (const ch of s) {
    if (esc) { cur += ch; esc = false; continue; }
    if (ch === '\\' && inQ) { cur += ch; esc = true; continue; }
    if (ch === '"') { cur += ch; inQ = !inQ; continue; }
    if (!inQ && /\s/.test(ch)) {
      if (cur) { out.push(cur); cur = ''; }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** 把 "脸图编号=2" 的右侧文本转成数值/字符串 */
function parseValue(p, raw) {
  let t = raw.trim();
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    try { t = JSON.parse(t); } catch { t = t.slice(1, -1); }
    t = String(t);
  }
  if (p?.type === 'enum' && p.values) {
    // 允许写枚举文字，也允许写数字
    for (const [k, label] of Object.entries(p.values)) {
      if (String(label) === t) return Number(k);
    }
  }
  if (p?.type === 'bool') {
    if (t === '是' || t === 'true' || t === '1') return 1;
    if (t === '否' || t === 'false' || t === '0') return 0;
  }
  if (/^-?\d+$/.test(t)) return Number(t);
  return t;
}

/**
 * 汇编：文本 -> EventCommand[]
 * @param {string} text
 * @param {{reindent?:boolean}} opts reindent=true 时按块结构重算 indent
 */
export function assemble(text, opts = {}) {
  const out = [];
  const rawLines = String(text).split(/\r?\n/);
  for (let ln = 0; ln < rawLines.length; ln++) {
    // 容忍带行号的导出格式："  12|   say ..."
    const raw = rawLines[ln].replace(/^\s*\d+\|/, '');
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    const m = /^(\d+)\b\s*(.*)$/.exec(trimmed);
    if (!m) {
      // 没有行首 code：当作上一条指令正文的续行
      const last = out[out.length - 1];
      if (!last) throw new Error(`第 ${ln + 1} 行无法解析（不是指令，也没有可续接的上一条）: ${trimmed}`);
      last.string += '\n' + trimmed;
      continue;
    }
    const code = Number(m[1]);
    const meta = BY_CODE.get(code);
    if (!meta) throw new Error(`第 ${ln + 1} 行：未知指令码 ${code}（用 lcf.mjs codes 查可用码）`);

    const indent = opts.reindent ? 0 : Math.floor((raw.length - raw.trimStart().length) / 2);
    let rest = m[2];

    // 取正文：第一个 " 到与之配对的 " （JSON 转义）
    // 注意：参数值也可能是带引号的枚举文字（如 defeatMode="Game Over"），
    // 所以只有当引号出现在第一个 '=' 之前时才算正文。
    let str = '';
    const firstEq = rest.indexOf('=');
    const q = rest.indexOf('"');
    if (q >= 0 && (firstEq < 0 || q < firstEq)) {
      let end = -1;
      let esc = false;
      for (let i = q + 1; i < rest.length; i++) {
        const ch = rest[i];
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === '"') { end = i; break; }
      }
      if (end < 0) throw new Error(`第 ${ln + 1} 行：正文引号没有闭合`);
      try {
        str = JSON.parse(rest.slice(q, end + 1));
      } catch {
        throw new Error(`第 ${ln + 1} 行：正文不是合法的 JSON 字符串`);
      }
      rest = rest.slice(0, q) + ' ' + rest.slice(end + 1);
    }

    // 取参数：name=value 或 pN=value；value 可能被 JSON 引号包裹（枚举文字含空格时）
    const params = [];
    const byName = NAME_BY_PARAM.get(code) ?? new Map();
    const byIndex = new Map((meta.params ?? []).map((p) => [p.i, p]));
    const tokens = tokenizeParams(rest);
    let variadicFrom = -1;
    let variadicVals = null;
    for (const tok of tokens) {
      const eq = tok.indexOf('=');
      if (eq < 0) continue; // 忽略中文名残留
      const key = tok.slice(0, eq);
      const val = tok.slice(eq + 1);
      let idx;
      let p = null;
      if (/^p\d+$/.test(key)) {
        idx = Number(key.slice(1));
        p = byIndex.get(idx) ?? null;
      } else if (byName.has(key)) {
        idx = byName.get(key);
        p = byIndex.get(idx) ?? null;
      } else continue; // 不认识的参数名，忽略
      if (p?.variadic) {
        variadicFrom = idx;
        variadicVals = val.split(',').filter((x) => x !== '').map((x) => parseValue(p, x));
        continue;
      }
      params[idx] = parseValue(p, val);
    }
    // 补齐空洞（缺的当 0）
    for (let i = 0; i < params.length; i++) if (params[i] === undefined) params[i] = 0;
    if (variadicFrom >= 0) {
      params.length = variadicFrom;
      params.push(...variadicVals);
    }
    out.push({ code, indent, string: str, parameters: params });
  }
  return opts.reindent ? reindent(out) : out;
}

// ── 高层语法糖（写常见事件时更省事） ────────────────────────────────────
/**
 * 把「台词脚本」编译成事件指令。
 *
 * 语法（每行一句，空行忽略，# 开头是注释）：
 *   say 台词              显示文章
 *   say 脸图名/编号 台词   显示文章（带脸图，位置在左）
 *   face 脸图名/编号 [右] [翻转]
 *   cont 台词             续行（20110）
 *   wait 秒               等待（秒可带小数）
 *   bgm 曲名 [音量]
 *   se 音效名 [音量]
 *   pic 编号 图片名 x y [缩放] [不透明度]
 *   erasepic 编号
 *   movepic 编号 x y [时长]
 *   tint r g b s [时长]
 *   flash r g b s [时长]
 *   shake 强度 速度 [时长]
 *   move 事件ID x y       移动事件（瞬移到坐标）
 *   label 名字
 *   jump 名字
 *   loop / endloop
 *   if 开关 编号 [开|关]  … else … endif
 *   var 变量 值           变量赋值（单个）
 *   sw 开关 开|关
 *   comment 文字
 *   end                   结束事件处理
 *   call 公共事件编号
 *
 * 这是给「几句话+少量演出」的小脚本用的；复杂逻辑请直接写 code 形式。
 */
/** 画面特效参数：数值 + 可选「是/否」（等待）+ 可选「单次/开始/结束」（方式） */
function parseEffectArgs(rest) {
  const nums = [];
  let wait = 1;
  let mode = 0;
  for (const tok of rest.split(/\s+/).filter(Boolean)) {
    if (tok === '是' || tok === 'true' || tok === '等待') { wait = 1; continue; }
    if (tok === '否' || tok === 'false' || tok === '不等待') { wait = 0; continue; }
    if (tok === '单次') { mode = 0; continue; }
    if (tok === '开始' || tok === '持续') { mode = 1; continue; }
    if (tok === '结束') { mode = 2; continue; }
    const n = Number(tok);
    if (!Number.isFinite(n)) throw new Error(`无法识别的参数「${tok}」（${rest}）`);
    nums.push(n);
  }
  return { nums, wait, mode };
}

/** 条件分歧的比较运算符 → 参数值 */
const OPERATORS = {
  '==': 0, '等于': 0,
  '>=': 1, '大于等于': 1,
  '<=': 2, '小于等于': 2,
  '>': 3, '大于': 3,
  '<': 4, '小于': 4,
  '!=': 5, '不等于': 5,
};

/** 变量操作的运算 → 参数值 */
const VAR_OPS = {
  '=': 0, '赋值': 0, '设为': 0,
  '+': 1, '加': 1, '增加': 1,
  '-': 2, '减': 2, '减少': 2,
  '*': 3, '乘': 3,
  '/': 4, '除': 4,
  '%': 5, '模': 5,
};

export function compileScript(text, ctx = {}) {
  const engine = ctx.engine === '2k3' ? '2k3' : '2k';
  const cmds = [];
  const labels = new Map();
  const jumpFix = [];
  const stack = [];

  const push = (code, params = [], string = '') => {
    cmds.push({ code, indent: stack.length, string, parameters: params });
  };
  // 每层 if 的 else 位置，用于回填 hasElse
  const ifStack = [];
  const choiceStack = [];
  const battleStack = [];

  const lines = String(text).split(/\r?\n/);
  for (let ln = 0; ln < lines.length; ln++) {
    const line = lines[ln].trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const [kw, ...restArr] = line.split(/\s+/);
    const rest = line.slice(kw.length).trim();
    switch (kw) {
      case 'say': {
        // 支持「say 脸图名/编号 正文」，也可直接「say 正文」
        const m = /^(\S+\/\d+)\s+(.+)$/.exec(rest);
        if (m) {
          const [file, idxRaw] = m[1].split('/');
          push(10130, [Number(idxRaw), 0, 0], file);
          push(10110, [], m[2]);
        } else {
          push(10110, [], rest);
        }
        break;
      }
      case 'face': {
        const [spec, ...flags] = rest.split(/\s+/);
        const [file, idxRaw] = spec.split('/');
        push(10130, [Number(idxRaw ?? 0), flags.includes('右') ? 1 : 0, flags.includes('翻转') ? 1 : 0], file);
        break;
      }
      case 'cont': push(20110, [], rest); break;
      case 'wait': push(11410, ctx.engine === '2k3' ? [Math.round(Number(rest) * 10), 0] : [Math.round(Number(rest) * 10)]); break;
      case 'bgm': {
        const parts = rest.split(/\s+/);
        const name = parts[0] ?? '';
        const stop = name === '停止' || name === 'stop' || name === 'stopbgm';
        const vol = parts[1] !== undefined ? Number(parts[1]) : 100;
        push(11510, [0, vol, 100, 50], stop ? '' : name);
        break;
      }
      case 'se': {
        const parts = rest.split(/\s+/);
        push(11550, [parts[1] !== undefined ? Number(parts[1]) : 100, 100, 50], parts[0] ?? '');
        break;
      }
      case 'pic': {
        const p = rest.split(/\s+/);
        push(11110, [
          Number(p[0]), 0, Number(p[2]), Number(p[3]), 0,
          p[4] !== undefined ? Number(p[4]) : 100,
          p[5] !== undefined ? Number(p[5]) : 100,
          0, 100, 100, 100, 100, 0, 0,
        ], p[1]);
        break;
      }
      case 'erasepic': {
        const params = [Number(rest)];
        if (ctx.engine === '2k3') params.push(0, 0);
        push(11130, params);
        break;
      }
      case 'movepic': {
        const p = rest.split(/\s+/);
        const base = [
          Number(p[0]), 0, Number(p[1]), Number(p[2]), 0,
          100, 100, 0, 100, 100, 100, 100, 0, 0,
          p[3] !== undefined ? Math.round(Number(p[3]) * 10) : 10,
          0,
        ];
        if (ctx.engine === '2k3') while (base.length < 22) base.push(0);
        push(11120, base);
        break;
      }
      case 'tint': {
        const { nums, wait } = parseEffectArgs(rest);
        push(11030, [nums[0], nums[1], nums[2], nums[3] ?? 100, nums[4] !== undefined ? Math.round(nums[4] * 10) : 10, wait]);
        break;
      }
      case 'flash': {
        const { nums, wait, mode } = parseEffectArgs(rest);
        const params = [nums[0], nums[1], nums[2], nums[3] ?? 31, nums[4] !== undefined ? Math.round(nums[4] * 10) : 10, wait];
        if (ctx.engine === '2k3') params.push(mode);
        else if (mode !== 0) throw new Error(`flash 的「开始 / 结束」是 2k3 才有的方式，2k 引擎只能用单次闪烁`);
        push(11040, params);
        break;
      }
      case 'shake': {
        const { nums, wait, mode } = parseEffectArgs(rest);
        const params = [nums[0] ?? 5, nums[1] ?? 5, nums[2] !== undefined ? Math.round(nums[2] * 10) : 10, wait];
        if (ctx.engine === '2k3') params.push(mode);
        else if (mode !== 0) throw new Error(`shake 的「开始 / 结束」是 2k3 才有的方式，2k 引擎只能用单次震动`);
        push(11050, params);
        break;
      }
      case 'move': {
        const p = rest.split(/\s+/).map(Number);
        push(10860, ctx.engine === '2k' ? [p[0], 0, p[1], p[2]] : [p[0], 0, p[1], p[2], 0]);
        break;
      }
      case 'walk': {
        // walk <事件ID> <上|下|左|右> [步数]：生成 11330 移动事件 + 移动路线
        const [whoRaw, dir, stepsRaw] = rest.split(/\s+/);
        const who = Number(whoRaw);
        const steps = stepsRaw ? Number(stepsRaw) : 1;
        const DIR = { 上: 0, 下: 2, 左: 3, 右: 1, up: 0, down: 2, left: 3, right: 1 };
        const code = DIR[dir];
        if (!Number.isFinite(who) || code === undefined || !(steps > 0)) {
          throw new Error(`walk 用法：walk <事件ID> <上|下|左|右> [步数]（收到「${rest}」）`);
        }
        push(11330, [who, 8, 0, 0, ...Array(steps).fill(code)]);
        break;
      }
      case 'turn': {
        // turn <事件ID> <上|下|左|右>：只转向，不移动
        const [whoRaw, dir] = rest.split(/\s+/);
        const who = Number(whoRaw);
        const DIR = { 上: 12, 下: 14, 左: 15, 右: 13, up: 12, down: 14, left: 15, right: 13 };
        const code = DIR[dir];
        if (!Number.isFinite(who) || code === undefined) {
          throw new Error(`turn 用法：turn <事件ID> <上|下|左|右>（收到「${rest}」）`);
        }
        push(11330, [who, 8, 0, 0, code]);
        break;
      }
      case 'battle': {
        // battle <敌群ID> [正常|先制|背后|包围|夹击]
        const p = rest.split(/\s+/);
        const troop = Number(p[0]) || 1;
        const COND = { 正常: 0, 先制: 1, 背后: 2, 包围: 3, 夹击: 4 };
        const cond = COND[p[1]] ?? 0;
        // 布局：[敌群模式, 敌群ID, 背景模式, 逃跑, 失败, 先制标志, (2k3)战斗条件, 队形, 地形, 保留]
        const params = [0, troop, 0, 0, 0, engine === '2k3' ? 0 : (cond === 1 ? 1 : 0)];
        if (engine === '2k3') params.push(cond, 0, 0, 0);
        push(10710, params);
        battleStack.push({ at: cmds.length - 1, branches: 0 });
        stack.push('battle');
        break;
      }
      case 'win': case 'escape': case 'lose': {
        const top = battleStack[battleStack.length - 1];
        if (!top) throw new Error(`第 ${ln + 1} 行：${kw} 没有对应的 battle`);
        stack.pop();
        push({ win: 20710, escape: 20711, lose: 20712 }[kw]);
        top.branches += 1;
        stack.push('battle');
        break;
      }
      case 'endbattle': {
        const top = battleStack.pop();
        if (!top) throw new Error(`第 ${ln + 1} 行：endbattle 没有对应的 battle`);
        if (!top.branches) throw new Error(`第 ${ln + 1} 行：battle 至少要有一个 win / escape / lose 分支`);
        stack.pop();
        push(20713);
        break;
      }
      case 'shop': {
        // shop [买|卖|买卖] 商品ID...
        let p = rest.split(/\s+/).filter(Boolean);
        let type = 0;
        if (p[0] === '买') { type = 1; p = p.slice(1); }
        else if (p[0] === '卖') { type = 2; p = p.slice(1); }
        else if (p[0] === '买卖') { p = p.slice(1); }
        const goods = p.map(Number);
        if (!goods.length || goods.some((n) => !Number.isFinite(n))) {
          throw new Error(`第 ${ln + 1} 行：shop 用法 shop [买|卖|买卖] 商品ID...`);
        }
        push(10720, [type, 0, 0, 0, ...goods]);
        break;
      }
      case 'inn': push(10730, [0, Number(rest) || 0, 0]); break;
      case 'timer': {
        if (rest === '停止' || rest === 'stop') { push(10230, [2, 0, 0, 0, 0]); break; }
        const sec = Number(rest);
        if (!Number.isFinite(sec) || sec < 0) throw new Error(`第 ${ln + 1} 行：timer 用法 timer <秒> 或 timer 停止`);
        push(10230, [0, 0, sec, 0, 0]);
        push(10230, [1, 0, 0, 1, 0]);
        break;
      }
      case 'label': labels.set(rest, cmds.length); push(12110, [], rest); break;
      case 'jump': jumpFix.push({ at: cmds.length, label: rest }); push(12120, [], rest); break;
      case 'loop': push(12210); stack.push('loop'); break;
      case 'endloop': stack.pop(); push(22210); break;
      case 'break': push(12220); break;
      case 'if': {
        const p = rest.split(/\s+/);
        if (p[0] === '开关' || p[0] === 'sw') {
          const id = Number(p[1]);
          const on = p[2] !== '关' && p[2] !== '0';
          push(12010, [0, id, on ? 0 : 1, 0, 0, 0]);
        } else if (p[0] === '变量' || p[0] === 'var') {
          const id = Number(p[1]);
          const op = OPERATORS[p[2]];
          if (op === undefined) throw new Error(`第 ${ln + 1} 行：不认识的比较运算符「${p[2]}」（可用 == >= <= > < != 或 等于/大于等于/小于等于/大于/小于/不等于）`);
          const val = Number(p[3]);
          push(12010, [1, id, 0, val, op, 0]);
        } else throw new Error(`第 ${ln + 1} 行：if 只支持「开关 编号 开/关」或「变量 编号 运算符 值」`);
        ifStack.push({ at: cmds.length - 1, hasElse: 0 });
        stack.push('if');
        break;
      }
      case 'else': {
        const top = ifStack[ifStack.length - 1];
        if (!top) throw new Error(`第 ${ln + 1} 行：else 没有对应的 if`);
        stack.pop();
        push(22010);
        top.hasElse = 1;
        stack.push('if');
        break;
      }
      case 'endif': {
        const top = ifStack.pop();
        if (!top) throw new Error(`第 ${ln + 1} 行：endif 没有对应的 if`);
        stack.pop();
        push(22011);
        cmds[top.at].parameters[5] = top.hasElse;
        break;
      }
      case 'choice': {
        // choice [取消分支类型|禁止] —— 之后用 opt 逐个开启分支
        let t = 4;
        if (rest && rest !== '禁止' && rest !== '禁止取消') {
          t = Number(rest);
          if (!Number.isFinite(t)) throw new Error(`第 ${ln + 1} 行：choice 的参数只能是取消分支编号或「禁止」`);
        }
        choiceStack.push({ at: cmds.length, opts: 0 });
        push(10140, [t]);
        stack.push('choice');
        break;
      }
      case 'opt': {
        // opt [分支编号] —— 关闭上一分支，开启本分支
        const top = choiceStack[choiceStack.length - 1];
        if (!top) throw new Error(`第 ${ln + 1} 行：opt 没有对应的 choice`);
        stack.pop(); // 上一个分支体（或 choice 本身）
        top.opts += 1;
        const idx = rest === '' ? top.opts : Number(rest);
        push(20140, [Number.isFinite(idx) ? idx : top.opts]);
        stack.push('choice');
        break;
      }
      case 'endchoice': {
        const top = choiceStack.pop();
        if (!top) throw new Error(`第 ${ln + 1} 行：endchoice 没有对应的 choice`);
        stack.pop();
        if (top.opts === 0) throw new Error(`第 ${ln + 1} 行：choice 至少要有一个 opt 分支`);
        push(20141);
        break;
      }
      case 'var': {
        const p = rest.split(/\s+/);
        const op = VAR_OPS[p[1]];
        if (op === undefined) throw new Error(`第 ${ln + 1} 行：不认识的变量运算「${p[1]}」（可用 = + - * / % 或 赋值/加/减/乘/除/模）`);
        push(10220, [0, Number(p[0]), Number(p[0]), op, 0, Number(p[2]), 0]);
        break;
      }
      case 'sw': {
        const p = rest.split(/\s+/);
        push(10210, [0, Number(p[0]), Number(p[0]), p[1] === '开' || p[1] === '1' ? 1 : 0]);
        break;
      }
      case 'comment': push(12410, [], rest); break;
      case 'end': push(12310); break;
      case 'call': push(12330, [0, Number(rest), 0]); break;
      case 'raw': {
        // raw <code> [参数...] —— 直接写一条指令，参数按空白分隔
        const p = rest.split(/\s+/);
        const code = Number(p[0]);
        if (!Number.isFinite(code)) throw new Error(`第 ${ln + 1} 行：raw 需要指令码`);
        const params = p.slice(1).filter((x) => x !== '').map((x) => {
          const n = Number(x);
          return Number.isFinite(n) ? n : x;
        });
        push(code, params);
        break;
      }
      case 'raws': {
        // raws <code> <正文...> —— 带 string 字段的指令
        const m = /^(\d+)\s+(.*)$/.exec(rest);
        if (!m) throw new Error(`第 ${ln + 1} 行：raws 需要「指令码 正文」`);
        push(Number(m[1]), [], m[2]);
        break;
      }
      default:
        throw new Error(`第 ${ln + 1} 行：不认识的脚本关键字「${kw}」`);
    }
  }
  if (stack.length) throw new Error(`脚本块结构未闭合（还差 ${stack.length} 层）`);
  for (const j of jumpFix) {
    if (!labels.has(j.label)) throw new Error(`跳转目标标签不存在: ${j.label}`);
    cmds[j.at].parameters = [labels.get(j.label)];
  }
  return cmds;
}
