#!/usr/bin/env node
/**
 * lcf.mjs —— RM2k/2k3 工程读写命令行（Skill 的主工具）
 *
 * 用法总览：
 *   node tools/lcf.mjs info   <游戏目录>
 *   node tools/lcf.mjs db     <游戏目录> <表名> [id]
 *   node tools/lcf.mjs get    <游戏目录> <路径>
 *   node tools/lcf.mjs set    <游戏目录> <路径> <JSON值>
 *   node tools/lcf.mjs apply  <游戏目录> <补丁.json>
 *   node tools/lcf.mjs events <游戏目录> [--map N] [--ce N] [--troop N] [--all]
 *   node tools/lcf.mjs codes  <游戏目录> [--map N] [--top N]
 *   node tools/lcf.mjs map    <游戏目录> <地图ID>
 *   node tools/lcf.mjs text   <游戏目录> [--json] [--map N [--event M]] [--ce N] [--prefix P] [--offset N] [--limit N]
 *   node tools/lcf.mjs check  <游戏目录>
 *
 * 路径语法：
 *   ldb.actors[1].name          数据库（[N] 是记录 id）
 *   lmt.maps[2].name            地图树（[N] 是地图 id）
 *   lmu:5.events[3].pages[1]    第 5 号地图、事件 3、第 1 页
 *   lsd:1.system.switches       第 1 号存档
 *   展开数组用 [#N]（0 基）：pages[#0] 是第一页，eventCommands[#2] 是第 3 条指令
 */
import fs from 'node:fs';
import path from 'node:path';
import { openProject } from './lib/project.mjs';
import { codecFor, bytesOf } from './lib/codecs.mjs';
import { disassemble, assemble, compileScript } from './lib/events.mjs';
import { foldKana } from './lib/segments.mjs';
import { analyze, CATEGORIES } from './lib/assets.mjs';
import { guessRtpDirs } from './lib/rtp.mjs';
import { COMMANDS, CATEGORY_CN, renderCommand, categoryOf } from './lib/commands-data.mjs';

const argv = process.argv.slice(2);

// --ascii：把输出里的非 ASCII 字符转成 \uXXXX。
// Windows 的 PowerShell / cmd 会按当前控制台代码页解释子进程输出，UTF-8 中文会变成乱码；
// 输出被管道/程序捕获时（非 TTY）自动启用，加 --ascii 可强制，--unicode 可关闭。
const ASCII_MODE = argv.includes('--ascii') || (!process.stdout.isTTY && !argv.includes('--unicode'));
for (const f of ['--ascii', '--unicode']) {
  const i = argv.indexOf(f);
  if (i >= 0) argv.splice(i, 1);
}
if (ASCII_MODE) {
  const esc = (s) => s.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const orig = console.log.bind(console);
  console.log = (...args) => orig(...args.map((a) => (typeof a === 'string' ? esc(a) : esc(String(a)))));
}
// 帮助文本永远原样输出（它是给人看的）
const rawLog = (s) => process.stdout.write(s + '\n');

const rawCmd = argv[0];
const HELP = argv.includes('--help') || argv.includes('-h') || rawCmd === 'help';
const cmd = HELP ? undefined : rawCmd;

function fail(msg) {
  console.error('错误: ' + msg);
  process.exit(1);
}

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      flags[k] = v;
    } else rest.push(a);
  }
  return { flags, rest };
}

/** 把 "a.b[2].c" 解析成 ["a","b",2,"c"]；"[#2]" 表示按位置取（0 起）。 */
export function parsePath(p) {
  const parts = [];
  const re = /([^.[\]]+)|\[#(\d+)\]|\[(\d+)\]/g;
  let m;
  while ((m = re.exec(p))) {
    if (m[1] !== undefined) parts.push(m[1]);
    else if (m[2] !== undefined) parts.push({ __pos: Number(m[2]) });
    else parts.push(Number(m[3]));
  }
  return parts;
}

/** 打开工程并载入路径指向的文件，返回 {proj, root, rest, save()} */
function openTarget(gameDir, pathStr) {
  const proj = openProject(gameDir);
  const parts = parsePath(pathStr);
  const head = parts[0];
  let root;
  let rest = parts.slice(1);
  if (head === 'ldb') {
    root = proj.loadDatabase();
  } else if (head === 'lmt') {
    root = proj.loadTreeMap();
    if (!root) fail('工程没有 RPG_RT.lmt');
  } else if (head.startsWith('lmu:')) {
    const id = Number(head.slice(4));
    root = proj.loadMap(id);
  } else if (head.startsWith('lsd:')) {
    const n = Number(head.slice(4));
    root = proj.loadSave(n);
    // 存档里的 switches/variables 是纯数组，没有 id 字段；按「编号」1 基理解更符合玩家认知
    if (rest[0] === 'system' && (rest[1] === 'switches' || rest[1] === 'variables') && typeof rest[2] === 'number') {
      rest = [...rest];
      rest[2] = rest[2] - 1;
    }
  } else {
    fail(`路径必须以 ldb / lmt / lmu:<id> / lsd:<n> 开头，收到: ${head}`);
  }
  const save = () => {
    if (head === 'ldb') proj.saveDatabase();
    else if (head === 'lmt') proj.saveTreeMap();
    else if (head.startsWith('lmu:')) proj.saveMap(Number(head.slice(4)));
    else {
      const n = Number(head.slice(4));
      proj.saveSave(n, root);
    }
  };
  return { proj, root, rest, save, head };
}

/**
 * 按路径取值。
 * 数组的 [N] 有两种含义：元素带 id 字段时按 id 查找（LCF 的 id 稀疏，不能用下标推），
 * 否则按数组下标（例如 eventCommands[0]）。[#N] 永远按位置（0 起）。
 */
function resolveKey(arr, k) {
  if (k && typeof k === 'object' && '__pos' in k) return k.__pos;
  if (typeof k !== 'number') return k;
  if (Array.isArray(arr) && arr.some((x) => x && typeof x === 'object' && 'id' in x)) {
    const i = arr.findIndex((x) => x && x.id === k);
    return i < 0 ? -1 : i;
  }
  return k;
}

function missingKeyError(arr, k) {
  if (Array.isArray(arr) && arr.some((x) => x && typeof x === 'object' && 'id' in x)) {
    const ids = arr.map((x) => x && x.id).filter((v) => v !== undefined);
    const lo = Math.min(...ids), hi = Math.max(...ids);
    return `没有 id=${k} 的元素。这个数组按 id 查找（id 大致 ${lo}..${hi}）；要按位置取请用 [#${k}]（0 起）。`;
  }
  return `数组下标越界: [${k}]（长度 ${arr.length}）`;
}

function getIn(obj, parts) {
  let cur = obj;
  for (const k of parts) {
    if (cur == null) return undefined;
    const key = resolveKey(cur, k);
    if (!Array.isArray(cur) && typeof key === 'number') {
      throw new Error(`这里是对象，不是数组，不能使用下标 [${k}]。可用字段：${Object.keys(cur).join(', ')}`);
    }
    if (key === -1) {
      if (Array.isArray(cur)) throw new Error(missingKeyError(cur, k && typeof k === 'object' ? k.__pos : k));
      return undefined;
    }
    if (Array.isArray(cur) && cur[key] === undefined) {
      throw new Error(missingKeyError(cur, k && typeof k === 'object' ? k.__pos : k));
    }
    if (!Array.isArray(cur) && !(key in cur)) {
      throw new Error(`没有字段「${key}」。可用字段：${Object.keys(cur).join(', ')}`);
    }
    cur = cur[key];
  }
  return cur;
}

function setIn(obj, parts, value) {
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    let k = resolveKey(cur, parts[i]);
    if (!Array.isArray(cur) && typeof k === 'number') {
      throw new Error(`这里是对象，不是数组，不能使用下标 [${parts[i]}]。可用字段：${Object.keys(cur).join(', ')}`);
    }
    if (k === -1) throw new Error(Array.isArray(cur) ? missingKeyError(cur, parts[i]) : `路径不存在: ${parts[i]}`);
    if (!Array.isArray(cur) && !(k in cur)) {
      throw new Error(`没有字段「${k}」。可用字段：${Object.keys(cur).join(', ')}`);
    }
    if (cur[k] == null) cur[k] = typeof parts[i + 1] === 'number' ? [] : {};
    cur = cur[k];
  }
  const lastRaw = parts[parts.length - 1];
  let last = resolveKey(cur, lastRaw);
  if (!Array.isArray(cur) && typeof last === 'number') {
    throw new Error(`这里是对象，不是数组，不能使用下标 [${lastRaw}]。可用字段：${Object.keys(cur).join(', ')}`);
  }
  if (last === -1) throw new Error(Array.isArray(cur) ? missingKeyError(cur, lastRaw) : `路径不存在: ${lastRaw}`);
  if (!Array.isArray(cur) && !(last in cur)) {
    throw new Error(`没有字段「${last}」。可用字段：${Object.keys(cur).join(', ')}`);
  }
  cur[last] = value;
}

// ───────────────────────────── info ─────────────────────────────
function cmdInfo(gameDir) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const mapIds = proj.listSaves !== undefined ? [] : [];
  const maps = [...proj.loadAllMaps().keys()].sort((a, b) => a - b);
  let eventCount = 0;
  let cmdCount = 0;
  for (const [, m] of proj.maps) {
    for (const ev of m.events ?? []) {
      eventCount++;
      for (const pg of ev.pages ?? []) cmdCount += pg.eventCommands?.length ?? 0;
    }
  }
  const rt = proj.verifySemantics();
  const bad = rt.filter((r) => !r.ok);
  // 补丁判定：ini 声明 + 事件里实际用到的扩展指令
  let maniacCmds = 0;
  const extSeen = new Set();
  const scan = (cmds) => {
    for (const c of cmds ?? []) {
      if (c.code >= 3000 && c.code < 3100) { maniacCmds++; extSeen.add(c.code); }
      else if (c.code >= 5001 && c.code <= 5005) { maniacCmds++; extSeen.add(c.code); }
    }
  };
  for (const ce of db.commonevents ?? []) scan(ce.eventCommands);
  for (const [, m] of proj.maps) {
    for (const ev of m.events ?? []) for (const pg of ev.pages ?? []) scan(pg.eventCommands);
  }
  const iniPatch = (() => {
    try {
      const ini = fs.readFileSync(path.join(gameDir, 'RPG_RT.ini'), 'latin1');
      const m = /^\s*Patch\s*=\s*(\S+)/im.exec(ini);
      return m ? m[1] : '';
    } catch { return ''; }
  })();
  const patch = [
    iniPatch ? `RPG_RT.ini Patch=${iniPatch}` : '',
    maniacCmds ? `扩展指令 ${maniacCmds} 条（${[...extSeen].sort((a, b) => a - b).join(',')}）` : '',
  ].filter(Boolean).join('；') || '未发现（原版指令）';
  const out = {
    目录: path.resolve(gameDir),
    引擎: proj.engine,
    补丁: patch,
    码页: proj.encoding,
    码页来源: proj.encodingSource,
    标题: db.system?.titleName ?? '',
    标题画面: db.system?.showTitle !== false,
    角色数: db.actors?.length ?? 0,
    队伍: (db.system?.party ?? []).map((id) => `${id}:${db.actors?.find((a) => a.id === id)?.name ?? '?'}`).join(' / '),
    起始位置: proj.lmt?.start ? `地图 ${proj.lmt.start.partyMapId} (${proj.lmt.start.partyX},${proj.lmt.start.partyY})` : '',
    职业数: db.classes?.length ?? 0,
    技能数: db.skills?.length ?? 0,
    道具数: db.items?.length ?? 0,
    敌人数: db.enemies?.length ?? 0,
    敌群数: db.troops?.length ?? 0,
    状态数: db.states?.length ?? 0,
    属性数: db.attributes?.length ?? 0,
    动画数: db.animations?.length ?? 0,
    图块组数: db.chipsets?.length ?? 0,
    地形数: db.terrains?.length ?? 0,
    公共事件数: db.commonevents?.length ?? 0,
    开关数: db.switches?.length ?? 0,
    变量数: db.variables?.length ?? 0,
    地图数: maps.length,
    地图ID: maps.length > 40 ? maps.slice(0, 40).join(',') + ',…' : maps.join(','),
    事件总数: eventCount,
    事件指令总数: cmdCount,
    存档: proj.listSaves(),
    往返自检: bad.length === 0 ? `语义自检通过（${rt.length} 个文件）` : `有 ${bad.length} 个文件读回不一致`,
  };
  if (bad.length) out.自检失败 = bad.map((r) => `${r.file}: ${r.error ?? '内容不一致'}`);
  console.log(JSON.stringify(out, null, 2));
}

// ───────────────────────────── db ─────────────────────────────
const DB_TABLES = {
  actors: 'actors', items: 'items', skills: 'skills', enemies: 'enemies', troops: 'troops',
  states: 'states', attributes: 'attributes', animations: 'animations', chipsets: 'chipsets',
  terrains: 'terrains', commonevents: 'commonevents', switches: 'switches', variables: 'variables',
  classes: 'classes', battlecommands: 'battlecommands', battleranimations: 'battleranimations',
  system: 'system', terms: 'terms', maps: '__maps',
  角色: 'actors', 道具: 'items', 技能: 'skills', 敌人: 'enemies', 敌群: 'troops',
  状态: 'states', 属性: 'attributes', 动画: 'animations', 图块组: 'chipsets',
  地形: 'terrains', 公共事件: 'commonevents', 开关: 'switches', 变量: 'variables',
  职业: 'classes', 战斗指令: 'battlecommands', 战斗动画: 'battleranimations',
  系统: 'system', 术语: 'terms', 地图: '__maps',
};

const DB_TABLE_HELP = [
  ['actors', '角色（名字/称号/等级/成长/初始装备）'],
  ['items', '道具（种类/价格/效果）'],
  ['skills', '技能（类型/消耗/范围/威力）'],
  ['enemies', '敌人（HP/MP/四维/掉落/行动）'],
  ['troops', '敌群（成员/出现条件/事件页）'],
  ['states', '状态（优先级/限制/回合变化）'],
  ['attributes', '属性（物理/魔法，倍率）'],
  ['animations', '战斗动画（帧/单元/时机）'],
  ['chipsets', '图块组（地形/通行）'],
  ['terrains', '地形（遇敌率/背景/伤害）'],
  ['commonevents', '公共事件（触发方式/指令）'],
  ['switches', '开关（只有 id 与名字，值在存档）'],
  ['variables', '变量（只有 id 与名字，值在存档）'],
  ['classes', '职业（2k3）'],
  ['battlecommands', '战斗指令表（2k3）'],
  ['battleranimations', '战斗动画（2k3）'],
  ['system', '系统设置（标题/音乐/转场/队伍/勾选项）'],
  ['terms', '用语（战斗消息/菜单文字）'],
  ['maps', '地图树（id/名字/父图/类型）'],
];

function cmdDb(gameDir, table, idStr, flags) {
  if (!table) {
    console.log('db <游戏目录> <表名> [id]');
    console.log('');
    for (const [t, desc] of DB_TABLE_HELP) console.log(`  ${t.padEnd(16)} ${desc}`);
    console.log('');
    console.log('加 --full 输出完整 JSON；加 id 只看一条。');
    return;
  }
  const key = DB_TABLES[table];
  if (!key) fail(`未知表: ${table}\n可用: ${DB_TABLE_HELP.map(([t]) => t).join(', ')}`);
  const proj = openProject(gameDir);
  if (key === '__maps') {
    proj.loadTreeMap();
    const rows = (proj.lmt?.maps ?? []).map((m) => ({
      id: m.id, name: m.name, parent: m.parentMap, type: m.type,
      size: proj.maps?.has(m.id) ? [proj.maps.get(m.id).width, proj.maps.get(m.id).height] : undefined,
    }));
    console.log(JSON.stringify(rows, null, 1));
    return;
  }
  const db = proj.loadDatabase();
  const v = db[key];
  if (v === undefined) fail(`该工程没有 ${table} 数据`);
  if (idStr !== undefined) {
    const id = Number(idStr);
    const rec = Array.isArray(v) ? v.find((r) => r.id === id) : v;
    if (!rec) fail(`找不到 id=${id}`);
    console.log(JSON.stringify(rec, null, 2));
    return;
  }
  if (!Array.isArray(v)) {
    if (key === 'battlecommands' && !flags.full) {
      const types = ['攻击', '技能', '子技能', '防御', '道具', '逃跑', '特殊'];
      const kinds = ['A 型', 'B 型', 'C 型（ATB 槽）'];
      console.log(JSON.stringify({
        battleType: `${v.battleType}（${kinds[v.battleType] ?? '?'}）`,
        commands: (v.commands ?? []).map((c) => ({ id: c.id, name: c.name, type: `${c.type}（${types[c.type] ?? '?'}）` })),
        deathHandler: v.deathHandler,
        deathEvent: v.deathEvent,
        row: v.row,
      }, null, 1));
      return;
    }
    console.log(JSON.stringify(v, null, 2));
    return;
  }
  if (flags.full) {
    console.log(JSON.stringify(v, null, 2));
    return;
  }
  console.log(JSON.stringify(v.map((r) => summarizeRecord(key, r, db)), null, 1));
}

// 表格摘要：一屏之内回答「有哪些、各是什么」。需要全部字段时加 --full。
const ITEM_TYPES = ['普通', '武器', '盾', '铠甲', '头盔', '饰品', '药品', '书籍', '素材', '特殊', '开关'];
const SKILL_TYPES = ['普通', '传送', '逃跑', '开关', '子技能'];
const SKILL_SCOPES = ['单体敌人', '全体敌人', '自身', '单体队友', '全体队友'];
const STATE_RESTRICTIONS = ['无', '不能行动', '攻击敌人', '攻击队友'];
const EVENT_TRIGGERS = { 0: '决定键', 1: '玩家接触', 2: '事件接触', 3: '自动执行', 4: '并行处理' };
const COMMON_TRIGGERS = { 3: '自动执行', 4: '并行处理', 5: '被调用' };

function itemEffect(r) {
  const eff = [];
  if (r.recoverHpRate) eff.push(`回复HP ${r.recoverHpRate}%`);
  if (r.recoverHp) eff.push(`回复HP ${r.recoverHp}`);
  if (r.recoverSpRate) eff.push(`回复MP ${r.recoverSpRate}%`);
  if (r.recoverSp) eff.push(`回复MP ${r.recoverSp}`);
  if (r.stateSet?.length) eff.push(`附加状态 ${r.stateSet.join('/')}`);
  if (r.attributeSet?.length) eff.push(`附加属性 ${r.attributeSet.join('/')}`);
  if (r.useSkill && r.skillId) eff.push(`发动技能 ${r.skillId}`);
  if (r.type === 10 && r.switchId) eff.push(`开关 ${r.switchId}`);
  if (r.type >= 1 && r.type <= 5) eff.push(`攻${r.atkPoints1} 防${r.defPoints1} 精${r.spiPoints1} 敏${r.agiPoints1}`);
  return eff.join('，') || (r.type === 0 || r.type === 9 ? '剧情道具，无直接效果' : '');
}

function summarizeRecord(table, r, db) {
  const o = { id: r.id };
  switch (table) {
    case 'items':
      Object.assign(o, { name: r.name, type: ITEM_TYPES[r.type] ?? r.type, price: r.price, effect: itemEffect(r) });
      if (r.description) o.description = r.description;
      break;
    case 'skills':
      Object.assign(o, { name: r.name, type: SKILL_TYPES[r.type] ?? r.type, scope: SKILL_SCOPES[r.scope] ?? r.scope, spCost: r.spCost, power: r.power });
      if (r.description) o.description = r.description;
      break;
    case 'actors':
      Object.assign(o, {
        name: r.name, title: r.title, lv: r.initialLevel, maxLv: r.finalLevel,
        inParty: (db?.system?.party ?? []).includes(r.id),
        graphic: r.characterName || '（图块）',
      });
      if (r.faceName) o.face = r.faceName;
      break;
    case 'classes':
      Object.assign(o, {
        name: r.name,
        twoWeapon: r.twoWeapon,
        lockEquipment: r.lockEquipment,
        expBase: r.expBase,
        expInflation: r.expInflation,
        skills: r.skills?.length ?? 0,
      });
      break;
    case 'enemies': {
      const BASIC = ['攻击', '二连击', '防御', '观察', '蓄力', '自爆', '逃跑', '什么都不做'];
      Object.assign(o, {
        name: r.name, maxHp: r.maxHp, maxSp: r.maxSp, exp: r.exp, gold: r.gold,
        actions: (r.actions ?? []).map((a) => {
          if (a.kind === 1) return `技能${a.skillId}`;
          if (a.kind === 2) return `变身敌${a.enemyId}`;
          return `基本:${BASIC[a.basic] ?? a.basic}`;
        }),
      });
      break;
    }
    case 'troops': {
      const nameOfEnemy = new Map((db?.enemies ?? []).map((e) => [e.id, e.name]));
      Object.assign(o, {
        name: r.name,
        members: (r.members ?? []).map((m) => `${m.enemyId}${nameOfEnemy.get(m.enemyId) ? ' ' + nameOfEnemy.get(m.enemyId) : ''}${m.invisible ? '(隐藏)' : ''}`),
        pages: r.pages?.length ?? 0,
      });
      break;
    }
    case 'states':
      Object.assign(o, { name: r.name, priority: r.priority, restriction: STATE_RESTRICTIONS[r.restriction] ?? r.restriction });
      break;
    case 'attributes':
      Object.assign(o, { name: r.name, type: r.type === 0 ? '物理' : '魔法' });
      break;
    case 'terrains':
      Object.assign(o, { name: r.name, encounterRate: r.encounterRate, damage: r.damage });
      break;
    case 'chipsets':
      Object.assign(o, { name: r.name, chipsetName: r.chipsetName });
      break;
    case 'animations':
      Object.assign(o, { name: r.name, animationName: r.animationName });
      break;
    case 'battleranimations':
      Object.assign(o, { name: r.name });
      break;
    case 'commonevents':
      Object.assign(o, { name: r.name, trigger: COMMON_TRIGGERS[r.trigger] ?? r.trigger, cmds: r.eventCommands?.length ?? 0 });
      break;
    case 'switches':
    case 'variables':
    case 'battlecommands':
      Object.assign(o, { name: r.name });
      break;
    default:
      if (r.name !== undefined) o.name = r.name;
      break;
  }
  return o;
}

// ───────────────────────────── get / set / apply ─────────────────────────────
function cmdGet(gameDir, pathStr) {
  const { root, rest } = openTarget(gameDir, pathStr);
  const v = rest.length ? getIn(root, rest) : root;
  console.log(JSON.stringify(v, null, 2));
}

function cmdSet(gameDir, pathStr, jsonStr, flags) {
  const { proj, root, rest, save, head } = openTarget(gameDir, pathStr);
  let value;
  try {
    value = JSON.parse(jsonStr);
  } catch {
    value = jsonStr; // 允许裸字符串
  }
  if (!rest.length) fail('不能替换整个文件根');

  // 写前自检：必须在改动之前做，否则比的是改后的内容
  if (!flags.force) {
    const rt = proj.verifyRoundtrip();
    const bad = rt.filter((r) => !r.equal);
    if (bad.length) {
      console.error('警告: 以下文件本来就不能字节往返（可能是 2k3 脏 chunk 规范化）：');
      for (const b of bad) console.error(`  ${b.file}: ${b.before}→${b.after}`);
      console.error('继续写入。若不想写，加 --dry 预览。');
    }
  }

  setIn(root, rest, value);

  if (flags.dry) {
    console.log(JSON.stringify({ dryRun: true, target: head, path: rest.join('.'), value }, null, 2));
    return;
  }
  save();
  console.log(JSON.stringify({ ok: true, target: head, path: rest.join('.'), value }, null, 2));
}

/** 改开关/变量的名字（只改显示名，不影响值） */
function cmdName(gameDir, kindStr, idStr, name, flags) {
  const kind = String(kindStr || '').toLowerCase();
  const isSw = ['sw', 'switch', '开关'].includes(kind);
  const isVar = ['var', 'variable', '变量'].includes(kind);
  if (!isSw && !isVar) fail('用法: name <游戏目录> <sw|var> <编号> <新名字>');
  if (!name) fail('缺少新名字');
  const id = Number(idStr);
  if (!Number.isFinite(id)) fail('编号必须是数字');
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const list = isSw ? db.switches : db.variables;
  const rec = list.find((x) => x.id === id);
  if (!rec) fail(`没有 id=${id} 的${isSw ? '开关' : '变量'}`);
  const old = rec.name;
  rec.name = String(name);
  if (flags.dry) {
    console.log(JSON.stringify({ dryRun: true, [isSw ? 'switch' : 'variable']: id, old, name: rec.name }, null, 2));
    return;
  }
  proj.saveDatabase();
  console.log(JSON.stringify({ ok: true, [isSw ? 'switch' : 'variable']: id, old, name: rec.name }, null, 2));
}

function cmdApply(gameDir, patchFile, flags) {
  const patch = JSON.parse(fs.readFileSync(patchFile, 'utf8'));
  const items = Array.isArray(patch) ? patch : patch.changes ?? [patch];
  const norm = items.map((it) => ({
    path: it.path ?? it.loc,
    value: it.value !== undefined ? it.value : it.translation !== undefined ? it.translation : it.text,
  }));
  for (const it of norm) if (!it.path) fail('补丁项缺少 path（或 loc）');

  // 先按文件分组做一次未改动往返自检
  if (!flags.force) {
    const proj = openProject(gameDir);
    proj.loadDatabase();
    proj.loadTreeMap();
    proj.loadAllMaps();
    const bad = proj.verifyRoundtrip().filter((r) => !r.equal);
    if (bad.length) {
      console.error('警告: 以下文件本来就不能字节往返：');
      for (const b of bad) console.error(`  ${b.file}: ${b.before}→${b.after}`);
    }
  }

  // 按目标文件分组：每个文件只读一次、写一次
  const groups = new Map();
  for (const it of norm) {
    const head = parsePath(it.path)[0];
    if (!groups.has(head)) groups.set(head, []);
    groups.get(head).push(it);
  }

  const results = [];
  for (const [head, list] of groups) {
    const proj = openProject(gameDir);
    let root;
    if (head === 'ldb') root = proj.loadDatabase();
    else if (head === 'lmt') root = proj.loadTreeMap();
    else if (head.startsWith('lmu:')) root = proj.loadMap(Number(head.slice(4)));
    else if (head.startsWith('lsd:')) root = proj.loadSave(Number(head.slice(4)));
    else fail(`路径必须以 ldb / lmt / lmu:<id> / lsd:<n> 开头，收到: ${head}`);

    for (const it of list) {
      let rest = parsePath(it.path).slice(1);
      if (head.startsWith('lsd:') && rest[0] === 'system'
        && (rest[1] === 'switches' || rest[1] === 'variables') && typeof rest[2] === 'number') {
        rest = [...rest];
        rest[2] = rest[2] - 1;
      }
      if (!rest.length) fail('补丁路径不能是文件根');
      setIn(root, rest, it.value);
      results.push({ path: it.path, value: it.value });
    }

    if (!flags.dry) {
      if (head === 'ldb') proj.saveDatabase();
      else if (head === 'lmt') proj.saveTreeMap();
      else if (head.startsWith('lmu:')) proj.saveMap(Number(head.slice(4)));
      else proj.saveSave(Number(head.slice(4)), root);
    }
  }

  console.log(JSON.stringify({ ok: true, count: results.length, files: groups.size, dryRun: !!flags.dry, results }, null, 2));
}

// ───────────────────────────── events ─────────────────────────────
function cmdEvents(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const lines = [];
  const showList = (title, cmds) => {
    lines.push(`\n===== ${title} =====`);
    lines.push(disassemble(cmds ?? [], { numbers: true }));
  };
  if (flags.ce !== undefined) {
    const id = Number(flags.ce);
    const ce = db.commonevents.find((c) => c.id === id);
    if (!ce) fail(`找不到公共事件 ${id}`);
    showList(`公共事件 ${id} ${ce.name}`, ce.eventCommands);
  } else if (flags.troop !== undefined) {
    const id = Number(flags.troop);
    const t = db.troops.find((x) => x.id === id);
    if (!t) fail(`找不到敌群 ${id}`);
    for (const pg of t.pages ?? []) {
      lines.push(`\n--- 敌群 ${id} 页 ${pg.id} ---`);
      lines.push(disassemble(pg.eventCommands ?? [], { numbers: true }));
    }
  } else if (flags.map !== undefined) {
    const id = Number(flags.map);
    const m = proj.loadMap(id);
    for (const ev of m.events ?? []) {
      for (const pg of ev.pages ?? []) {
        showList(`地图 ${id} 事件 ${ev.id}「${ev.name}」(${ev.x},${ev.y}) 页 ${pg.id}`, pg.eventCommands);
      }
    }
  } else {
    // 无过滤：只给索引，避免把整个工程的指令一次灌进来
    const ces = db.commonevents ?? [];
    const withCmds = ces.filter((c) => c.eventCommands?.length);
    lines.push(`公共事件 ${ces.length} 个（有指令的 ${withCmds.length} 个）：`);
    for (const ce of withCmds) {
      lines.push(`  CE${ce.id}「${ce.name}」${ce.eventCommands.length} 条`);
    }
    lines.push('');
    lines.push('地图事件：');
    for (const [id, m] of proj.loadAllMaps()) {
      let evs = 0, pages = 0, cmds = 0;
      for (const ev of m.events ?? []) {
        evs++;
        for (const pg of ev.pages ?? []) {
          pages++;
          cmds += pg.eventCommands?.length ?? 0;
        }
      }
      const name = proj.lmt?.maps?.find((x) => x.id === id)?.name ?? '';
      if (evs) lines.push(`  地图 ${id}「${name}」：${evs} 事件 / ${pages} 页 / ${cmds} 条指令`);
    }
    lines.push('');
    lines.push('要看内容请指定范围：--ce 编号、--map 地图号、--troop 敌群号；确实要全部导出时加 --all。');
    if (flags.all) {
      for (const ce of withCmds) {
        showList(`公共事件 ${ce.id} ${ce.name}`, ce.eventCommands);
      }
      for (const [id, m] of proj.loadAllMaps()) {
        for (const ev of m.events ?? []) {
          for (const pg of ev.pages ?? []) {
            if (!pg.eventCommands?.length) continue;
            showList(`地图 ${id} 事件 ${ev.id}「${ev.name}」页 ${pg.id}`, pg.eventCommands);
          }
        }
      }
    }
  }
  console.log(lines.join('\n'));
}

// ───────────────────────────── codes ─────────────────────────────
// 全工程指令直方图：一次看出这个工程用了哪些事件功能（有没有战斗、菜单、并行事件…）
function cmdCodes(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const counts = new Map();
  const bump = (list) => {
    for (const c of list ?? []) counts.set(c.code, (counts.get(c.code) ?? 0) + 1);
  };
  for (const ce of db.commonevents ?? []) bump(ce.eventCommands);
  for (const t of db.troops ?? []) for (const pg of t.pages ?? []) bump(pg.eventCommands);
  const onlyMap = flags.map !== undefined ? Number(flags.map) : null;
  for (const [id, m] of proj.loadAllMaps()) {
    if (onlyMap !== null && id !== onlyMap) continue;
    for (const ev of m.events ?? []) for (const pg of ev.pages ?? []) bump(pg.eventCommands);
  }
  const nameOf = new Map(COMMANDS.map((c) => [c.code, c.cn]));
  const rows = [...counts.entries()]
    .map(([code, n]) => ({ code, name: nameOf.get(code) ?? '未知', n }))
    .sort((a, b) => b.n - a.n);
  const total = rows.reduce((s, r) => s + r.n, 0);
  console.log(`指令 ${total} 条，${rows.length} 种${onlyMap !== null ? `（仅地图 ${onlyMap}）` : ''}`);
  const top = flags.top ? Number(flags.top) : rows.length;
  for (const r of rows.slice(0, top)) console.log(`${String(r.n).padStart(7)}  ${r.code}  ${r.name}`);
}

/** 事件页出现条件的可读描述。 */
function conditionText(c, db) {
  if (!c || !c.flags) return '无';
  const parts = [];
  const swName = (id) => db.switches?.find((s) => s.id === id)?.name;
  if (c.flags.switchA) parts.push(`开关A ${c.switchAId}${swName(c.switchAId) ? `「${swName(c.switchAId)}」` : ''} 开`);
  if (c.flags.switchB) parts.push(`开关B ${c.switchBId} 开`);
  if (c.flags.variable) {
    const vn = db.variables?.find((v) => v.id === c.variableId)?.name;
    parts.push(`变量 ${c.variableId}${vn ? `「${vn}」` : ''} ${['==', '>=', '<=', '>', '<', '!='][c.compareOperator] ?? '=='} ${c.variableValue}`);
  }
  if (c.flags.item) parts.push(`持有道具 ${c.itemId}`);
  if (c.flags.actor) parts.push(`角色 ${c.actorId} 在队伍`);
  if (c.flags.timer) parts.push(`计时器1 剩余 ${c.timerSec} 秒内`);
  if (c.flags.timer2) parts.push(`计时器2 剩余 ${c.timer2Sec} 秒内`);
  return parts.length ? parts.join('，') : '无';
}

/** 遍历工程里所有指令列表（公共事件 / 敌群页 / 地图事件页），回调带位置信息。 */
function eachEventList(proj, db, cb) {
  for (const ce of db.commonevents ?? []) {
    cb({ kind: 'ce', id: ce.id, name: ce.name, cmds: ce.eventCommands ?? [], label: `公共事件 ${ce.id}「${ce.name}」` });
  }
  for (const t of db.troops ?? []) {
    for (const pg of t.pages ?? []) {
      cb({ kind: 'troop', id: t.id, page: pg.id, name: t.name, cmds: pg.eventCommands ?? [], label: `敌群 ${t.id}「${t.name}」页 ${pg.id}` });
    }
  }
  for (const [id, m] of proj.loadAllMaps()) {
    const info = proj.lmt?.maps?.find((x) => x.id === id);
    for (const ev of m.events ?? []) {
      for (const pg of ev.pages ?? []) {
        cb({
          kind: 'map', map: id, id: ev.id, page: pg.id, name: ev.name,
          cmds: pg.eventCommands ?? [],
          condition: pg.condition,
          label: `地图 ${id}「${info?.name ?? ''}」事件 ${ev.id}「${ev.name}」(${ev.x},${ev.y}) 页 ${pg.id}`,
        });
      }
    }
  }
}

/** 按地图/事件顺序把台词串成剧本，快速看剧情。 */
function cmdPlot(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const onlyMap = flags.map !== undefined ? Number(flags.map) : null;
  const onlyCe = flags.ce !== undefined ? Number(flags.ce) : null;
  const rows = [];
  const linesOf = (cmds) => (cmds ?? [])
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.code === 10110 || c.code === 20110)
    .map(({ c, i }) => ({ i: i + 1, text: (c.string ?? '').trim() }))
    .filter((o) => o.text);
  eachEventList(proj, db, (L) => {
    if (onlyCe !== null) {
      if (L.kind !== 'ce' || L.id !== onlyCe) return;
    } else if (onlyMap !== null) {
      if (L.kind !== 'map' || L.map !== onlyMap) return;
    }
    if (onlyMap === null && onlyCe === null && L.kind === 'troop') return;
    const lines = linesOf(L.cmds);
    if (lines.length) {
      const cond = L.condition ? conditionText(L.condition, db) : null;
      rows.push({ label: L.label + (cond && cond !== '无' ? `（条件：${cond}）` : ''), lines });
    }
  });
  const total = rows.reduce((s, r) => s + r.lines.length, 0);
  for (const r of rows) {
    console.log(`── ${r.label}`);
    for (const l of r.lines) {
      const indent = ' '.repeat(5);
      console.log(`  [${l.i}] ${l.text.replace(/\r?\n/g, '\n' + indent)}`);
    }
  }
  console.log(`共 ${rows.length} 处，台词 ${total} 条`);
}

const inRefRange = (start, end, id) => (end === undefined || end === null || start === end ? start === id : Math.min(start, end) <= id && id <= Math.max(start, end));

/** 找出所有引用某个开关/变量/道具/角色的指令。 */
function cmdRefs(gameDir, kindStr, idStr, flags) {
  const KINDS = { switch: 'switch', sw: 'switch', 开关: 'switch', var: 'var', variable: 'var', 变量: 'var', item: 'item', 道具: 'item', actor: 'actor', 角色: 'actor' };
  const kind = KINDS[kindStr];
  if (!kind) fail('类型应为 switch/sw/开关、var/变量、item/道具、actor/角色');
  const id = Number(idStr);
  if (!Number.isFinite(id)) fail('编号应为数字');
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const nameOf = new Map(COMMANDS.map((c) => [c.code, c.cn]));
  const rules = {
    switch: (p, c) => {
      if (c.code === 10210 && (p[0] === 0 || p[0] === 1) && inRefRange(p[1], p[2], id)) return `开关${p[3] === 2 ? '翻转' : p[3] ? '开' : '关'}`;
      if (c.code === 12010 && p[0] === 0 && p[1] === id) return `条件：开关${p[2] === 0 ? '开' : '关'}`;
      return null;
    },
    var: (p, c) => {
      if (c.code === 10220) {
        if ((p[0] === 0 || p[0] === 1) && inRefRange(p[1], p[2], id)) return '变量操作（目标）';
        if (p[4] === 1 && p[5] === id) return '变量操作（读取）';
      }
      if (c.code === 12010 && p[0] === 1 && p[1] === id) return '条件：变量';
      if (c.code === 10150 && p[1] === id) return '数字输入写入';
      if ((c.code === 10910 || c.code === 10920) && p[3] === id) return '写入结果';
      if (c.code === 10820 && (p[0] === id || p[1] === id || p[2] === id)) return '记录位置';
      return null;
    },
    item: (p, c) => {
      if (c.code === 10320 && p[2] === id) return `增减道具（${p[0] === 0 ? '增加' : '减少'}）`;
      if (c.code === 12010 && p[0] === 4 && p[1] === id) return '条件：持有道具';
      if (c.code === 10720 && p.slice(4).includes(id)) return '商店出售';
      if (c.code === 10450 && p[2] === 0 && p[4] === id) return '装备道具';
      return null;
    },
    actor: (p, c) => {
      if ([10410, 10420, 10430, 10440, 10450, 10460, 10470, 10480, 10490, 1008, 1009].includes(c.code) && p[0] === 1 && p[1] === id) return '指定角色';
      if (c.code === 10330 && p[2] === id) return `队伍${p[0] === 0 ? '加入' : '离开'}`;
      if (c.code === 12010 && p[0] === 5 && p[1] === id) return '条件：角色';
      if ((c.code === 10610 || c.code === 10620) && p[0] === id) return '改名字/称号';
      return null;
    },
  };
  const hits = [];
  eachEventList(proj, db, (L) => {
    const cond = L.condition;
    if (cond && cond.flags) {
      const cmpHint = (op, v) => `${['==', '>=', '<=', '>', '<', '!='][op] ?? '=='} ${v}`;
      if (kind === 'switch') {
        if (cond.flags.switchA && cond.switchAId === id) hits.push({ label: L.label, idx: '条件', code: '-', name: '出现条件', note: '开关A 开', params: [id] });
        if (cond.flags.switchB && cond.switchBId === id) hits.push({ label: L.label, idx: '条件', code: '-', name: '出现条件', note: '开关B 开', params: [id] });
      } else if (kind === 'var') {
        if (cond.flags.variable && cond.variableId === id) hits.push({ label: L.label, idx: '条件', code: '-', name: '出现条件', note: `变量 ${cmpHint(cond.compareOperator, cond.variableValue)}`, params: [id] });
      } else if (kind === 'item') {
        if (cond.flags.item && cond.itemId === id) hits.push({ label: L.label, idx: '条件', code: '-', name: '出现条件', note: '持有道具', params: [id] });
      } else if (kind === 'actor') {
        if (cond.flags.actor && cond.actorId === id) hits.push({ label: L.label, idx: '条件', code: '-', name: '出现条件', note: '角色在队伍中', params: [id] });
      }
    }
    L.cmds.forEach((c, idx) => {
      const note = rules[kind](c.parameters ?? [], c);
      if (note) hits.push({ label: L.label, idx, code: c.code, name: nameOf.get(c.code) ?? '', note, params: c.parameters ?? [] });
    });
  });
  for (const h of hits) {
    console.log(`${h.label}  #${h.idx}  ${h.code} ${h.name}  ${h.note}  [${h.params.join(',')}]`);
  }
  console.log(`共 ${hits.length} 处引用`);
}

/** 地图之间的跳转关系（场所移动 10810），用于看剧情推进路线。 */
function cmdFlow(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const lmt = proj.loadTreeMap();
  const nameOf = new Map((lmt?.maps ?? []).map((m) => [m.id, m.name]));
  const edges = [];
  const varValues = new Map();
  eachEventList(proj, db, (L) => {
    if (L.kind !== 'map') return;
    for (const c of L.cmds) {
      const p = c.parameters ?? [];
      if (c.code === 10220 && p[0] === 0 && p[3] === 0 && p[4] === 0) {
        if (!varValues.has(p[1])) varValues.set(p[1], new Set());
        varValues.get(p[1]).add(p[5]);
      }
      if (c.code !== 10810) continue;
      const mode = p[0];
      if (mode !== 0) {
        edges.push({ from: L.map, to: null, varId: p[1], note: `事件 ${L.id}「${L.name}」` });
        continue;
      }
      edges.push({ from: L.map, to: p[1], x: p[2], y: p[3], note: `事件 ${L.id}「${L.name}」` });
    }
  });
  const start = lmt?.start;
  if (start) {
    console.log(`起点：地图 ${start.partyMapId}「${nameOf.get(start.partyMapId) ?? ''}」(${start.partyX},${start.partyY})`);
  }
  const byFrom = new Map();
  for (const e of edges) {
    if (!byFrom.has(e.from)) byFrom.set(e.from, []);
    byFrom.get(e.from).push(e);
  }
  const ids = [...byFrom.keys()].sort((a, b) => a - b);
  for (const id of ids) {
    console.log(`地图 ${id}「${nameOf.get(id) ?? ''}」：`);
    for (const e of byFrom.get(id)) {
      if (e.to === null) {
        const cands = [...(varValues.get(e.varId) ?? [])].filter((v) => nameOf.has(v)).sort((a, b) => a - b);
        const desc = cands.length ? cands.map((v) => `地图 ${v}「${nameOf.get(v)}」`).join('、') : `（未找到常量赋值，用 refs var ${e.varId} 查）`;
        console.log(`  → 变量 ${e.varId}：${desc}  ${e.note}`);
      } else console.log(`  → 地图 ${e.to}「${nameOf.get(e.to) ?? ''}」(${e.x},${e.y})  ${e.note}`);
    }
  }
  console.log(`共 ${edges.length} 条跳转，涉及 ${ids.length} 张地图`);
}

// ───────────────────────────── map ─────────────────────────────
function cmdMap(gameDir, idStr) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const id = Number(idStr);
  const m = proj.loadMap(id);
  const info = proj.lmt?.maps?.find((x) => x.id === id);
  const chipset = db.chipsets.find((c) => c.id === m.chipsetId);
  const out = {
    地图ID: id,
    名称: info?.name ?? '',
    尺寸: `${m.width} × ${m.height}`,
    图块组: `${m.chipsetId} ${chipset?.name ?? ''}`,
    滚动类型: m.scrollType,
    远景图: m.parallaxFlag ? m.parallaxName : null,
    事件数: m.events?.length ?? 0,
    事件: (m.events ?? []).map((ev) => ({
      id: ev.id,
      名称: ev.name,
      坐标: [ev.x, ev.y],
      页数: ev.pages?.length ?? 0,
      页: (ev.pages ?? []).map((pg) => ({
        id: pg.id,
        触发: `${pg.trigger}（${EVENT_TRIGGERS[pg.trigger] ?? '?'}）`,
        图像: pg.characterName || '(无)',
        图层: `${pg.layer}（${['角色下方', '与角色同层', '角色上方'][pg.layer] ?? '?'}）`,
        移动: `${pg.moveType}（${['不动', '随机', '纵向', '横向', '接近主角', '远离主角', '自定义'][pg.moveType] ?? '?'}）`,
        指令数: pg.eventCommands?.length ?? 0,
        条件: conditionText(pg.condition, db),
      })),
    })),
  };
  console.log(JSON.stringify(out, null, 2));
}

// ───────────────────────────── text ─────────────────────────────
function collectText(db, proj) {
  const items = [];
  const add = (loc, text) => {
    if (typeof text === 'string' && text.length) items.push({ loc, text });
  };
  for (const a of db.actors ?? []) {
    add(`ldb.actors[${a.id}].name`, a.name);
    add(`ldb.actors[${a.id}].title`, a.title);
  }
  for (const s of db.skills ?? []) { add(`ldb.skills[${s.id}].name`, s.name); add(`ldb.skills[${s.id}].description`, s.description); }
  for (const i of db.items ?? []) { add(`ldb.items[${i.id}].name`, i.name); add(`ldb.items[${i.id}].description`, i.description); }
  for (const e of db.enemies ?? []) add(`ldb.enemies[${e.id}].name`, e.name);
  for (const t of db.terrains ?? []) add(`ldb.terrains[${t.id}].name`, t.name);
  for (const s of db.states ?? []) add(`ldb.states[${s.id}].name`, s.name);
  for (const c of db.chipsets ?? []) add(`ldb.chipsets[${c.id}].name`, c.name);
  for (const s of db.switches ?? []) add(`ldb.switches[${s.id}].name`, s.name);
  for (const v of db.variables ?? []) add(`ldb.variables[${v.id}].name`, v.name);
  for (const [k, v] of Object.entries(db.terms ?? {})) if (typeof v === 'string') add(`ldb.terms.${k}`, v);
  add('ldb.system.titleName', db.system?.titleName);
  for (const ce of db.commonevents ?? []) {
    add(`ldb.commonevents[${ce.id}].name`, ce.name);
    for (let i = 0; i < (ce.eventCommands?.length ?? 0); i++) {
      const c = ce.eventCommands[i];
      if (c.string) add(`ldb.commonevents[${ce.id}].eventCommands[${i}].string`, c.string);
    }
  }
  // 敌群事件页里的台词也是可翻译文本（战斗对话常用），不能漏
  for (const tr of db.troops ?? []) {
    for (const pg of tr.pages ?? []) {
      for (let i = 0; i < (pg.eventCommands?.length ?? 0); i++) {
        const c = pg.eventCommands[i];
        if (c.string) add(`ldb.troops[${tr.id}].pages[${pg.id}].eventCommands[${i}].string`, c.string);
      }
    }
  }
  for (const [mid, m] of proj.maps) {
    for (const ev of m.events ?? []) {
      add(`lmu:${mid}.events[${ev.id}].name`, ev.name);
      for (const pg of ev.pages ?? []) {
        for (let i = 0; i < (pg.eventCommands?.length ?? 0); i++) {
          const c = pg.eventCommands[i];
          if (c.string) add(`lmu:${mid}.events[${ev.id}].pages[${pg.id}].eventCommands[${i}].string`, c.string);
        }
      }
    }
  }
  // 地图名（lmt）也是给玩家看的文字，翻译时常要一起改
  for (const m of proj.lmt?.maps ?? []) if (m.name) add(`lmt.maps[${m.id}].name`, m.name);
  return items;
}

function cmdText(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  let items = collectText(db, proj);
  if (flags.ce !== undefined) items = items.filter((x) => x.loc.startsWith(`ldb.commonevents[${flags.ce}]`));
  if (flags.map !== undefined) {
    let p = `lmu:${flags.map}.`;
    if (flags.event !== undefined) p += `events[${flags.event}].`;
    items = items.filter((x) => x.loc.startsWith(p));
  }
  if (flags.prefix) items = items.filter((x) => x.loc.startsWith(String(flags.prefix)));
  if (flags.offset !== undefined) items = items.slice(Number(flags.offset));
  if (flags.limit !== undefined) items = items.slice(0, Number(flags.limit));
  if (flags.json) console.log(JSON.stringify(items, null, 1));
  else for (const it of items) console.log(`${it.loc}\t${JSON.stringify(it.text)}`);
}

// ───────────────────────────── find ─────────────────────────────
/** 收集所有「有名字/有正文」的位置，供 find 检索 */
function collectStrings(db, proj) {
  const out = [];
  const add = (path, text, kind) => {
    if (typeof text === 'string' && text.length) out.push({ path, text, kind });
  };
  const tables = [
    ['actors', db.actors, ['name', 'title', 'characterName', 'faceName']],
    ['skills', db.skills, ['name', 'description', 'usingMessage1', 'usingMessage2', 'failureMessage']],
    ['items', db.items, ['name', 'description', 'useMessage1', 'useMessage2']],
    ['enemies', db.enemies, ['name', 'battlerName']],
    ['troops', db.troops, ['name']],
    ['states', db.states, ['name', 'messageActor', 'messageEnemy', 'messageAlready', 'messageAffected', 'messageRecover', 'messageContinue']],
    ['classes', db.classes, ['name']],
    ['terrains', db.terrains, ['name', 'backgroundName']],
    ['chipsets', db.chipsets, ['name', 'chipsetName']],
    ['animations', db.animations, ['name', 'animationName']],
    ['battleranimations', db.battleranimations, ['name']],
    ['switches', db.switches, ['name']],
    ['variables', db.variables, ['name']],
    ['commonevents', db.commonevents, ['name']],
  ];
  for (const [table, list, fields] of tables) {
    for (const r of list ?? []) {
      for (const f of fields) add(`ldb.${table}[${r.id}].${f}`, r[f], 'db');
    }
  }
  for (const [k, v] of Object.entries(db.terms ?? {})) add(`ldb.terms.${k}`, v, 'db');
  add('ldb.system.titleName', db.system?.titleName, 'db');
  // 公共事件与敌群事件页里的正文也要能检索到
  for (const ce of db.commonevents ?? []) {
    for (let i = 0; i < (ce.eventCommands?.length ?? 0); i++) {
      const c = ce.eventCommands[i];
      if (c.string) add(`ldb.commonevents[${ce.id}].eventCommands[${i}].string`, c.string, 'event');
    }
  }
  for (const tr of db.troops ?? []) {
    for (const pg of tr.pages ?? []) {
      for (let i = 0; i < (pg.eventCommands?.length ?? 0); i++) {
        const c = pg.eventCommands[i];
        if (c.string) add(`ldb.troops[${tr.id}].pages[${pg.id}].eventCommands[${i}].string`, c.string, 'event');
      }
    }
  }
  const sys = db.system ?? {};
  for (const k of ['boatName', 'shipName', 'airshipName', 'systemName', 'system2Name', 'gameoverName']) add(`ldb.system.${k}`, sys[k], 'db');
  for (const [id, m] of proj.maps) {
    for (const ev of m.events ?? []) {
      add(`lmu:${id}.events[${ev.id}].name`, ev.name, 'event');
      for (const pg of ev.pages ?? []) {
        const cmds = pg.eventCommands ?? [];
        for (let i = 0; i < cmds.length; i++) {
          if (cmds[i].string) add(`lmu:${id}.events[${ev.id}].pages[${pg.id}].eventCommands[${i}].string`, cmds[i].string, 'event');
        }
      }
    }
  }
  const lmt = proj.lmt;
  for (const m of lmt?.maps ?? []) add(`lmt.maps[${m.id}].name`, m.name, 'lmt');
  return out;
}

function cmdFind(gameDir, keyword, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  const all = collectStrings(db, proj);
  const kw = String(keyword ?? '');
  const re = flags.regex ? new RegExp(kw, flags.i ? 'i' : '') : null;
  const hit = all.filter((x) => (re ? re.test(x.text) : flags.i ? x.text.toLowerCase().includes(kw.toLowerCase()) : x.text.includes(kw)));
  if (flags.json) {
    console.log(JSON.stringify(hit, null, 1));
    return;
  }
  console.log(`命中 ${hit.length} 处（共检索 ${all.length} 条字符串）`);
  for (const h of hit.slice(0, Number(flags.limit ?? 200))) {
    const shown = h.text.replace(/\n/g, '\\n').slice(0, Number(flags.width ?? 120));
    console.log(`${h.path}\t${shown}`);
  }
  if (hit.length > Number(flags.limit ?? 200)) console.log(`…（还有 ${hit.length - Number(flags.limit ?? 200)} 处，用 --limit 调整）`);
}

// ───────────────────────────── assets ─────────────────────────────
function cmdAssets(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  const rtpDirs = [];
  if (flags.rtp) {
    const v = flags.rtp === true ? '' : String(flags.rtp);
    for (const d of v.split(';')) if (d.trim()) rtpDirs.push(d.trim());
  } else {
    rtpDirs.push(...guessRtpDirs(gameDir, proj.engine));
  }
  const report = analyze(gameDir, db, proj.maps, rtpDirs, proj.engine, proj.lmt);
  if (flags.json) {
    console.log(JSON.stringify(report, null, 1));
    return;
  }
  if (rtpDirs.length) console.log(`RTP: ${rtpDirs[0]}`);
  else console.log('RTP: 本机未安装（用内置 RTP 名单识别，不需要安装）');
  let totalMissing = 0;
  let totalUnused = 0;
  for (const [cat, r] of Object.entries(report)) {
    if (!r.实际文件数 && !r.被引用数) continue;
    totalMissing += r.缺失.length;
    totalUnused += r.未使用.length;
    console.log(`${cat.padEnd(14)} ${r.目录.padEnd(14)} 文件 ${String(r.实际文件数).padStart(4)}  引用 ${String(r.被引用数).padStart(4)}  缺失 ${String(r.缺失.length).padStart(3)}  未用 ${String(r.未使用.length).padStart(4)}  RTP ${r.来自RTP.length}`);
    if (flags.verbose) {
      if (r.缺失.length) console.log(`    缺失: ${r.缺失.slice(0, 20).join(', ')}${r.缺失.length > 20 ? ' …' : ''}`);
      if (r.未使用.length) console.log(`    未用: ${r.未使用.slice(0, 20).join(', ')}${r.未使用.length > 20 ? ' …' : ''}`);
    } else if (r.缺失.length) {
      console.log(`    缺失: ${r.缺失.slice(0, 8).join(', ')}${r.缺失.length > 8 ? ' …' : ''}`);
    }
  }
  console.log(`\n合计：缺失 ${totalMissing} 个，未被引用 ${totalUnused} 个（RTP 按内置名单识别${rtpDirs.length ? `，另比对了 ${rtpDirs.length} 个本机 RTP 目录` : ''}）`);
}

// ───────────────────────────── compare ─────────────────────────────
/** 列出某个素材目录里的文件，验证素材是否存在 */
function cmdLs(gameDir, category, keyword, flags) {
  const cat = String(category || '').toLowerCase();
  const dir = CATEGORIES[cat] || String(category);
  const abs = path.join(gameDir, dir);
  if (!fs.existsSync(abs)) {
    console.log(`没有目录 ${dir}（工程里没有这类素材）`);
    return;
  }
  const files = fs.readdirSync(abs, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
  const kw = keyword ? String(keyword).toLowerCase() : '';
  const hit = kw ? files.filter((f) => f.toLowerCase().includes(kw)) : files;
  if (flags.json) {
    console.log(JSON.stringify({ dir, count: hit.length, files: hit }, null, 1));
    return;
  }
  console.log(`${dir}: ${hit.length} / ${files.length} 个文件`);
  for (const f of hit.slice(0, 200)) console.log('  ' + f);
  if (hit.length > 200) console.log(`  … 还有 ${hit.length - 200} 个`);
}

/** 比较两个工程，找共用地图与共用素材名 */
function cmdCompare(dirA, dirB, flags) {
  const A = openProject(dirA);
  const B = openProject(dirB);
  const dbA = A.loadDatabase();
  const dbB = B.loadDatabase();
  const mapsA = A.loadAllMaps();
  const mapsB = B.loadAllMaps();

  // 图块数据哈希；distinct<=1 视为空白地图（全默认图块），不参与复用判定
  const hashMap = (m) => {
    let h = 0x811c9dc5;
    for (const v of m.lowerLayer) { h ^= v & 0xff; h = Math.imul(h, 16777619) >>> 0; }
    for (const v of m.upperLayer) { h ^= v & 0xff; h = Math.imul(h, 16777619) >>> 0; }
    // 空白地图 = 下层只有一种图块、上层全是透明图块(10000)：占位地图，不能作为复用证据
    const lower = new Set(m.lowerLayer);
    const upper = new Set(m.upperLayer);
    const blank = lower.size <= 1 && (upper.size === 0 || (upper.size === 1 && upper.has(10000)));
    return { key: `${h.toString(16)}:${m.width}x${m.height}`, blank, size: `${m.width}x${m.height}` };
  };

  const indexA = new Map();
  const blankA = [];
  for (const [id, m] of mapsA) {
    const info = hashMap(m);
    if (info.blank) { blankA.push(id); continue; }
    indexA.set(info.key, id);
  }

  const sharedMaps = [];
  const blankB = [];
  for (const [id, m] of mapsB) {
    const info = hashMap(m);
    if (info.blank) { blankB.push(id); continue; }
    if (indexA.has(info.key)) sharedMaps.push({ a: indexA.get(info.key), b: id, size: info.size });
  }

  const names = (arr, f) => new Set((arr ?? []).map(f).filter((x) => typeof x === 'string' && x));
  const intersect = (x, y) => [...x].filter((v) => y.has(v));

  const charsetA = names(dbA.actors, (a) => a.characterName);
  const charsetB = names(dbB.actors, (b) => b.characterName);
  const faceA = names(dbA.actors, (a) => a.faceName);
  const faceB = names(dbB.actors, (b) => b.faceName);
  const battlerA = names(dbA.enemies, (e) => e.battlerName);
  const battlerB = names(dbB.enemies, (e) => e.battlerName);
  const evA = new Set([...(dbA.commonevents ?? [])].map((c) => c.name).filter(Boolean));
  const evB = new Set([...(dbB.commonevents ?? [])].map((c) => c.name).filter(Boolean));

  const out = {
    A: { 目录: dirA, 标题: dbA.system?.titleName, 引擎: A.engine, 地图: mapsA.size },
    B: { 目录: dirB, 标题: dbB.system?.titleName, 引擎: B.engine, 地图: mapsB.size },
    共用地图: sharedMaps,
    空白地图: { A: blankA, B: blankB },
    共用行走图: intersect(charsetA, charsetB),
    共用脸图: intersect(faceA, faceB),
    共用战斗图: intersect(battlerA, battlerB),
    同名公共事件: intersect(evA, evB),
  };
  const brief = (dir, db, maps, engine) => {
    const rep = analyze(dir, db, maps, guessRtpDirs(dir, engine), engine);
    return Object.fromEntries(Object.entries(rep)
      .filter(([, v]) => v.实际文件数 > 0 || v.被引用数 > 0)
      .map(([k, v]) => [k, `文件 ${v.实际文件数} / 引用 ${v.被引用数}${v.缺失.length ? ` / 缺失 ${v.缺失.length}` : ''}`]));
  };
  out.素材概览 = { A: brief(dirA, dbA, mapsA, A.engine), B: brief(dirB, dbB, mapsB, B.engine) };

  out.判定 = sharedMaps.length ? `B 中有 ${sharedMaps.length} 张地图与 A 的图块数据完全相同（高度怀疑复用）`
    : (out.共用行走图.length + out.共用脸图.length >= 3 ? '没有完全相同的图块数据，但有多个同名素材，可能同源或共用素材包'
      : '未发现明确的复用证据');

  if (flags.json) console.log(JSON.stringify(out, null, 1));
  else {
    console.log(`A: ${out.A.标题} (${out.A.引擎}, ${out.A.地图} 张图)`);
    console.log(`B: ${out.B.标题} (${out.B.引擎}, ${out.B.地图} 张图)`);
    if (blankA.length || blankB.length) console.log(`\n空白地图（全部默认图块，不参与判定）：A ${blankA.length} 张，B ${blankB.length} 张`);
    if (sharedMaps.length) {
      console.log(`\n共用地图（图块数据完全一致）${sharedMaps.length} 组：`);
      for (const s of sharedMaps.slice(0, 40)) console.log(`  A 地图 ${s.a}  =  B 地图 ${s.b}  (${s.size})`);
      if (sharedMaps.length > 40) console.log(`  …还有 ${sharedMaps.length - 40} 组`);
    }
    const line = (label, arr) => console.log(arr.length
      ? `${label} ${arr.length} 个：${arr.slice(0, 20).join(', ')}${arr.length > 20 ? ' …' : ''}`
      : `${label}：无`);
    line('共用行走图', out.共用行走图);
    line('共用脸图', out.共用脸图);
    line('共用战斗图', out.共用战斗图);
    line('同名公共事件', out.同名公共事件);
    for (const side of ['A', 'B']) {
      const e = Object.entries(out.素材概览[side]);
      console.log(`\n素材概览 ${side}：` + (e.length ? '' : ' 无'));
      for (const [k, v] of e) console.log(`  ${k}: ${v}`);
    }
    console.log(`\n判定：${out.判定}`);
  }
}

// ───────────────────────────── script ─────────────────────────────
/** 把 --map/--ce/--troop/--page 解析成 {kind, id, page} */
function targetFromFlags(flags) {
  if (flags.ce !== undefined) return { kind: 'ce', id: Number(flags.ce), page: Number(flags.page ?? 1) };
  if (flags.troop !== undefined) return { kind: 'troop', id: Number(flags.troop), page: Number(flags.page ?? 1) };
  if (flags.map !== undefined && flags.event !== undefined) {
    return { kind: 'event', map: Number(flags.map), id: Number(flags.event), page: Number(flags.page ?? 1) };
  }
  fail('需要 --ce <id> / --troop <id> / --map <id> --event <id>，可加 --page <n>');
}

function getCommandList(proj, db, t) {
  if (t.kind === 'ce') {
    const ce = db.commonevents.find((c) => c.id === t.id);
    if (!ce) fail(`找不到公共事件 ${t.id}`);
    return ce.eventCommands;
  }
  if (t.kind === 'troop') {
    const tr = db.troops.find((c) => c.id === t.id);
    if (!tr) fail(`找不到敌群 ${t.id}`);
    const pg = tr.pages.find((p) => p.id === t.page);
    if (!pg) fail(`敌群 ${t.id} 没有第 ${t.page} 页`);
    return pg.eventCommands;
  }
  const m = proj.loadMap(t.map);
  const ev = m.events.find((e) => e.id === t.id);
  if (!ev) fail(`地图 ${t.map} 没有事件 ${t.id}`);
  const pg = ev.pages.find((p) => p.id === t.page);
  if (!pg) fail(`事件 ${t.id} 没有第 ${t.page} 页`);
  return pg.eventCommands;
}

/** 生成新事件页（编辑器默认值），供 script --create 使用 */
function newPage(id) {
  return {
    id,
    condition: {
      flags: { switchA: false, switchB: false, variable: false, item: false, actor: false, timer: false, timer2: false },
      switchAId: 1, switchBId: 1, variableId: 1, variableValue: 0,
      itemId: 1, actorId: 1, timerSec: 0, timer2Sec: 0, compareOperator: 1,
    },
    characterName: '', characterIndex: 0, characterDirection: 2, characterPattern: 1,
    translucent: false, moveType: 1, moveFrequency: 3, trigger: 0, layer: 0,
    overlapForbidden: false, animationType: 0, moveSpeed: 3,
    moveRoute: { moveCommands: [], repeat: true, skippable: false },
    eventCommands: [],
  };
}

function cmdScript(gameDir, scriptFile, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const t = targetFromFlags(flags);
  const src = fs.readFileSync(scriptFile, 'utf8');
  const cmds = compileScript(src, { db, engine: proj.engine });
  if (flags.dry) {
    console.log(disassemble(cmds, { numbers: true }));
    return;
  }
  let list;
  if (t.kind === 'event') {
    const m = proj.loadMap(t.map);
    let ev = m.events.find((e) => e.id === t.id);
    if (!ev) fail(`地图 ${t.map} 没有事件 ${t.id}（先用 add-event 新建）`);
    let pg = ev.pages.find((p) => p.id === t.page);
    if (!pg) {
      if (!flags.create) fail(`事件 ${t.id} 没有第 ${t.page} 页（加 --create 新建）`);
      pg = newPage(t.page);
      ev.pages.push(pg);
    }
    list = pg.eventCommands;
    list.splice(0, list.length, ...cmds);
    proj.saveMap(t.map);
  } else {
    list = getCommandList(proj, db, t);
    list.splice(0, list.length, ...cmds);
    proj.saveDatabase();
  }
  console.log(JSON.stringify({ ok: true, target: t, commands: cmds.length }, null, 2));
}

// ───────────────────────────── ev / evset ─────────────────────────────
function cmdEv(gameDir, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const t = targetFromFlags(flags);
  const list = getCommandList(proj, db, t);
  console.log(disassemble(list, { numbers: true }));
}

function cmdEvSet(gameDir, textFile, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const t = targetFromFlags(flags);
  const text = fs.readFileSync(textFile, 'utf8');
  const cmds = assemble(text, { reindent: true });
  if (flags.dry) {
    console.log(JSON.stringify(cmds.slice(0, 20), null, 1));
    console.log(`… 共 ${cmds.length} 条`);
    return;
  }
  if (t.kind === 'event') {
    const m = proj.loadMap(t.map);
    const ev = m.events.find((e) => e.id === t.id);
    if (!ev) fail(`地图 ${t.map} 没有事件 ${t.id}`);
    const pg = ev.pages.find((p) => p.id === t.page);
    if (!pg) fail(`事件 ${t.id} 没有第 ${t.page} 页`);
    pg.eventCommands = cmds;
    proj.saveMap(t.map);
  } else {
    const list = getCommandList(proj, db, t);
    list.splice(0, list.length, ...cmds);
    proj.saveDatabase();
  }
  console.log(JSON.stringify({ ok: true, target: t, commands: cmds.length }, null, 2));
}

// ───────────────────────────── render（地图可视化成 ASCII） ─────────────────────────────
const CHIP_BLOCKS = [
  { name: 'A', start: 0, tiles: 2, stride: 1000, index: 0, desc: '海岸/水边自动图块' },
  { name: 'B', start: 2000, tiles: 1, stride: 1000, index: 2, desc: '海水/深水' },
  { name: 'C', start: 3000, tiles: 3, stride: 50, index: 3, desc: '动画图块' },
  { name: 'D', start: 4000, tiles: 12, stride: 50, index: 6, desc: '地形自动图块' },
  { name: 'E', start: 5000, tiles: 144, stride: 1, index: 18, desc: '下层标准图块' },
  { name: 'F', start: 10000, tiles: 144, stride: 1, index: 162, desc: '上层图块' },
];

/** chip_id → {block, index, tileIndex}；tileIndex 是 chipset 里的图块序号（0 基） */
export function chipInfo(chipId) {
  for (const b of CHIP_BLOCKS) {
    const end = b.start + b.tiles * b.stride;
    if (chipId >= b.start && chipId < end) {
      const idx = b.index + Math.floor((chipId - b.start) / b.stride);
      return { block: b.name, index: idx, desc: b.desc, offset: chipId - b.start };
    }
  }
  return null;
}

/** 取该 chipset 里某个图块的通行位（下层 162 个 + 上层 144 个） */
function passableOf(chipset, chipId) {
  const info = chipInfo(chipId);
  if (!info || !chipset) return 0xff;
  const n = chipset.passableDataLower?.length ?? 0;
  if (info.index < n) return chipset.passableDataLower[info.index] ?? 0xff;
  return chipset.passableDataUpper?.[info.index - n] ?? 0xff;
}

/** 统计地图下层图块的地形分布（chipset.terrainData[index] → terrain 名） */
function terrainHistogram(m, db, chipset) {
  if (!chipset) return [];
  const counts = new Map();
  const add = (chipId) => {
    const info = chipInfo(chipId);
    if (!info) return;
    const tid = chipset.terrainData?.[info.index];
    const t = db.terrains?.find((x) => x.id === tid);
    const name = t?.name || `地形${tid ?? '?'}`;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const c of m.lowerLayer ?? []) add(c);
  const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({ 地形: name, 格数: n, 占比: `${Math.round((n / total) * 100)}%` }));
}

function cmdRender(gameDir, idStr, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  proj.loadTreeMap();
  const id = Number(idStr);
  const m = proj.loadMap(id);
  const chipset = db.chipsets.find((c) => c.id === m.chipsetId);
  const info = proj.lmt?.maps?.find((x) => x.id === id);
  const W = m.width;
  const H = m.height;

  // 事件占位：每格最多一个字母
  const evAt = new Map();
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const evList = [];
  (m.events ?? []).forEach((ev, i) => {
    const ch = letters[i % letters.length];
    evAt.set(`${ev.x},${ev.y}`, ch);
    const pg = ev.pages?.[0];
    evList.push({
      ch,
      id: ev.id,
      名: ev.name,
      坐标: [ev.x, ev.y],
      页数: ev.pages?.length ?? 0,
      触发: pg ? ['决定键', '玩家接触', '事件接触', '自动执行', '并行处理'][pg.trigger] ?? pg.trigger : '',
      图像: pg ? (pg.characterName || `图块#${pg.characterIndex}`) : '',
      图层: pg ? ['角色下方', '与角色同层', '角色上方'][pg.layer] ?? pg.layer : '',
    });
  });

  const lines = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      const k = `${x},${y}`;
      if (evAt.has(k)) { row += evAt.get(k); continue; }
      const idx = y * W + x;
      const lower = m.lowerLayer?.[idx] ?? 5000;
      const upper = m.upperLayer?.[idx] ?? 10000;
      const p = passableOf(chipset, lower) & passableOf(chipset, upper);
      const blocked = !(p & 0x0f);
      row += blocked ? '#' : '.';
    }
    lines.push(row);
  }

  const out = {
    地图: id,
    名称: info?.name ?? '',
    尺寸: `${W}×${H}`,
    图块组: `${m.chipsetId} ${chipset?.name ?? ''}`,
    图例: '# = 不可通行（四向都不通）  . = 可通行  a-z/A-Z/0-9 = 事件（见下）',
    地形分布: terrainHistogram(m, db, chipset),
    事件: evList,
  };
  if (flags.json) {
    out.图 = lines;
    console.log(JSON.stringify(out, null, 1));
    return;
  }
  console.log(`地图 ${id}「${out.名称}」 ${out.尺寸} 图块组 ${out.图块组}`);
  if (out.地形分布.length) {
    console.log('地形设定（数据库里分配的地形，未必与画面一致）：' + out.地形分布.map((t) => `${t.地形} ${t.格数}格(${t.占比})`).join('，'));
  }
  console.log(out.图例);
  console.log('');
  // 每 10 列加一条标尺
  const ruler = Array.from({ length: W }, (_, i) => (i % 10 === 0 ? String(Math.floor(i / 10) % 10) : ' ')).join('');
  console.log('   ' + ruler);
  lines.forEach((l, y) => console.log(String(y).padStart(2, ' ') + ' ' + l));
  if (evList.length) {
    console.log('');
    for (const e of evList) {
      console.log(`  ${e.ch} 事件${e.id}「${e.名}」(${e.坐标[0]},${e.坐标[1]}) ${e.页数}页 ${e.触发} ${e.图层} 图像=${e.图像}`);
    }
  }
}

// ───────────────────────────── 存档里的开关/变量 ─────────────────────────────
/** 把数组扩到至少 len（用 defaultValue 填充） */
function ensureLen(arr, len, defaultValue) {
  while (arr.length < len) arr.push(defaultValue);
  return arr;
}

// ───────────────────────────── 存档摘要 ─────────────────────────────
function cmdSaveInfo(gameDir, saveNo, flags) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const n = Number(saveNo);
  const save = proj.loadSave(n);
  const inv = save.inventory ?? {};
  const nameIn = (table, id) => db[table]?.find((x) => x.id === id)?.name ?? '';
  const partyIds = inv.party ?? [];
  const party = partyIds.map((id) => {
    const a = (save.actors ?? []).find((x) => x.id === id) ?? {};
    return {
      id,
      name: nameIn('actors', id),
      title: a.title && a.title !== '\u0001' ? a.title : '',
      level: a.level,
      exp: a.exp,
      hp: a.currentHp,
      sp: a.currentSp,
      face: a.faceName ? `${a.faceName}#${a.faceId}` : '',
    };
  });
  const items = (inv.itemIds ?? []).map((id, i) => ({
    id,
    name: nameIn('items', id),
    count: inv.itemCounts?.[i] ?? 0,
  }));
  const swOn = [];
  (save.system?.switches ?? []).forEach((v, i) => {
    if (v) swOn.push({ id: i + 1, name: nameIn('switches', i + 1) });
  });
  const varsSet = [];
  (save.system?.variables ?? []).forEach((v, i) => {
    if (v !== 0) varsSet.push({ id: i + 1, name: nameIn('variables', i + 1), value: v });
  });
  const loc = save.partyLocation ?? {};
  const out = {
    save: n,
    地图: loc.mapId,
    坐标: loc.mapId !== undefined ? [loc.positionX, loc.positionY] : undefined,
    队伍: party,
    金钱: inv.gold ?? 0,
    道具: items,
    已开开关: swOn,
    非零变量: varsSet,
    步数: inv.steps,
    战斗: { 胜: inv.victories, 败: inv.defeats, 逃: inv.escapes },
  };
  if (flags.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`存档 ${n}：地图 ${loc.mapId} (${loc.positionX},${loc.positionY})  金钱 ${inv.gold ?? 0}`);
    console.log('队伍：' + party.map((p) => `${p.name} Lv${p.level} HP${p.hp}`).join(' / '));
    if (items.length) console.log('道具：' + items.map((i) => `${i.name}×${i.count}`).join('、'));
    if (swOn.length) console.log('已开开关：' + swOn.map((s) => `${s.id}${s.name ? ':' + s.name : ''}`).join('、'));
    if (varsSet.length) console.log('非零变量：' + varsSet.map((v) => `${v.id}${v.name ? ':' + v.name : ''}=${v.value}`).join('、'));
  }
}

function cmdSaveVar(gameDir, saveNo, idStr, valueStr, flags, isSwitch) {
  const proj = openProject(gameDir);
  proj.loadDatabase();
  const n = Number(saveNo);
  const save = proj.loadSave(n);
  const id = Number(idStr);
  if (!Number.isFinite(id) || id < 1) fail('编号必须是 ≥1 的整数');
  if (!save.system) fail('这个存档没有 system 段');
  const key = isSwitch ? 'switches' : 'variables';
  const list = (save.system[key] ??= []);
  ensureLen(list, id, isSwitch ? false : 0);
  let value;
  if (isSwitch) {
    const s = String(valueStr).toLowerCase();
    value = !['0', 'off', 'false', '关', '否'].includes(s);
  } else {
    value = Number(valueStr);
    if (!Number.isFinite(value)) fail('变量的值必须是数字');
  }
  list[id - 1] = value;
  if (flags.dry) {
    console.log(JSON.stringify({ dryRun: true, save: n, [key]: { [id]: value } }, null, 2));
    return;
  }
  proj.saveSave(n, save);
  console.log(JSON.stringify({ ok: true, save: n, [key]: { [id]: value } }, null, 2));
}

/** 读存档里的开关/变量（连带 ldb 里的名字） */
function cmdSaveGet(gameDir, saveNo, idStr, flags, isSwitch) {
  const proj = openProject(gameDir);
  const db = proj.loadDatabase();
  const save = proj.loadSave(Number(saveNo));
  const key = isSwitch ? 'switches' : 'variables';
  const names = db[key] ?? [];
  const list = save.system?.[key] ?? [];
  const fmt = (id) => {
    const nm = names.find((x) => x.id === id)?.name ?? '';
    return { id, name: nm, value: list[id - 1] ?? (isSwitch ? false : 0) };
  };
  if (idStr !== undefined) {
    console.log(JSON.stringify(fmt(Number(idStr)), null, 2));
    return;
  }
  // 无 id：列出「有名字」或「值非默认」的项
  const ids = new Set();
  for (const x of names) if (x.name) ids.add(x.id);
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (isSwitch ? v === true : v !== 0) ids.add(i + 1);
  }
  const rows = [...ids].sort((a, b) => a - b).map(fmt);
  console.log(JSON.stringify(rows, null, 1));
}

/** 存档摘要：队伍、金钱、道具、位置、已开的开关与有值的变量 */
// ───────────────────────────── 新建/删除事件 ─────────────────────────────
function cmdAddEvent(gameDir, mapStr, xStr, yStr, flags) {
  const proj = openProject(gameDir);
  proj.loadDatabase();
  const mapId = Number(mapStr);
  const m = proj.loadMap(mapId);
  const x = Number(xStr);
  const y = Number(yStr);
  if (!(x >= 0 && x < m.width && y >= 0 && y < m.height)) {
    fail(`坐标 (${x},${y}) 超出地图范围 ${m.width}×${m.height}`);
  }
  const maxId = (m.events ?? []).reduce((a, e) => Math.max(a, e.id), 0);
  const ev = {
    id: maxId + 1,
    name: String(flags.name ?? ''),
    x,
    y,
    pages: [newPage(1)],
  };
  if (flags.trigger !== undefined) ev.pages[0].trigger = Number(flags.trigger);
  if (flags.graphic !== undefined) {
    // 允许 "CharSet/人物名,索引" 或纯 chipset id
    const g = String(flags.graphic);
    if (g.includes(',')) {
      const [name, idx] = g.split(',');
      ev.pages[0].characterName = name;
      ev.pages[0].characterIndex = Number(idx) || 0;
    } else if (/^\d+$/.test(g)) {
      ev.pages[0].characterName = '';
      ev.pages[0].characterIndex = Number(g);
    } else {
      ev.pages[0].characterName = g;
    }
  }
  if (flags.layer !== undefined) ev.pages[0].layer = Number(flags.layer);
  m.events = m.events ?? [];
  m.events.push(ev);
  if (flags.dry) {
    console.log(JSON.stringify({ dryRun: true, event: ev }, null, 1));
    return;
  }
  proj.saveMap(mapId);
  console.log(JSON.stringify({ ok: true, map: mapId, event: ev.id, at: [x, y] }, null, 2));
}

function cmdDelEvent(gameDir, mapStr, evStr, flags) {
  const proj = openProject(gameDir);
  proj.loadDatabase();
  const mapId = Number(mapStr);
  const evId = Number(evStr);
  const m = proj.loadMap(mapId);
  const i = (m.events ?? []).findIndex((e) => e.id === evId);
  if (i < 0) fail(`地图 ${mapId} 没有事件 ${evId}`);
  const [removed] = m.events.splice(i, 1);
  if (flags.dry) {
    console.log(JSON.stringify({ dryRun: true, removed }, null, 1));
    return;
  }
  proj.saveMap(mapId);
  console.log(JSON.stringify({ ok: true, map: mapId, removed: removed.id }, null, 2));
}

// ───────────────────────────── check ─────────────────────────────
function cmdCheck(gameDir) {
  const proj = openProject(gameDir);
  proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  const sem = proj.verifySemantics();
  const bad = sem.filter((r) => !r.ok);
  console.log(`引擎 ${proj.engine}`);
  console.log(`码页：显示文本 ${proj.encodings.text}（${proj.encodingSources.text}）` +
    ` / 杂项 ${proj.encodings.misc}（${proj.encodingSources.misc}）` +
    ` / 素材名 ${proj.encodings.filename}（${proj.encodingSources.filename}）`);
  console.log('');
  console.log('自检：把每个文件按当前内容强制重新编码，再解码一遍，与内存中的数据逐字段比较。');
  console.log('字节是否一致不影响结论 —— 只要重新读出来的内容相同，文件就是好的。');
  console.log('');
  console.log(`检查 ${sem.length} 个文件：${sem.length - bad.length} 个读回一致，${bad.length} 个有问题`);
  for (const b of bad) console.log(`  ${b.file}: ${b.error ?? '重新读出的内容与内存不一致'}`);
  if (bad.length) {
    console.log('');
    console.log('这些文件按当前内容无法完好写回，通常是文本里有目标码页表示不了的字符。');
    process.exitCode = 2;
  }
}

// ───────────────────────────── enc ─────────────────────────────
function cmdEnc(gameDir, flags) {
  const proj = openProject(gameDir);
  proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  console.log(`引擎：${proj.engine}`);
  console.log('');
  console.log('码页模型（显示文本按运行时码页，其余逐串判定）：');
  for (const cat of ['text', 'misc', 'filename']) {
    const label = { text: '显示文本（玩家可见）', misc: '杂项（编辑器内部名字）', filename: '素材文件名' }[cat];
    console.log(`  ${label.padEnd(22, ' ')} ${proj.encodings[cat].padEnd(8)} 来源: ${proj.encodingSources[cat]}`);
  }
  console.log('');
  const report = proj.encodingReport();
  for (const [file, dist] of Object.entries(report)) {
    const total = Object.values(dist).reduce((a, b) => a + b, 0);
    const parts = Object.entries(dist).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`  ${file}: ${total} 串 → ${parts}`);
  }
  console.log('');
  const mixed = Object.entries(report).filter(([, d]) => Object.keys(d).length > 1);
  if (mixed.length) {
    console.log('下面这些文件里出现了不止一种码页。');
    console.log('译制做到一半的工程通常如此：一部分串已换成新码页，其余仍是原码页。');
    console.log('这是工程现状，不是损坏。只有在需要统一码页时才用 normalize 显式指定目标码页。');
  }
  if (flags.json) console.log(JSON.stringify({ engine: proj.engine, encodings: proj.encodings, sources: proj.encodingSources, report }, null, 2));
}

// ───────────────────────────── normalize ─────────────────────────────
function cmdNormalize(gameDir, flags) {
  const target = flags.to;
  if (!target) fail('用法: normalize <游戏目录> --to cp936 [--categories misc,filename] [--dry]');
  const cats = (flags.categories ?? 'misc,filename').split(',').map((s) => s.trim()).filter(Boolean);
  for (const c of cats) if (!['text', 'misc', 'filename'].includes(c)) fail(`未知类别：${c}`);
  if (cats.includes('text')) {
    console.log('归一化「显示文本」会重写玩家看到的全部文字。');
    console.log('只有在确实要把整个游戏转成另一种语言编码时才这么做。');
  }
  const replaceMap = new Map();
  if (flags.replace) {
    for (const pair of String(flags.replace).split(',')) {
      const [from, to] = pair.split('=');
      if (!from) continue;
      replaceMap.set(from, to ?? '');
    }
  }
  // 目标码页不是 cp932 时，半角假名一律折成全角（否则 GBK 里根本没有这些字符）
  const foldKanaEnabled = target !== 'cp932' && !flags['no-fold-kana'];
  const proj = openProject(gameDir);
  proj.loadDatabase();
  proj.loadTreeMap();
  proj.loadAllMaps();
  const changes = [];
  for (const cat of cats) {
    proj.encodings[cat] = target;
    proj.encodingSources[cat] = 'forced';
  }
  // 重编码：只有「当前解码结果无法用目标码页表示」或「原本用的不是目标码页」的串才记入变更
  const plan = [];
  for (const [file, meta] of proj.meta) {
    for (const [path, rec] of meta) {
      const cat = rec.cat ?? null;
      plan.push({ file, path, from: rec.encoding, cat });
    }
  }
  const switching = plan.filter((p) => p.from !== target);
  console.log(`目标码页 ${target}；将影响 ${switching.length} 个字符串（共 ${plan.length} 个）。`);
  if (flags.verbose) {
    for (const s of switching.slice(0, 40)) console.log(`  ${s.file} ${s.path}  ${s.from} → ${target}`);
  }
  if (flags.dry) {
    console.log('（--dry，未写盘）');
    return;
  }
  // 预检：目标码页表示不了的串直接报错，避免写了一半
  const bad = [];
  const badChars = new Map();
  for (const [file, meta] of proj.meta) {
    for (const [path, rec] of meta) {
      const cat = rec.cat ?? null;
      if (!cats.includes(cat)) continue;
      let text = codecFor(rec.encoding).decode(bytesOf(rec.raw));
      for (const [from, to] of replaceMap) text = text.split(from).join(to);
      if (foldKanaEnabled) text = foldKana(text);
      const dst = codecFor(target);
      if (!dst.canEncode(text)) {
        let ch = '';
        for (const c of text) if (!dst.canEncode(c)) { ch = c; break; }
        bad.push(`${file} ${path} 无法表示「${ch}」`);
        badChars.set(ch, (badChars.get(ch) ?? 0) + 1);
      }
    }
  }
  if (bad.length) {
    console.log(`目标码页 ${target} 无法表示 ${bad.length} 个字符串，未写盘：`);
    for (const b of bad.slice(0, 10)) console.log('  ' + b);
    const list = [...badChars.entries()].map(([c, n]) => `${c}(${n})`).join(' ');
    console.log('涉及的字符：' + list);
    console.log('可以用 --replace "旧=新,旧2=新2" 指定替换后再转（例如 --replace "・=·"）。');
    fail('请先处理这些字符，或换一个目标码页。');
  }
  if (replaceMap.size) proj.encodeOptions = { replace: replaceMap, foldKana: foldKanaEnabled };
  else if (foldKanaEnabled) proj.encodeOptions = { foldKana: true };
  // 真正重写：目标类别的每个串都换码页并强制重编（不能沿用原始字节）
  for (const meta of proj.meta.values()) {
    for (const rec of meta.values()) {
      if (!cats.includes(rec.cat)) continue;
      rec.encoding = target;
      rec.force = true;
    }
  }
  proj.snapshots.clear();       // 强制重写（否则未改动的文件会被跳过）
  proj.saveDatabase();
  proj.saveTreeMap();
  for (const id of proj.maps.keys()) proj.saveMap(id);
  console.log(`已写回：ldb、lmt、${proj.maps.size} 张地图。`);
  if (flags['set-ini']) {
    const num = (target.match(/^cp(\d+)$/) || [])[1];
    if (!num) fail(`无法把码页 ${target} 写成 ini 数值`);
    const iniPath = path.join(gameDir, 'RPG_RT.ini');
    let ini = fs.existsSync(iniPath) ? fs.readFileSync(iniPath, 'latin1') : '';
    if (/\[EasyRPG\][^\[]*Encoding\s*=/i.test(ini)) {
      ini = ini.replace(/(\[EasyRPG\][^\[]*Encoding\s*=\s*)\d+/i, `$1${num}`);
    } else if (/\[EasyRPG\]/i.test(ini)) {
      ini = ini.replace(/\[EasyRPG\]/i, `[EasyRPG]\r\nEncoding=${num}`);
    } else {
      ini = ini + (ini.endsWith('\n') ? '' : '\r\n') + `[EasyRPG]\r\nEncoding=${num}\r\n`;
    }
    fs.writeFileSync(iniPath, Buffer.from(ini, 'latin1'));
    console.log(`已更新 RPG_RT.ini：[EasyRPG] Encoding=${num}`);
  }
  console.log('建议接着运行 check，确认没有无法表示的字符。');
}

/** 按需查单条指令的参数表（渐进式披露的最懒一档）。不需要游戏目录。 */
function cmdLookup(args, flags) {
  if (flags.cat) {
    const k = String(flags.cat);
    const key = CATEGORY_CN[k] ? k : Object.keys(CATEGORY_CN).find((x) => CATEGORY_CN[x] === k);
    if (!key) fail(`未知分类「${k}」。可用：${Object.keys(CATEGORY_CN).join(' / ')}`);
    const list = COMMANDS.filter((c) => (c.category || 'other') === key);
    console.log(`${CATEGORY_CN[key]}（${list.length} 条，仅供按意图找候选；用 cmd <码>... 查具体参数）`);
    for (const c of list) console.log(`  ${c.code} ${c.cn || c.name}`);
    return;
  }
  const list = (Array.isArray(args) ? args : [args]).filter((x) => x !== undefined && x !== '');
  if (!list.length) {
    console.log('用法: cmd <指令码|英文名> [<指令码|英文名>...]   批量查询，例如 cmd 10110 10130 11070');
    console.log('      cmd --cat <分类>   按意图列出某类候选指令');
    console.log('分类: ' + Object.entries(CATEGORY_CN).map(([k, v]) => `${k}=${v}`).join('  '));
    return;
  }
  const out = [];
  let hit = 0;
  for (const arg of list) {
    const c = /^\d+$/.test(arg)
      ? COMMANDS.find((x) => x.code === Number(arg))
      : COMMANDS.find((x) => x.name.toLowerCase() === String(arg).toLowerCase());
    if (!c) { out.push(`没有指令「${arg}」。用 cmd --cat <分类> 浏览候选。`); continue; }
    hit++;
    out.push(renderCommand(c));
  }
  console.log(out.join('\n\n'));
  if (!hit) process.exitCode = 1;
}


// ───────────────────────────── dispatch ─────────────────────────────
const { flags, rest } = parseFlags(argv.slice(1));
const [a1, a2, a3] = rest;

try {
  switch (cmd) {
    case 'info': if (!a1) fail('需要游戏目录'); cmdInfo(a1); break;
    case 'db': if (!a1) fail('用法: db <游戏目录> [表名] [id]'); cmdDb(a1, a2, a3, flags); break;
    case 'get': if (!a1 || !a2) fail('用法: get <游戏目录> <路径>'); cmdGet(a1, a2); break;
    case 'set': if (!a1 || !a2 || a3 === undefined) fail('用法: set <游戏目录> <路径> <JSON值>'); cmdSet(a1, a2, a3, flags); break;
    case 'apply': if (!a1 || !a2) fail('用法: apply <游戏目录> <补丁.json>'); cmdApply(a1, a2, flags); break;
    case 'events': if (!a1) fail('需要游戏目录'); cmdEvents(a1, flags); break;
    case 'codes': if (!a1) fail('需要游戏目录'); cmdCodes(a1, flags); break;
    case 'cmd': cmdLookup(rest, flags); break;
    case 'plot': if (!a1) fail('需要游戏目录'); cmdPlot(a1, flags); break;
    case 'flow': if (!a1) fail('需要游戏目录'); cmdFlow(a1, flags); break;
    case 'refs': {
      let kindArg = a2;
      let idArg = a3;
      for (const k of ['switch', 'var', 'item', 'actor', 'sw']) {
        if (flags[k] !== undefined) { kindArg = k; idArg = flags[k]; break; }
      }
      if (!a1 || !kindArg || idArg === undefined) fail('用法: refs <游戏目录> <switch|var|item|actor> <编号>');
      cmdRefs(a1, kindArg, idArg, flags);
      break;
    }
    case 'map': if (!a1 || !a2) fail('用法: map <游戏目录> <地图ID>'); cmdMap(a1, a2); break;
    case 'text': if (!a1) fail('需要游戏目录'); cmdText(a1, flags); break;
    case 'find': if (!a1 || a2 === undefined) fail('用法: find <游戏目录> <关键词> [--i] [--regex] [--limit N]'); cmdFind(a1, a2, flags); break;
    case 'assets': if (!a1) fail('需要游戏目录'); cmdAssets(a1, flags); break;
    case 'name': if (!a1 || !a2 || a3 === undefined || rest[3] === undefined) fail('用法: name <游戏目录> <sw|var> <编号> <新名字>'); cmdName(a1, a2, a3, rest[3], flags); break;
    case 'ls': if (!a1 || !a2) fail('用法: ls <游戏目录> <分类> [关键词]'); cmdLs(a1, a2, a3, flags); break;
    case 'compare': if (!a1 || !a2) fail('用法: compare <游戏A> <游戏B> [--json]'); cmdCompare(a1, a2, flags); break;
    case 'script': if (!a1 || !a2) fail('用法: script <游戏目录> <脚本文件> --map N --event M [--page P] [--create] [--dry]'); cmdScript(a1, a2, flags); break;
    case 'ev': if (!a1) fail('需要游戏目录'); cmdEv(a1, flags); break;
    case 'evset': if (!a1 || !a2) fail('用法: evset <游戏目录> <文本文件> --ce N | --map N --event M [--page P]'); cmdEvSet(a1, a2, flags); break;
    case 'check': if (!a1) fail('需要游戏目录'); cmdCheck(a1); break;
    case 'enc': if (!a1) fail('需要游戏目录'); cmdEnc(a1, flags); break;
    case 'normalize': if (!a1) fail('用法: normalize <游戏目录> --to cp936 [--categories misc,filename] [--dry]'); cmdNormalize(a1, flags); break;
    case 'sw': if (!a1 || a2 === undefined) fail('用法: sw <游戏目录> <存档号> [编号] [开|关] [--dry]'); cmdSaveVar(a1, a2, a3, rest[3], flags, true); break;
    case 'var': if (!a1 || a2 === undefined) fail('用法: var <游戏目录> <存档号> [编号] [值] [--dry]'); cmdSaveVar(a1, a2, a3, rest[3], flags, false); break;
    case 'swget': if (!a1 || a2 === undefined) fail('用法: swget <游戏目录> <存档号> [编号]'); cmdSaveGet(a1, a2, a3, flags, true); break;
    case 'varget': if (!a1 || a2 === undefined) fail('用法: varget <游戏目录> <存档号> [编号]'); cmdSaveGet(a1, a2, a3, flags, false); break;
    case 'save': if (!a1 || a2 === undefined) fail('用法: save <游戏目录> <存档号> [--json]'); cmdSaveInfo(a1, a2, flags); break;
    case 'add-event': if (!a1 || a2 === undefined || a3 === undefined || rest[3] === undefined) fail('用法: add-event <游戏目录> <地图ID> <x> <y> [--name 名] [--graphic CharSet/名,索引] [--trigger N] [--layer N]'); cmdAddEvent(a1, a2, a3, rest[3], flags); break;
    case 'del-event': if (!a1 || a2 === undefined || a3 === undefined) fail('用法: del-event <游戏目录> <地图ID> <事件ID>'); cmdDelEvent(a1, a2, a3, flags); break;
    case 'render': if (!a1 || a2 === undefined) fail('用法: render <游戏目录> <地图ID> [--json]'); cmdRender(a1, a2, flags); break;
    default:
      rawLog(`lcf.mjs —— RM2k/2k3 工程读写工具

  info   <游戏目录>                     工程概况（引擎/码页/记录数/往返自检）
  db     <游戏目录> <表名> [id]          数据库表（actors/items/skills/…）
  get    <游戏目录> <路径>              读取任意字段（JSON 输出）
  set    <游戏目录> <路径> <JSON值>      写入字段（自动备份 + 往返自检）
  apply  <游戏目录> <补丁.json>         批量写入
  events <游戏目录> [--map N|--ce N|--troop N]  事件反汇编（无参数只给索引）
  codes  <游戏目录> [--map N] [--top N]  指令直方图（一次看出用了哪些功能）
  cmd    <指令码|英文名> | --cat <分类>  查单条指令的参数表（不需要游戏目录）
  plot   <游戏目录> [--map N | --ce N]  按顺序提取台词，看剧情（含公共事件与地图事件）
  flow   <游戏目录>                     地图之间的跳转关系（起点 + 场所移动边）
  refs   <游戏目录> <switch|var|item|actor> <编号>  找出所有引用该开关/变量/道具/角色的指令
  ev     <游戏目录> --ce N | --map N --event M [--page P]   单个事件反汇编
  evset  <游戏目录> <文本文件> ...      反汇编文本写回（先 ev 导出，改完 evset）
  script <游戏目录> <脚本文件> ...      用小脚本语法新建/覆盖事件指令
  map    <游戏目录> <地图ID>            地图摘要
  render <游戏目录> <地图ID> [--json]   地图可视化（ASCII 通行图 + 事件表）
  find   <游戏目录> <关键词>            全文检索（角色/道具/台词/地图名…）
  assets <游戏目录> [--rtp 目录] [--verbose]  素材使用统计
  ls     <游戏目录> <分类> [关键词]     列出某个素材目录里的文件（查素材是否存在）
  compare <游戏A> <游戏B>              比较两个工程（共用地图/素材/事件名）
  text   <游戏目录> [--json] [--map N [--event M] | --ce N | --prefix P]
                                        提取可翻译文本（可按地图/事件/公共事件/路径前缀过滤）
  check  <游戏目录>                     自检（确认工具没有静默损坏数据）
  enc    <游戏目录> [--json]            码页判定结果与每文件的码页分布
  normalize <游戏目录> --to cp936 [--categories misc,filename] [--dry]
                                        把指定类别的文本统一重编码（显式操作）
  sw     <游戏目录> <存档号> [编号] [开|关]   读写存档开关
  var    <游戏目录> <存档号> [编号] [值]      读写存档变量
  name   <游戏目录> <sw|var> <编号> <新名字>   改开关/变量的名字（只改名字，不改值）
  swget  <游戏目录> <存档号> [编号]      查看存档开关（无编号则列全部有值/有名的）
  varget <游戏目录> <存档号> [编号]      查看存档变量
  save   <游戏目录> <存档号> [--json]   存档摘要（队伍/道具/金钱/位置/已开开关）
  add-event   <游戏目录> <地图ID> <x> <y>      新建事件
  del-event   <游戏目录> <地图ID> <事件ID>     删除事件

  --page N   事件页号（默认 1）
  --create   目标页不存在时新建
  --dry      只预览不写盘
  --name 名 / --graphic 图 / --trigger N / --layer N   配合 add-event

路径示例:
  ldb.actors[1].name
  lmu:5.events[3].pages[#0].eventCommands[0].string
  lsd:1.system.switches[10]
`);
  }
} catch (e) {
  fail(e.message);
}
