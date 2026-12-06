/**
 * 合成工程：不依赖任何本机真实游戏，供测试与文档示例使用。
 *
 * 生成一个最小但结构完整的 2k 工程：
 *   RPG_RT.ldb  1 个角色、2 个道具、1 个技能、1 个敌群、2 个开关、2 个变量、
 *               2 个公共事件（含台词与分支）、1 个图块组
 *   RPG_RT.lmt  1 个地图节点
 *   Map0001.lmu 20×15，1 个 NPC 事件（3 页：对话 / 开关切换 / 自动执行）
 *   Save01.lsd  已设置开关 1、变量 1
 *
 * 用法：
 *   import { buildFixture } from './fixture.mjs';
 *   const dir = buildFixture(fs.mkdtempSync(...));
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  defaultRecord,
  encodeDatabase,
  encodeMapUnit,
  encodeTreeMap,
  encodeSave,
} from '../../skills/rpgmaker-lcf/tools/vendor/deps.mjs';
import { buildLosslessCodec } from '../../skills/rpgmaker-lcf/tools/lib/encoding.mjs';

/** 合成工程统一用 cp936（GBK），这样中文名字能正常写入。 */
const CODEC = buildLosslessCodec('cp936');
const OPTS = { engine: '2k', transcoder: CODEC };

/** 台词指令 */
function say(text) {
  return { code: 10110, indent: 0, string: text, parameters: [] };
}
/** 显示选项 */
function choice(...options) {
  return { code: 10140, indent: 0, string: options.join('\n'), parameters: [] };
}
/** 条件分支：开关 */
function ifSwitch(id, on) {
  return { code: 12010, indent: 0, string: '', parameters: [0, id, on ? 0 : 1, 0, 0, 0] };
}
function endIf(hasElse = false) {
  return { code: 22010, indent: 0, string: '', parameters: [hasElse ? 1 : 0] };
}
function controlSwitch(id, on) {
  return { code: 10210, indent: 0, string: '', parameters: [0, id, id, on ? 0 : 1] };
}
function wait(tenths) {
  return { code: 11410, indent: 0, string: '', parameters: [tenths] };
}
function end() {
  return { code: 12310, indent: 0, string: '', parameters: [] };
}
/** 显示图片（文件名在 string） */
function showPicture(id, file, x, y) {
  return { code: 11110, indent: 0, string: file, parameters: [id, 0, x, y, 0, 100, 100, 0, 100, 100, 100, 100, 0, 0, 0, 0, 0, 0, 0, 0] };
}
/** 播放 BGM / SE（文件名在 string） */
function playBgm(file) {
  return { code: 11510, indent: 0, string: file, parameters: [0, 100, 100, 50] };
}
function playSe(file) {
  return { code: 11550, indent: 0, string: file, parameters: [100, 100, 50] };
}

/** 造数据库 */
export function buildDatabase() {
  const db = defaultRecord('Database');

  const hero = defaultRecord('Actor');
  hero.id = 1;
  hero.name = '主角';
  hero.title = '见习';
  hero.characterName = 'Hero';
  hero.characterIndex = 0;
  hero.faceName = 'Hero';
  hero.faceIndex = 0;
  hero.initialLevel = 1;
  for (const k of ['maxhp', 'maxsp', 'attack', 'defense', 'spirit', 'agility']) {
    hero.parameters[k] = new Array(50).fill(k === 'maxhp' ? 100 : 10);
  }
  db.actors = [hero];

  const potion = defaultRecord('Item');
  potion.id = 1;
  potion.name = '药水';
  potion.description = '回复 50 点 HP';
  potion.type = 0;
  potion.price = 50;
  potion.recoverHp = 50;
  potion.occasionField1 = true;
  potion.occasionAlways = true;
  const key = defaultRecord('Item');
  key.id = 2;
  key.name = '钥匙';
  key.description = '打开北边的门';
  key.type = 0;
  key.price = 0;
  db.items = [potion, key];

  const skill = defaultRecord('Skill');
  skill.id = 1;
  skill.name = '火球';
  skill.description = '造成火焰伤害';
  skill.spCost = 3;
  skill.scope = 1;
  skill.type = 0;
  db.skills = [skill];

  const enemy = defaultRecord('Enemy');
  enemy.id = 1;
  enemy.name = '史莱姆';
  enemy.battlerName = 'Slime';
  db.enemies = [enemy];

  const troop = defaultRecord('Troop');
  troop.id = 1;
  troop.name = '史莱姆 ×1';
  troop.members = [{ id: 1, enemyId: 1, x: 0, y: 0, invisible: false }];
  db.troops = [troop];

  db.switches = [
    { id: 1, name: '见到村长' },
    { id: 2, name: '拿到钥匙' },
  ];
  db.variables = [
    { id: 1, name: '金币' },
    { id: 2, name: '进度' },
  ];

  const ce1 = defaultRecord('CommonEvent');
  ce1.id = 1;
  ce1.name = '打招呼';
  ce1.trigger = 5;
  ce1.eventCommands = [say('你好。'), end()];

  const ce2 = defaultRecord('CommonEvent');
  ce2.id = 2;
  ce2.name = '计时';
  ce2.trigger = 4;
  ce2.eventCommands = [wait(10), end()];

  // 供查询类测试使用：条件分支引用变量 1、开关操作、以及一条 11330 移动路线
  const ce3 = defaultRecord('CommonEvent');
  ce3.id = 3;
  ce3.name = '分支与移动';
  ce3.trigger = 5;
  ce3.eventCommands = [
    { code: 12010, indent: 0, string: '', parameters: [1, 1, 0, 3, 0, 0] },
    { code: 10110, indent: 1, string: '金币够了。', parameters: [] },
    { code: 22010, indent: 0, string: '', parameters: [0] },
    { code: 22011, indent: 0, string: '', parameters: [] },
    { code: 10210, indent: 0, string: '', parameters: [0, 2, 2, 0] },
    { code: 10810, indent: 0, string: '', parameters: [1, 5, 8] },
    { code: 11330, indent: 0, string: '', parameters: [1, 8, 0, 0, 1, 1, 2, 2] },
    end(),
  ];

  db.commonevents = [ce1, ce2, ce3];

  // 素材引用专用事件：图片、BGM、SE 的文件名都在 string 字段里
  const ce4 = defaultRecord('CommonEvent');
  ce4.id = 4;
  ce4.name = '素材引用';
  ce4.trigger = 5;
  ce4.eventCommands = [showPicture(1, 'Pic1', 0, 0), playBgm('Bgm1'), playSe('Se1'), end()];
  db.commonevents.push(ce4);

  const chipset = defaultRecord('Chipset');
  chipset.id = 1;
  chipset.name = '基本';
  chipset.chipsetName = 'ChipSet';
  db.chipsets = [chipset];

  db.system.party = [1];
  db.system.titleName = 'Title';
  db.system.gameoverName = 'GameOver';
  db.system.systemName = 'System';
  db.system.boatName = 'Boat';
  db.system.shipName = 'Ship';
  db.system.airshipName = 'Airship';
  return db;
}

/** 造地图 */
export function buildMap() {
  const map = defaultRecord('MapUnit');
  map.width = 20;
  map.height = 15;
  map.chipsetId = 1;
  const n = map.width * map.height;
  // 下层全铺 5000（图块组 E 区第 1 个），上层全空
  map.lowerLayer = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) {
    map.lowerLayer[i * 2] = 5000 & 0xff;
    map.lowerLayer[i * 2 + 1] = 5000 >> 8;
  }
  map.upperLayer = new Uint8Array(n * 2);

  const npc = defaultRecord('Event');
  npc.id = 1;
  npc.name = '村长';
  npc.x = 5;
  npc.y = 5;

  const page1 = defaultRecord('EventPage');
  page1.id = 1;
  page1.trigger = 0;
  page1.characterName = 'People1';
  page1.characterIndex = 0;
  page1.eventCommands = [say('欢迎来到村子。'), end()];

  const page2 = defaultRecord('EventPage');
  page2.id = 2;
  page2.trigger = 0;
  page2.characterName = 'People1';
  page2.characterIndex = 1;
  page2.condition.flags.switchA = true;
  page2.condition.switchAId = 1;
  page2.eventCommands = [say('你已经见过我了。'), end()];

  const page3 = defaultRecord('EventPage');
  page3.id = 3;
  page3.trigger = 3;
  page3.characterName = '';
  page3.characterIndex = 0;
  page3.eventCommands = [controlSwitch(1, true), end()];

  npc.pages = [page1, page2, page3];
  map.events = [npc];
  return map;
}

/** 造树图 */
export function buildTreeMap() {
  const lmt = defaultRecord('TreeMap');
  const node = defaultRecord('MapInfo');
  node.id = 1;
  node.name = '村子';
  node.type = 1;
  node.parentMap = 0;
  lmt.maps = [node];
  lmt.start.partyMapId = 1;
  lmt.start.partyX = 5;
  lmt.start.partyY = 8;
  return lmt;
}

/** 造存档 */
export function buildSave() {
  const save = defaultRecord('Save');
  save.title.heroName = '主角';
  save.title.heroLevel = 1;
  save.title.heroHp = 100;
  save.system.switches = [true, false];
  save.system.variables = [42, 0];
  save.system.party = [1];
  save.inventory.gold = 100;
  save.inventory.party = [1];
  return save;
}

/** 写入一个完整工程目录，返回该目录 */
export function buildFixture(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'RPG_RT.ldb'), encodeDatabase(buildDatabase(), OPTS));
  fs.writeFileSync(path.join(dir, 'RPG_RT.lmt'), encodeTreeMap(buildTreeMap(), OPTS));
  fs.writeFileSync(path.join(dir, 'Map0001.lmu'), encodeMapUnit(buildMap(), OPTS));
  fs.writeFileSync(path.join(dir, 'Save01.lsd'), encodeSave(buildSave(), OPTS));
  // 素材：只需要存在，内容无关
  for (const [sub, file] of [
    ['Picture', 'Pic1.png'],
    ['Music', 'Bgm1.mid'],
    ['Sound', 'Se1.wav'],
    ['CharSet', 'Hero.png'],
    ['CharSet', 'People1.png'],
    ['CharSet', 'Boat.png'],
    ['CharSet', 'Ship.png'],
    ['CharSet', 'Airship.png'],
    ['FaceSet', 'Hero.png'],
    ['ChipSet', 'ChipSet.png'],
    ['Monster', 'Slime.png'],
    ['Title', 'Title.png'],
    ['GameOver', 'GameOver.png'],
    ['System', 'System.png'],
  ]) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
    fs.writeFileSync(path.join(dir, sub, file), '');
  }
  return dir;
}
