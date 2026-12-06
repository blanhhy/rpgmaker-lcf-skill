/**
 * assets.mjs —— 素材引用收集与统计
 *
 * RM2k/2k3 的素材引用分散在 ldb、lmt、每张 lmu 与事件指令里，且**只存不带扩展名的 basename**。
 * 这里把「谁引用了什么」全部摊平成 {category, name, from[]} 列表，
 * 再与工程实际目录（以及 RTP 目录）比对，得出 已用/未用/缺失/RTP 四类。
 */
import fs from 'node:fs';
import { isKnownRtp } from './rtp.mjs';
import path from 'node:path';

/** 素材分类 → 相对工程根的子目录名（RM2k 与 RM2k3 同名） */
export const CATEGORIES = {
  backdrop: 'Backdrop',
  battle: 'Battle',
  battle2: 'Battle2',
  battlecharset: 'BattleCharSet',
  battleweapon: 'BattleWeapon',
  charset: 'CharSet',
  chipset: 'ChipSet',
  faceset: 'FaceSet',
  frame: 'Frame',
  gameover: 'GameOver',
  monster: 'Monster',
  music: 'Music',
  panorama: 'Panorama',
  picture: 'Picture',
  sound: 'Sound',
  system: 'System',
  system2: 'System2',
  title: 'Title',
  movie: 'Movie',
};

/** 扩展名（用于扫描目录；同一分类可能有多种） */
const EXTS = ['.png', '.bmp', '.gif', '.jpg', '.jpeg', '.xyz', '.wav', '.mp3', '.mid', '.midi', '.ogg', '.avi', '.mpg', '.bik', '.mpeg'];

/** string 字段是素材文件名的指令 → 素材分类 */
const COMMAND_CATEGORY = {
  10130: 'faceset', // 显示脸图
  10630: 'charset', // 更改角色图像
  10640: 'faceset', // 更改角色脸图
  10650: 'charset', // 更改交通工具图像
  10660: 'music', // 更改系统BGM
  10670: 'sound', // 更改系统SE
  10680: 'system', // 更改系统图像
  10710: 'backdrop', // 敌人出现（战斗背景）
  11110: 'picture', // 显示图片
  11120: 'picture', // 移动图片
  11510: 'music', // 播放BGM
  11550: 'sound', // 播放SE
  11560: 'movie', // 播放影片
  11720: 'panorama', // 更改远景图
  13210: 'backdrop', // 更改战斗背景
};

export function listAssets(gameDir, category) {
  const dir = path.join(gameDir, CATEGORIES[category] ?? category);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && EXTS.includes(path.extname(d.name).toLowerCase()))
    .map((d) => path.basename(d.name, path.extname(d.name)));
}

/** 收集工程里所有素材引用。lmt 可省略，省略时不计地图属性里的音乐与战斗背景。 */
export function collectRefs(db, maps, lmt = null) {
  const out = [];
  const add = (category, name, from) => {
    if (!name || typeof name !== 'string') return;
    if (/^\(off\)$/i.test(name.trim())) return; // 特殊值：停止播放，不是文件
    // 引擎里存的是 basename，可能带路径分隔符（少数工具写坏），统一取最后一段
    const clean = name.replace(/\\/g, '/').split('/').pop().trim();
    if (!clean) return;
    out.push({ category, name: clean, from });
  };
  const addMusic = (m, from) => { if (m && m.name) add('music', m.name, from); };
  const addSound = (s, from) => { if (s && s.name) add('sound', s.name, from); };
  const addCommands = (list, where) => {
    for (const c of list ?? []) {
      const cat = COMMAND_CATEGORY[c.code];
      if (cat) add(cat, c.string, `${where} ${c.code}`);
    }
  };

  for (const a of db.actors ?? []) {
    add('charset', a.characterName, `角色 ${a.id}「${a.name}」行走图`);
    add('faceset', a.faceName, `角色 ${a.id}「${a.name}」脸图`);
  }
  for (const e of db.enemies ?? []) add('monster', e.battlerName, `敌人 ${e.id}「${e.name}」战斗图`);
  for (const c of db.chipsets ?? []) add('chipset', c.chipsetName, `图块组 ${c.id}「${c.name}」`);
  for (const t of db.terrains ?? []) {
    add('backdrop', t.backgroundName, `地形 ${t.id}「${t.name}」背景`);
    add('backdrop', t.backgroundAName, `地形 ${t.id} 背景 A`);
    add('backdrop', t.backgroundBName, `地形 ${t.id} 背景 B`);
    addSound(t.footstep, `地形 ${t.id} 脚步声`);
  }
  // 动画图：2k 在 Battle/，2k3 的大型动画（128×128 格）在 Battle2/
  for (const an of db.animations ?? []) add('battle', an.animationName, `动画 ${an.id}「${an.name}」`);
  for (const ba of db.battleranimations ?? []) {
    for (const p of ba.poses ?? []) add('battlecharset', p.battlerName, `战斗动画 ${ba.id} 姿势 ${p.id}`);
    for (const w of ba.weapons ?? []) add('battleweapon', w.weaponName, `战斗动画 ${ba.id} 武器 ${w.id}`);
  }

  const sys = db.system ?? {};
  add('title', sys.titleName, '系统 标题画面');
  add('gameover', sys.gameoverName, '系统 Game Over 画面');
  add('system', sys.systemName, '系统 窗口皮肤');
  add('system2', sys.system2Name, '系统 战斗窗口皮肤');
  add('frame', sys.frameName, '系统 战斗边框');
  add('backdrop', sys.battletestBackground, '系统 战斗测试背景');
  add('charset', sys.boatName, '系统 小船图像');
  add('charset', sys.shipName, '系统 大船图像');
  add('charset', sys.airshipName, '系统 飞空艇图像');
  for (const k of ['titleMusic', 'battleMusic', 'battleEndMusic', 'innMusic', 'boatMusic', 'shipMusic', 'airshipMusic', 'gameoverMusic']) {
    addMusic(sys[k], `系统 ${k}`);
  }
  for (const k of ['cursorSe', 'decisionSe', 'cancelSe', 'buzzerSe', 'battleSe', 'escapeSe', 'enemyAttackSe', 'enemyDamagedSe', 'actorDamagedSe', 'dodgeSe', 'enemyDeathSe', 'itemSe']) {
    addSound(sys[k], `系统 ${k}`);
  }

  for (const ce of db.commonevents ?? []) {
    addCommands(ce.eventCommands, `公共事件 ${ce.id}「${ce.name}」`);
  }

  for (const [id, m] of maps) {
    add('panorama', m.parallaxName, `地图 ${id} 远景图`);
    for (const ev of m.events ?? []) {
      for (const pg of ev.pages ?? []) {
        if (pg.characterName) add('charset', pg.characterName, `地图 ${id} 事件 ${ev.id} 页 ${pg.id} 行走图`);
        addCommands(pg.eventCommands, `地图 ${id} 事件 ${ev.id} 页 ${pg.id}`);
      }
    }
  }

  // 地图属性（RPG_RT.lmt）：地图自己的 BGM 与战斗背景
  for (const mi of lmt?.maps ?? []) {
    if (!mi.id) continue; // id 0 是树根占位项
    addMusic(mi.music, `地图 ${mi.id} 地图音乐`);
    add('backdrop', mi.backgroundName, `地图 ${mi.id} 战斗背景`);
  }
  return out;
}

/** 归类：used / unused / missing / rtp */
export function analyze(gameDir, db, maps, rtpDirs = [], engine = '2k', lmt = null) {
  const refs = collectRefs(db, maps, lmt);
  const byCat = new Map();
  for (const r of refs) {
    if (!byCat.has(r.category)) byCat.set(r.category, new Map());
    const m = byCat.get(r.category);
    if (!m.has(r.name)) m.set(r.name, []);
    m.get(r.name).push(r.from);
  }
  const report = {};
  for (const cat of Object.keys(CATEGORIES)) {
    // Windows 文件系统与 RM 运行时都不区分大小写，素材名一律按小写匹配
    const presentFiles = listAssets(gameDir, cat);
    const present = new Set(presentFiles.map((n) => n.toLowerCase()));
    const diskRtp = new Set();
    for (const d of rtpDirs) for (const n of listAssets(d, cat)) diskRtp.add(n.toLowerCase());
    // 2k3 的大型动画（128×128 格）放在 Battle2/，而动画记录本身没有区分，两个目录都算
    const altCats = engine === '2k3' && cat === 'battle' ? ['battle2'] : [];
    for (const alt of altCats) {
      for (const n of listAssets(gameDir, alt)) present.add(n.toLowerCase());
      for (const d of rtpDirs) for (const n of listAssets(d, alt)) diskRtp.add(n.toLowerCase());
    }

    // 是否 RTP：磁盘上真的有，或文件名在 RTP 清单/多语言对照表里（无需安装 RTP）
    const isRtp = (n) => diskRtp.has(n) || isKnownRtp(n, cat, engine);

    const used = byCat.get(cat) ?? new Map();
    const usedNames = [...used.keys()];
    const low = (n) => n.toLowerCase();
    const missing = usedNames.filter((n) => !present.has(low(n)) && !isRtp(low(n)));
    const fromRtp = usedNames.filter((n) => !present.has(low(n)) && isRtp(low(n)));
    const usedLower = new Set(usedNames.map(low));
    report[cat] = {
      目录: CATEGORIES[cat],
      实际文件数: presentFiles.length,
      被引用数: usedNames.length,
      缺失: missing,
      来自RTP: fromRtp,
      未使用: presentFiles.filter((n) => !usedLower.has(low(n))),
      引用来源: Object.fromEntries(usedNames.map((n) => [n, used.get(n)])),
    };
  }
  return report;
}
