# 数据库条目 Database Items（RPG_RT.ldb）

> 每个字段的 chunk id、类型、默认值、枚举见 `data/db-schema.json`（65 个结构、1043 个字段）。本文件讲字段的含义、取值范围与相互引用。

## 0. 总览与铁律

`RPG_RT.ldb` 是游戏数据库，二进制 LCF 格式。用 rpgrt 解码后是一个 JSON 对象，顶层键（即记录集合）：

| JSON 键 | 记录类型 | 中文 | 编辑器 Tab | 引擎 |
|---|---|---|---|---|
| `actors` | Actor[] | 角色 | Actors | 通用 |
| `classes` | Class[] | 职业 | Classes | 仅 2k3 |
| `skills` | Skill[] | 技能 | Skills | 通用 |
| `items` | Item[] | 道具 | Items | 通用 |
| `enemies` | Enemy[] | 敌人 | Enemies | 通用 |
| `troops` | Troop[] | 敌群 | Troops | 通用 |
| `attributes` | Attribute[] | 属性/元素 | Elements | 通用 |
| `states` | State[] | 状态 | States | 通用 |
| `animations` | Animation[] | 战斗动画 | Animations | 通用 |
| `battleranimations` | BattlerAnimation[] | 战斗动画2(CBA) | Animations 2 | 仅 2k3 |
| `battlecommands` | BattleCommands | 战斗画面设置 | Battle Screen | 通用(2k3 扩展) |
| `terrains` | Terrain[] | 地形 | Terrain | 通用 |
| `chipsets` | Chipset[] | 图块组 | Tilesets | 通用 |
| `terms` | Terms | 用语 | Terms | 通用 |
| `system` | System | 系统 | System / System 2 | 通用 |
| `commonevents` | CommonEvent[] | 公共事件 | Common Events | 通用 |
| `switches` | Switch[] | 开关（名字） | — | 通用 |
| `variables` | Variable[] | 变量（名字） | — | 通用 |
| `version` | number | 数据库版本 | — | 1=转成 2k v1.61 |

**铁律：**
1. **id 稀疏、1-based**：每条记录有 `id` 字段（=编辑器里的编号）。数组下标 ≠ id（删除/留空会造成空洞）。引用一律用 id，不要用下标。`switches`/`variables` 的 id 即开关/变量编号。
2. **引擎判定**：`system.ldbId`（0=2k，2003=2k3）。兜底：存在 `classes`/`battleranimations` 非空 ⇒ 2k3。2k3 专有字段在 2k 文件里不存在，不要写入。
3. **字段名是 camelCase**：rpgrt JSON 用驼峰（`characterName`、`initialLevel`、`stateRanks`），对应 liblcf 的 snake_case（`character_name`…）。查 chunk id 用 `data/db-schema.json`。
4. **第一个状态固定是"死亡"**（`states[0]`，id=1）：HP 归零时强制施加，不可删除，只能改名字/颜色/移除条件。全员死亡=Game Over。
5. **改前先做字节往返基线**（见 SKILL.md 铁律），备份，码页不可表示字符必须报错。
6. **容量上限**：每类记录最多 9999 条（编辑器"Maximum Number"）。减少条数会删除多余记录；引用了被删 id 的地方会悬空。

**回答数据库问题的流程**：用 `node tools/lcf.mjs db <游戏> <表>` 列出记录 → 按 id/name 定位 → `get` 读字段。跨记录关系（如"某角色能装哪些武器"）需联合 `items` 的装备类型、`classes`、`system.equipmentSetting` 判断。详见 §19。

---

## 1. 角色 Actor（actors）

玩家可控制的角色。关键字段（camelCase）：

| 字段 | 含义 | 取值/默认 |
|---|---|---|
| `name` | 名字 | ≤12 字符 |
| `title` | 称号/昵称 | ≤12 字符，仅菜单显示，无属性效果 |
| `characterName` / `characterIndex` | 地图行走图素材名 / 图内索引 | 索引 0-based，一张 charset 含 8 个角色(2行×4列) |
| `transparent` | 行走图半透明 | bool |
| `faceName` / `faceIndex` | 脸图素材名 / 索引 | 脸图一张含 16 张脸（4×4），索引 = 行×4 + 列 |
| `initialLevel` / `finalLevel` | 初始/最大等级 | 1~99；默认 final 2k=50, 2k3=99 |
| `criticalHit` / `criticalHitChance` | 是否会心一击 / 概率 | chance=“每 N 次攻击 1 次”，默认 30(≈3.3%) |
| `twoWeapon` | 二刀流（双手武器，不能装盾） | bool |
| `lockEquipment` | 固定装备（不可卸） | bool |
| `autoBattle` | 自动战斗（玩家不可控） | bool |
| `superGuard` | 强防御（Defend 效果×2） | bool |
| `parameters` | 6 维成长曲线 | 对象 `{maxhp,maxsp,attack,defense,spirit,agility}`，每个是长度 50 的 number[]；**下标 0 是 1 级**，值是该级的绝对值（不是增量）。改某级：`ldb.actors[1].parameters.maxhp[4]` 改 5 级 MaxHP |
| `expBase` / `expInflation` / `expCorrection` | 经验曲线参数 | 默认 2k=30/30/0，2k3=300/300/0 |
| `initialEquipment` | 初始装备 | `{weaponId,shieldId,armorId,helmetId,accessoryId}`（道具 id，0=无） |
| `unarmedAnimation` | 空手攻击战斗动画 id | Ref<Animation>，默认 1 |
| `classId` | 职业 id（仅 2k3） | Ref<Class>，0=无 |
| `battleX` / `battleY` | 战斗画面位置（仅 2k3） | 默认 220/120 |
| `battlerAnimation` | CBA 战斗动画 id（仅 2k3） | Ref<BattlerAnimation> |
| `skills` | 升级学会的技能 | `Learning[]`，每项 `{level, skillId}` |
| `renameSkill` / `skillName` | 是否自定义技能名 / 名 | bool / string |
| `stateRanks` | 状态有效率 A~E | number[]，每元素 0~4 对应 A~E（索引=状态 id-1） |
| `attributeRanks` | 属性有效率 A~E | number[]，同上（索引=属性 id-1） |
| `battleCommands` | 战斗指令 id 列表（仅 2k3） | number[]，Ref<BattleCommand> |

**关系**：`classId`→职业（2k3 里职业决定成长/技能/状态率/属性率/战斗指令，角色可再覆盖）；`initialEquipment`/`skills.skillId`→道具/技能；`stateRanks`/`attributeRanks` 的索引对应 states/attributes 的 id-1，值 0~4=A~E，查 State/Attribute 的 a_rate~e_rate 得实际百分比。
**约束**：2k 没有职业，成长/技能直接写在角色上；2k3 若设了职业，角色的 parameters/skills 等通常由职业带出但可单独改。`equipmentSetting`（system）决定装备权限按角色还是按职业。

## 2. 职业 Class（classes，仅 2k3）

职业模板，字段与 Actor 高度重合：`name`、`twoWeapon/lockEquipment/autoBattle/superGuard`、`parameters`、`expBase/expInflation/expCorrection`、`battlerAnimation`、`skills`(Learning[])、`stateRanks`、`attributeRanks`、`battleCommands`。角色选职业后继承这些，再在角色页覆盖。最多 7 个战斗指令，最底固定"Change/列"。

## 3. 技能 Skill（skills）

| 字段 | 含义 | 取值 |
|---|---|---|
| `name` / `description` | 名(≤20字符)/说明 | string |
| `usingMessage1` / `usingMessage2` | 使用消息（2k） | string |
| `failureMessage` | 失败消息类型（2k） | int |
| `type` | 技能类别 | 0=Normal 普通,1=Teleport 传送,2=Escape 逃脱,3=Switch 开关,4=Subskill 子技能（对应 BattleCommand type=subskill 的自定义类别） |
| `spType` / `spPercent` / `spCost` | MP 消耗方式（2k3）/百分比/固定值 | spType 0=固定 cost,1=最大 MP 百分比；spCost 0~999 |
| `scope` | 作用范围 | 0=Single Enemy 单敌,1=All Enemies 全体敌,2=Self 自身,3=One Ally 单友,4=All Allies 全体友 |
| `switchId` | type=Switch 时置 ON 的开关 | Ref<Switch> |
| `animationId` | 战斗动画 | Ref<Animation> |
| `soundEffect` | 使用音效 | Sound{name,volume,tempo,balance} |
| `occasionField` / `occasionBattle` | 地图/战斗中可用 | bool |
| `physicalRate` / `magicalRate` | 物理/魔法影响度 | 0~10（越小受攻/智影响越小） |
| `variance` | 离散度 | 0~10，每级 ±5%，最大 ±50% |
| `power` | 基础效果值 | 0~999 |
| `hit` | 成功率 | 0~100%，默认 100 |
| `affectHp/affectSp/affectAttack/affectDefense/affectSpirit/affectAgility` | 效果作用于哪一维 | bool（敌范围=减益，友范围=增益） |
| `absorbDamage` | 吸收（仅 HP/MP，减掉的加给使用者） | bool |
| `ignoreDefense` | 无视防御 | bool |
| `stateEffects` | 可施加的状态 | boolean[]（索引=状态 id-1） |
| `attributeEffects` | 攻击属性/属性防御 | boolean[]（索引=属性 id-1） |
| `affectAttrDefence` | 降低/提升属性抗性 1 级 | bool（战斗内临时，±1 级封顶） |
| `reverseStateEffect` | 反转状态效果（2k3） | bool |
| `battlerAnimation` / `battlerAnimationData` | CBA（2k3） | Ref / BattlerAnimationItemSkill[]（每角色一套） |

**关系**：`stateEffects`/`attributeEffects` 索引→states/attributes；`animationId`→animations；`switchId`→switches。Teleport/Escape 型调用传送/逃脱菜单（目标由事件指令设定）。Subskill 型归入自定义战斗指令类别。
**约束**：物理属性技能需装备同属性武器才可用；伤害取武器+技能属性中波动最大者；属性倍率按类相乘。状态/属性抗性变化仅战斗内有效。

## 4. 道具 Item（items）

`type` 决定哪些字段有效（11 类）：

| type | 类别 | 说明 |
|---|---|---|
| 0 | Normal Goods 普通 | 无效果，事件用 |
| 1 | Weapon 武器 | 装武器槽 |
| 2 | Shield 盾 | 装盾槽 |
| 3 | Body/Armor 甲 | 装身体槽 |
| 4 | Head/Helmet 盔 | 装头槽 |
| 5 | Accessory 饰 | 装饰品槽 |
| 6 | Medicine 药 | 恢复 HP/MP |
| 7 | Book 书 | 教技能 |
| 8 | Seed/Material 种 | 改属性值 |
| 9 | Special 特殊 | 等同技能效果 |
| 10 | Switch 开关 | 置 ON 某开关 |

通用字段：`name`、`description`、`price`(0~999999，0=不可卖；卖价=半价)、`uses`(消耗次数 1~5 或无限)。

**装备类(1~5)**：`atkPoints1/defPoints1/spiPoints1/agiPoints1`(装备属性修正 -500~500)、`twoHanded`(双手武器)、`spCost`(每次普攻耗 MP 0~999)、`hit`(命中 0~100，默认 90)、`criticalHit`(会心加成 0~100)、`animationId`(攻击战斗动画)、特效 bool：`preemptive`(先制)、`dualAttack`(双击)、`attackAll`(攻击全体)、`ignoreEvasion`(无视闪避)、`preventCritical`(防会心)、`raiseEvasion`(提闪避)、`halfSpCost`(MP 减半)、`noTerrainDamage`(免地形伤害)、`cursed`(不可卸，2k3)。`actorSet`(可装角色 boolean[])、`classSet`(可装职业，2k3)、`stateSet`(附加/防止状态)、`attributeSet`(攻击属性/属性防御)、`stateChance`(状态触发率 0~100)、`reverseStateEffect`、`skillId`(作为道具使用时发动的技能)、`weaponAnimation`/`animationData`(CBA，2k3)、`rangedTrajectory`(0=straight 直线/1=return 回旋)、`rangedTarget`(0=single/1=center/2=simultaneous/3=sequential)。

**药类(6)**：`recoverHpRate`(最大 HP% 0~100)+`recoverHp`(固定 0~999)、`recoverSpRate`+`recoverSp`、`entireParty`(全体友)、`occasionField1`(仅菜单可用)、`koOnly`(仅对死者)、`stateSet`(治疗状态)、`actorSet`/`classSet`(可用者)。
**书类(7)**：`skillId`(学会的技能)。
**种类(8)**：`atkPoints2/defPoints2/spiPoints2/agiPoints2`(使用改属性 -50~50)、`maxHpPoints/maxSpPoints`。
**特殊类(9)**：`skillId`(发动技能)、`usingMessage`(使用消息 0=同普通/1=按技能)。
**开关类(10)**：`switchId`(置 ON)、`occasionField2`/`occasionBattle`(地图/战斗可用)。

**关系**：`skillId`→skills；`switchId`→switches；`animationId`→animations；`actorSet`/`classSet` 索引→actors/classes（装备/使用权限）；`stateSet`/`attributeSet` 索引→states/attributes。
**约束**：装备权限受 `system.equipmentSetting`（0=按角色 actorSet，1=按职业 classSet）控制。`uses` 对装备类无意义。

## 5. 敌人 Enemy（enemies）

| 字段 | 含义 | 取值 |
|---|---|---|
| `name` | 名（战斗开始消息显示） | string |
| `battlerName` / `battlerHue` | 战斗图素材名 / 色相 | hue 0~360 |
| `maxHp` / `maxSp` | 最大 HP/MP | HP 1~99999，MP 0~9999 |
| `attack/defense/spirit/agility` | 四维 | 1~999 |
| `transparent` | 战斗图透明 | bool |
| `levitate` | 飞行（显示偏高+上下浮动，无属性效果） | bool |
| `exp` / `gold` | 击败奖励经验/钱 | exp 0~9999999，gold 0~999999 |
| `dropId` / `dropProb` | 掉落道具 id / 概率 | Ref<Item>，prob 0~100%，默认 100 |
| `criticalHit` / `criticalHitChance` | 会心 / 每 N 次 1 次 | 默认 chance 30 |
| `miss` | 普攻命中降为 70%（原 90%） | bool |
| `stateRanks` / `attributeRanks` | 状态/属性有效率 A~E | number[] 0~4 |
| `actions` | 攻击模式 | EnemyAction[] |

**EnemyAction**（攻击模式项）：`kind`(0=basic 基本,1=skill 技能,2=transformation 变身)、`basic`(0=attack,1=dualAttack,2=defense,3=observe 观望,4=charge 蓄力,5=autodestruction 自爆,6=escape 逃跑,7=nothing)、`skillId`(kind=skill)、`enemyId`(kind=transformation 变成的敌人)、`conditionType`(0=always,1=switch,2=turn,3=actors,4=hp,5=sp,6=party_lvl,7=party_fatigue)、`conditionParam1/2`、`switchId`/`switchOn`/`switchOnId`/`switchOff`/`switchOffId`(条件/附带开关)、`rating`(优先级，默认 50)。
**约束**：无攻击模式则敌人战斗中什么都不做。变身需目标敌人在敌群中且设为"中途出现"(TroopMember.invisible)。

## 6. 敌群 Troop（troops）

敌人以"群"为单位出现。`name`(仅编辑用，不显示)、`members`(TroopMember[]：`{enemyId,x,y,invisible}`，最多 8 个；invisible=中途出现，需战斗事件"Enemy Transform"召出)、`autoAlignment`(自动排列，2k3)、`terrainSet`(可出现地形 boolean[]，索引=地形 id-1)、`appearRandomly`(随机敌群，2k3，名标(R))、`pages`(TroopPage[] 战斗事件)。

**TroopPage**：`condition`(TroopPageCondition) + `eventCommands`(EventCommand[]，战斗事件指令)。
**TroopPageCondition**：`flags`{switchA,switchB,variable,turn,fatigue,enemyHp,actorHp,turnEnemy,turnActor,commandActor} + `switchAId/switchBId`、`variableId/variableValue`、`turnA/turnB`(每 N 回合)、`fatigueMin/Max`(队伍疲劳%)、`enemyId/enemyHpMin/Max`(某敌 HP%)、`actorId/actorHpMin/Max`(某角色 HP%)、`turnEnemyId/turnEnemyA/B`、`turnActorId/turnActorA/B`、`commandActorId/commandId`(某角色选某战斗指令时，2k3)。
**约束**：战斗事件用战斗专用指令（13xxx/1005-1007 等，见 events 模块）。条件 flags 决定哪些子条件生效。

## 7. 属性/元素 Attribute（attributes，编辑器 Elements）

`name`、`type`(0=physical 物理,1=magical 魔法)、`aRate/bRate/cRate/dRate/eRate`(A~E 伤害倍率%，默认 300/200/100/50/0，范围 -9999~99999)。
**语义**：角色/敌人的 attributeRanks 选 A~E，对应这里的倍率。负值=吸收（受击回 HP）。倍率按类相乘（武器属性×技能属性）。物理属性技能需同属性武器。A~E 应递减设置。

## 8. 状态 State（states）

| 字段 | 含义 | 取值 |
|---|---|---|
| `name` | 名 | string |
| `type` | 移除条件 | 0=ends 战斗结束消失,1=persists 持续直到治愈 |
| `color` | 施加时文字颜色 | int（依系统图文字色） |
| `priority` | 优先级 | 1~100，默认 50；多状态取最高显示，相差≤10 的自动治愈 |
| `restriction` | 行动限制 | 0=normal 无,1=do_nothing 不能动,2=attack_enemy 只普攻敌,3=attack_ally 只普攻友 |
| `aRate~eRate` | A~E 发生率% | 默认 100/80/60/30/0，应递减 |
| `holdTurn` / `autoReleaseProb` | 自然恢复回合数 / 之后每回合恢复率 | 0~999 / 0~100% |
| `releaseByDamage` | 受物理攻击恢复率 | 0~100% |
| `affectType` | 属性影响方式（2k3） | 0=half 减半,1=double 加倍,2=nothing |
| `affectAttack/affectDefense/affectSpirit/affectAgility` | 影响哪四维 | bool |
| `reduceHitRatio` | 命中修正 | 0~100%，默认 100 |
| `avoidAttacks` | 100% 闪避普攻（2k3） | bool |
| `reflectMagic` | 反射魔法（2k3） | bool |
| `cursed` | 固定装备（2k3） | bool |
| `battlerAnimationId` | 状态 CBA 动画（2k3） | Ref，默认 100(Status pose) |
| `restrictSkill`/`restrictSkillLevel` | 禁用物理率≥N 的技能 | bool/int |
| `restrictMagic`/`restrictMagicLevel` | 禁用魔法率≥N 的技能 | bool/int |
| `hpChangeType`/`spChangeType` | 战斗每回合 HP/MP 增减 | 0=lose,1=gain,2=nothing |
| `hpChangeMax`/`hpChangeVal` | 每回合 HP% / 固定值 | 0~100 / 0~999 |
| `hpChangeMapSteps`/`hpChangeMapVal` | 地图每 N 步 HP 变化（仅 persists） | 0~100 步 / 0~999 |
| `spChange*` | MP 同上 | |
| `messageActor/messageEnemy/messageAlready/messageAffected/messageRecovery` | 施加/已存在/恢复消息 | string |

**约束**：`states[0]`(id=1)=死亡，固定不可删，HP=0 强制施加，只能事件/药/技能复活。自然恢复对死亡无效。

## 9. 战斗动画 Animation（animations）

`name`(编辑用)、`animationName`(素材名，Battle=96×96 格 / Battle2=128×128 格)、`large`(true=Battle2 大图)、`scope`(0=target 单体,1=screen 全屏)、`position`(0=up 头,1=middle 中,2=down 脚，仅单体)、`frames`(AnimationFrame[]，最多 500 帧)、`timings`(AnimationTiming[] SE/闪光时机)。
**AnimationFrame**：`cells`(AnimationCellData[]：`{valid,cellId,x,y,zoom,toneRed/Green/Blue/Gray,transparency}`，cellId=素材格号 1-based)。
**AnimationTiming**：`frame`(第几帧)、`se`(Sound)、`flashScope`(0=nothing,1=target,2=screen)、`flashRed/Green/Blue/Power`(0~31)、`screenShake`(0/1/2)。
**用途**：技能/武器/空手攻击/状态/事件指令 ShowBattleAnimation 都引用 animation id。

## 10. 战斗动画2 / CBA BattlerAnimation（battleranimations，仅 2k3）

侧视战斗的角色动画。`name`、`speed`(20=slow,14=medium,8=fast)、`poses`(BattlerAnimationPose[] 姿势)、`weapons`(BattlerAnimationWeapon[] 武器动画)。
**Pose**（12 个基本姿势，id 1~12 固定）：1=Idle 待机,2=RightAttack 右攻,3=LeftAttack 左攻,4=Skill 技能,5=Dead 死亡,6=Damage 受伤,7=Dazed/Status 状态,8=Defend 防御,9=WalkLeft 左走,10=WalkRight 右走,11=Victory 胜利,12=Item 道具。`BattlerAnimationPose`{name,battlerName,battlerIndex,animationType(0=character,1=battle),battleAnimationId}。
**Weapon**：`BattlerAnimationWeapon`{name,weaponName,weaponIndex}，每角色 4 页×8=32 个。
**ItemSkill**（技能/道具的 CBA 设置，存于 skill/item.animationData）：`type`(0=weapon,1=battle)、`weaponAnimationId`、`movement`(0=none,1=step 前进,2=jump 跳,3=move 移到敌前)、`afterImage`(0=none,1=add 残影)、`attacks`(挥击次数 1~3)、`ranged`(远程)、`rangedAnimationId`、`rangedSpeed`(0=fast,1=medium,2=slow)、`battleAnimationId`、`pose`(Ref<Pose>，默认 3)。

## 11. 战斗画面 BattleCommands（battlecommands）

`placement`(0=manual 手动,1=automatic 自动排列)、`row`(0=front,1=back 默认列)、`battleType`(0=traditional A 型,1=alternative B 型,2=gauge C 型)、`windowSize`(0=large,1=small)、`transparency`(0=opaque,1=transparent)、`commands`(BattleCommand[]：`{name,type}`，type 0=attack,1=skill,2=subskill,3=defense,4=item,5=escape,6=special 事件用)、`deathHandler`(2k3 全灭处理)、`deathEvent`(Ref<CommonEvent>)、`deathTeleport`/`deathTeleportId/X/Y/Face`(全灭传送)。
**约束**：每角色最多 7 指令，最底固定"列/Change"；attack 应置于顶部，否则双方 MP 耗尽时可能无法行动。special 型指令本身无效果，需战斗事件检测处理（如"偷窃"）。`deathHandlerUnused`/`unusedDisplayNormalParameters` 是编辑器残留，无运行时效果。

## 12. 地形 Terrain（terrains）

地图图块的地形属性。`name`、`damage`(踏入时的 HP 变化 -10~10，正=伤害，负=恢复)、`encounterRate`(遇敌率修正 0~500%，默认 100)、`backgroundName`(战斗背景素材)、`boatPass/shipPass/airshipPass`(载具通行)、`airshipLand`(飞空艇可降落)、`bushDepth`(0=normal,1=third 1/3,2=half 半透明,3=full 全透明，角色的涉水/穿林效果)、`footstep`(脚步声 Sound，2k3)、`backgroundType`(0=background 滚动背景,1=frame 帧，2k3)、`backgroundAName/...Scrollh/Scrollv/Speed`(2k3 双层背景)、`specialFlags`{backParty,backEnemies,lateralParty,lateralEnemies}+`specialBackParty/...`(2k3 特殊战斗队形率)、`gridLocation/gridTopY/gridElongation/gridInclination`(2k3 战斗网格)。
**关系**：Chipset.terrainData 把每个图块映射到地形 id；Troop.terrainSet 决定敌群可出现地形；地图战斗背景"Terrain Based"时用这里的 backgroundName。

## 13. 图块组 Chipset（chipsets，编辑器 Tilesets）

`name`、`chipsetName`(图块素材名)、`terrainData`(number[162]，每图块→地形 id，默认全 1)、`passableDataLower`(number[162]，下层通行位标志，默认 15)、`passableDataUpper`(number[144]，上层通行，默认[31]+[15]*143)、`animationType`(0=reciprocating 往复 1-2-3-2,1=cyclic 循环 1-2-3，水面动画)、`animationSpeed`(0=fast,1=slow)。
**几何**：图块素材 16×16 格。下层 162 块（含 autotile），上层 144 块。通行位标志：bit0=下,bit1=左,bit2=右,bit3=上（15=四向通行）；上层另有 counter(柜台)位。详见 maps 模块。
**约束**：terrainData/passableData 数组长度固定（162/162/144），索引=图块号。改图块素材需同步这些数组。

## 14. 用语 Terms（terms）

全部游戏内固定文案（战斗消息、商店/旅馆用语、菜单命令名、属性名等），约 150 个 string 字段。翻译时这里是重点。关键组：
- 战斗：`encounter`(遭遇)、`victory`/`defeat`、`expReceived`、`goldRecievedA/B`、`itemRecieved`、`attacking`、`enemyCritical`/`actorCritical`、`defending`、`observing`、`focus`、`autodestruction`、`enemyEscape`/`enemyTransform`、`enemyDamaged`/`enemyUndamaged`、`actorDamaged`/`actorUndamaged`、`skillFailureA/B/C`、`dodge`、`useItem`、`hpRecovery`、`parameterIncrease/Decrease`、`enemyHpAbsorbed`/`actorHpAbsorbed`、`resistanceIncrease/Decrease`、`levelUp`、`skillLearned`、`battleStart`/`miss`(2k3)。
- 商店 3 套：`shopGreeting1/2/3`、`shopBuy1..`、`shopSell1..` 等。
- 旅馆 2 套：`innAGreeting1/2/3`、`innAAccept/Cancel`、`innB...`。
- 菜单/系统：`commandAttack/Defend/Item/Skill`、`menuEquipment/Save/Quit`、`newGame/loadGame/exitGame`、`level/healthPoints/spiritPoints/normalStatus`、`expShort/lvlShort/hpShort/spShort`、`attack/defense/spirit/agility`、`weapon/shield/armor/helmet/accessory`、`gold`、`yes/no`、`saveGameMessage/loadGameMessage/file`。
**约束**：部分消息含控制码/占位（如 `%s`、`\n[1]`），翻译时保留。`expShort` 等是 2 字符缩写。

## 15. 系统 System（system）

全局设置。关键：
- **引擎**：`ldbId`(0=2k,2003=2k3)。
- **载具**：`boatName/shipName/airshipName`(素材)+`boatIndex/shipIndex/airshipIndex`。
- **画面**：`titleName`(标题图)、`gameoverName`(GameOver 图)、`systemName`(系统图/窗口)、`system2Name`(2k3 战斗 UI 皮肤)、`showFrame`/`frameName`(2k3 屏幕边框)、`showTitle`(2k3 v1.11+，false=跳过标题直接开局)。
- **初始队伍**：`party`(number[]，角色 id，默认[1])。
- **菜单命令**：`menuCommands`(number[]，2k3，最多 8 自定义+固定"To Title")。
- **音乐**：`titleMusic/battleMusic/battleEndMusic/innMusic/boatMusic/shipMusic/airshipMusic/gameoverMusic`(Music{name,fadein,volume,tempo,balance})。
- **音效**：`cursorSe/decisionSe/cancelSe/buzzerSe/battleSe/escapeSe/enemyAttackSe/enemyDamagedSe/actorDamagedSe/dodgeSe/enemyDeathSe/itemSe`(Sound)。
- **转场**：`transitionOut/transitionIn`(传送)、`battleStartFadeout/Fadein`、`battleEndFadeout/Fadein`(枚举见 §18 FadeOut/FadeIn，0~21)。
- **窗口**：`messageStretch`(0=stretch 拉伸,1=tiled 平铺)、`fontId`(0=gothic,1=mincho)。
- **装备权限**：`equipmentSetting`(0=actor 按角色,1=class 按职业，2k3 全局)。
- **战斗测试**：`battletestBackground/Data/Terrain/Formation/Condition`(编辑器用)。
- `saveCount`(存档次数)。
**约束**：`showTitle=false` 时 ReturntoTitleScreen/F12 直接开新游戏。战斗 A 型窗口强制不透明（忽略 transparency）。

## 16. 公共事件 CommonEvent（commonevents）

跨地图全局事件。`name`、`trigger`(3=automatic 自动,4=parallel 并行,5=call 调用；Maniac 扩展 6/7)、`switchFlag`(是否受开关控制)、`switchId`(条件开关)、`eventCommands`(EventCommand[])。
**语义**：automatic=条件满足时自动执行一次；parallel=每帧并行执行；call=被 `1005 呼叫公共事件` 调用。6/7 是 Maniac 的战斗开始/战斗并行触发器。战斗中 `1005` 只有 2k3 引擎执行（2k 下是空操作）。
**关系**：`switchId`→switches；事件指令见 events 模块。

## 17. 开关 Switch / 变量 Variable（switches / variables）

**只有名字**：`{id, name}`。开关/变量的**值不在 ldb**：
- 运行时值在存档 `SaveSystem.switches`(boolean[]) / `variables`(number[])（见 savedata 模块）。
- 新游戏时开关全 OFF、变量全 0。
- ldb 里只定义编号+名字（编辑器供事件引用）。
**改名字**：直接改 `switches[i].name`/`variables[i].name`（按 id 定位）。**改值**：改存档，或在游戏里用事件指令 ControlSwitches(10210)/ControlVars(10220)。
**约束**：id 即编号，1-based，稀疏。名字长度有限制。变量默认范围 -999999~999999（EasyRPG 可调）。

## 18. 枚举速查（完整见 data/db-schema.json / rpgrt 导出）

- **Item.type**：0 普通/1 武器/2 盾/3 甲/4 盔/5 饰/6 药/7 书/8 种/9 特殊/10 开关。
- **Skill.type**：0 普通/1 传送/2 逃脱/3 开关/4 子技能。**Skill.scope**：0 单敌/1 全敌/2 自身/3 单友/4 全友。**Skill.spType**：0 固定/1 百分比。
- **State.type**：0 战斗结束/1 持续。**State.restriction**：0 无/1 不能动/2 攻敌/3 攻友。**State.affectType**：0 减半/1 加倍/2 无。**State.hpChangeType**：0 减/1 增/2 无。
- **Attribute.type**：0 物理/1 魔法。
- **EnemyAction.kind**：0 基本/1 技能/2 变身。**basic**：0 攻/1 双击/2 防/3 观望/4 蓄力/5 自爆/6 逃/7 无。**conditionType**：0 总是/1 开关/2 回合/3 角色/4 HP/5 SP/6 队伍等级/7 疲劳。
- **CommonEvent.trigger**：3 自动/4 并行/5 调用。
- **BattleCommand.type**：0 攻/1 技能/2 子技能/3 防/4 道具/5 逃/6 特殊。**BattleCommands.battleType**：0 A 型/1 B 型/2 C 型(gauge)。
- **Chipset.animationType**：0 往复/1 循环。**Terrain.bushDepth**：0 正常/1 三分之一/2 半/3 全。
- **System.fontId**：0 gothic/1 mincho。**messageStretch**：0 拉伸/1 平铺。**equipmentSetting**：0 角色/1 职业。
- **FadeOut/FadeIn**（转场，0~21）：0 默认/1 淡出(入)/2 块消失(重组)/3 下擦/4 上擦/5 百叶/6 竖百叶/7 横百叶/8 缩方/9 扩方/10~13 屏移/14 竖分/15 横分/16 四分/17 缩放/18 马赛克/19 波动/20 瞬间/21 无。
- **Animation.scope**：0 单体/1 全屏。**position**：0 头/1 中/2 脚。**AnimationTiming.flashScope/screenShake**：0 无/1 目标/2 全屏。
- **BattlerAnimation.speed**：20 慢/14 中/8 快。**ItemSkill.movement**：0 不动/1 迈步/2 跳/3 移到敌前。**rangedSpeed**：0 快/1 中/2 慢。

## 19. 字段间关系

**引用图**（→ 表示"引用 id"）：
- Actor.classId→Class；Actor.initialEquipment→Item；Actor.skills.skillId→Skill；Actor.unarmedAnimation→Animation；Actor.battlerAnimation→BattlerAnimation。
- Skill.animationId→Animation；Skill.switchId→Switch；Skill.stateEffects[i]→State(id=i+1)；Skill.attributeEffects[i]→Attribute。
- Item.skillId→Skill；Item.switchId→Switch；Item.animationId→Animation；Item.actorSet[i]→Actor；Item.classSet[i]→Class；Item.stateSet/attributeSet→State/Attribute。
- Enemy.dropId→Item；Enemy.actions.skillId→Skill；Enemy.actions.enemyId→Enemy。
- Troop.members.enemyId→Enemy；Troop.terrainSet[i]→Terrain；Troop.pages→战斗事件。
- Chipset.terrainData[i]→Terrain；Map.chipsetId→Chipset（见 maps）。
- CommonEvent.switchId→Switch；BattleCommands.deathEvent→CommonEvent。
- State/Attribute 的 A~E 率被 Actor/Enemy/Skill/Item 的 ranks 引用。

**修改约束**：改 id 引用时确保目标存在；改 type 后清理无效字段；2k 文件勿写 2k3 字段；改名字须确认码页可表示；改前先字节往返基线+备份。
