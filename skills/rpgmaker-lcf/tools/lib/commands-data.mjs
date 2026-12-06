/** 由 data/commands.json 生成，供运行时按 code 查指令元数据 */
import fs from 'node:fs';

const url = new URL('../../data/commands.json', import.meta.url);
export const COMMANDS = JSON.parse(fs.readFileSync(url, 'utf8')).all;

export const CATEGORY_CN = {
  message: '消息与文本',
  choice: '选项与输入',
  flow: '流程控制',
  switch: '开关与变量',
  actor: '角色与队伍',
  party: '队伍管理',
  item: '道具与金钱',
  system: '系统与画面',
  screen: '画面特效',
  map: '地图与移动',
  move: '移动路线',
  picture: '图片与演出',
  audio: '音乐与音效',
  battle: '战斗',
  shop: '商店与旅馆',
  event: '事件控制',
  other: '其他',
};

export const ENGINE_CN = { both: '通用', '2k': '仅 2k', '2k3': '仅 2k3' };

export function categoryOf(code) {
  const c = COMMANDS.find((x) => x.code === Number(code));
  return c ? (c.category || 'other') : null;
}

function paramLine(p) {
  const bits = [];
  bits.push(`\`p[${p.i}]\` ${p.cn || p.name}`);
  if (p.type === 'enum' && p.values) {
    const vals = Object.entries(p.values).map(([k, v]) => `${k}=${v}`).join(' / ');
    bits.push(`枚举: ${vals}`);
  } else if (p.type === 'bool') {
    bits.push('0=否, 非0=是');
  } else if (p.type === 'bitfield') {
    bits.push('位域');
  } else if (p.type === 'int[]') {
    bits.push('变长数组');
  }
  if (Array.isArray(p.range)) bits.push(`取值 ${p.range[0]}~${p.range[1]}`);
  if (p.since) bits.push(`自 ${p.since} 起`);
  if (p.note) bits.push(p.note);
  return '  - ' + bits.join('；');
}

/** 渲染单条指令的完整说明（markdown），供文档生成与 `cmd` 命令共用。 */
export function renderCommand(c) {
  const out = [];
  out.push(`### ${c.code} ${c.cn || c.name} \`${c.name}\``);
  const meta = [`引擎: ${ENGINE_CN[c.engine] ?? c.engine}`];
  if (c.version) meta.push(`版本: ${c.version}`);
  if (c.category) meta.push(`分类: ${CATEGORY_CN[c.category] ?? c.category}`);
  meta.push(`原版: ${c.vanilla ? '是' : '否'}`);
  if (c.arity2k != null || c.arity2k3 != null) {
    const a = [];
    if (c.arity2k != null) a.push(`2k=${c.arity2k}`);
    if (c.arity2k3 != null) a.push(`2k3=${c.arity2k3}`);
    meta.push(`实参个数: ${a.join(' / ')}`);
  }
  out.push(`- ${meta.join(' | ')}`);
  if (c.block) {
    const b = [];
    if (c.block.kind) b.push(c.block.kind);
    if (c.block.else) b.push(`否则=${c.block.else}`);
    if (c.block.end) b.push(`结束=${c.block.end}`);
    out.push(`- 块结构: ${b.join(', ')}`);
  }
  if (c.params?.length) {
    out.push('- 参数:');
    for (const p of c.params) out.push(paramLine(p));
  } else {
    out.push('- 参数: 无');
  }
  if (c.note) out.push(`- 备注: ${c.note}`);
  if (c.source) out.push(`- 源码: ${c.source}`);
  return out.join('\n');
}
