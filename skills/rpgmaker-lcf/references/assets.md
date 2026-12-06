# 素材

## 1. 分类与目录

RM2k/2k3 的素材按类型放在工程根目录下的固定子目录里（RTP 也一样）。
**LCF 里只存不带扩展名的 basename**，扩展名是未定义的，由运行时决定。

| 分类 | 目录 | 内容 | 典型扩展名 |
|---|---|---|---|
| backdrop | `Backdrop` | 战斗背景 | png/bmp |
| battle | `Battle` | 动画帧图（2k 的 96×96 格） | png/bmp |
| battle2 | `Battle2` | 2k3 大型动画帧图（128×128 格） | png/bmp |
| battlecharset | `BattleCharSet` | 2k3 战斗角色姿势图 | png |
| battleweapon | `BattleWeapon` | 2k3 战斗武器图 | png |
| charset | `CharSet` | 行走图（一张 8 个角色，2 行 × 4 列） | png/bmp |
| chipset | `ChipSet` | 图块组 | png/bmp |
| faceset | `FaceSet` | 脸图（一张 16 张脸，4 × 4） | png/bmp |
| frame | `Frame` | 战斗界面边框 | png/bmp |
| gameover | `GameOver` | Game Over 画面 | png/bmp |
| monster | `Monster` | 敌人战斗图 | png/bmp |
| music | `Music` | BGM | mid/mp3/wav/ogg |
| panorama | `Panorama` | 远景图 | png/bmp |
| picture | `Picture` | 事件用图片 | png/bmp |
| sound | `Sound` | 音效 | wav/mp3/ogg |
| system | `System` | 窗口皮肤（System graphic） | png/bmp |
| system2 | `System2` | 2k3 战斗窗口皮肤 | png/bmp |
| title | `Title` | 标题画面 | png/bmp |
| movie | `Movie` | 2k3 影片 | avi/mpg |

## 2. 引用来源全表

素材名有两个来源：数据库/地图字段，以及事件指令的 `string` 字段。下表按素材类列全，同一类里字段与指令都要查。

| 素材类 | 引用来源 |
|---|---|
| charset | `Actor.characterName`、`System.boatName`/`shipName`/`airshipName`、`EventPage.characterName`、`10630` 更改角色图像、`10650` 更改交通工具图像 |
| faceset | `Actor.faceName`、`10130` 显示脸图、`10640` 更改角色脸图 |
| monster | `Enemy.battlerName` |
| chipset | `Chipset.chipsetName` |
| backdrop | `Terrain.backgroundName`、`Terrain.backgroundAName`/`backgroundBName`、`MapInfo.backgroundName`（地图战斗背景）、`System.battletestBackground`、`10710` 敌人出现、`13210` 更改战斗背景 |
| battle | `Animation.animationName` |
| battle2 | 同上，但 2k3 的大型动画（128×128 格）文件在 `Battle2` |
| battlecharset | `BattlerAnimationPose.battlerName` |
| battleweapon | `BattlerAnimationWeapon.weaponName` |
| frame | `System.frameName`（2k3 战斗边框） |
| title | `System.titleName` |
| gameover | `System.gameoverName` |
| system | `System.systemName`、`10680` 更改系统图像 |
| system2 | `System.system2Name` |
| music | `System.titleMusic`/`battleMusic`/`battleEndMusic`/`innMusic`/`boatMusic`/`shipMusic`/`airshipMusic`/`gameoverMusic`、`MapInfo.music`（地图 BGM）、`11510` 播放BGM、`10660` 更改系统BGM |
| sound | `System.cursorSe`/`decisionSe`/`cancelSe`/`buzzerSe`/`battleSe`/`escapeSe`/`enemyAttackSe`/`enemyDamagedSe`/`actorDamagedSe`/`dodgeSe`/`enemyDeathSe`/`itemSe`、`Terrain.footstep`（2k3 脚步声）、`11550` 播放SE、`10670` 更改系统SE |
| panorama | `Map.parallaxName`、`11720` 更改远景图 |
| picture | `11110` 显示图片、`11120` 移动图片 |
| movie | `11560` 播放影片 |

事件指令里的文件名统一在 `EventCommand.string` 字段，与 `parameters` 无关。扫一遍全部 `commonevents[].eventCommands` 与每张地图每个事件页的 `eventCommands` 才算完整。

## 3. RTP

RTP（Run Time Package）是官方素材包，安装在系统目录而不是工程里。工程引用 RTP 素材时，磁盘上找不到对应文件是**正常**的。

- 判断「缺失」必须先排除 RTP 命中
- RTP 目录随语言版本不同，同一素材可能叫 `CharSet\勇者.png` 也可能叫 `CharSet\Hero.png`——**文件名是本地化的**
- 2k 与 2k3 的 RTP 不同（2k3 多了 Battle2/BattleCharSet/BattleWeapon/System2/Movie）
- 素材名匹配**不区分大小写**（Windows 文件系统与 RM 运行时都如此）：`backdrop/desert` 和 RTP 里的 `Desert.bmp` 是同一个文件

工具会自动在常见位置找 RTP（工程同级或上级的 `RTP/`、Steam 安装目录），找到时输出首行会打印 `RTP: ...`。位置不标准时用 `--rtp` 指定，可用分号分隔多个目录。

**判断「这是不是 RTP 素材」不需要安装 RTP。** 工具内置了 RTP 文件名清单（`data/rtp-files.json`）和各语言版本的名字对照表（`data/rtp-mapping.json`，一行是同一个素材在日/英/繁中/韩等版本下的名字），所以即使本机没装 RTP，引用的名字只要在清单里就会归为「来自RTP」，不会算作缺失。首行显示「本机未安装」只影响需要读取素材文件的场景（如导出、替换），不影响统计。

## 4. 用工具统计

```bash
node tools/lcf.mjs assets "游戏目录"                     # 汇总
node tools/lcf.mjs assets "游戏目录" --verbose           # 列出每个文件与引用来源
node tools/lcf.mjs assets "游戏目录" --rtp "<RTP 目录>"  # 排除 RTP
node tools/lcf.mjs assets "游戏目录" --json              # 机器可读
```

输出每类四项：

- **实际文件数**：磁盘上有多少
- **被引用数**：被数据库或事件引用了多少个
- **缺失**：引用了但既不在工程也不在 RTP
- **未使用**：在工程里但没被引用
- **来自RTP**：引用了但只存在于 RTP

「未使用」不代表可以删除：可能为后续内容预留，也可能由脚本动态拼接文件名（`ShowPicture` 支持用变量替换文件名末几位，那种引用静态扫不出来）。

## 6. 修改素材引用

素材引用就是普通字符串字段，用 `set` 改：

```bash
node tools/lcf.mjs set "游戏目录" "ldb.actors[1].characterName" '"新行走图"'
node tools/lcf.mjs set "游戏目录" "lmu:1.events[3].pages[0].characterName" '"新图"'
```

- **不要带扩展名**，LCF 里存的是 basename
- 引用名解码后要与磁盘文件名一致（见 `references/encoding.md` 第 6 节）
- 改完用 `assets` 复查有没有变成「缺失」
- 重命名磁盘文件时，所有引用都要同步改——这是最容易漏的批量操作

## 7. 素材格式细节

- **行走图**：一张图 8 个角色，4 列 × 2 行，288×256。每帧 24×32，每个角色 4 方向 × 3 帧 = 12 格
- **脸图**：一张图 16 张脸，4 × 4，192×192，每张 48×48，索引 = 行×4 + 列
- **图块组**：480×256，30 列 × 16 行个 16×16 图块，分 A~F 六个区
- **动画帧图**：2k 是 96×96 一格、5 列；2k3 是 128×128 一格、5 列
- **战斗背景**：320×160，单图
- **战斗角色图**（2k3）：每角色 4 页 × 8 姿势
- **远景**：80~640 × 80~480，单图
- **图片**：最大 640×480
- **System 图**：160×80
- 引擎按文件名找图，**大小写敏感取决于文件系统**（Windows 不敏感，Linux/Wine 敏感）

## 8. 未定义行为

以下是有关素材的典型未定义行为，通常情况下**不推荐使用**，但依赖特定解释器开发的作者可能利用这些行为：

- 自由素材：
在原版解释器与标准 EasyRPG 中，素材引用名实际是以相应类型目录为 `cwd` 的相对地址，因此可以引用工程内的任意素材。

- 无效引用：
不同解释器对无效引用的处理不同，原版抛出错误并终止程序，而 EasyRPG 仅警告，不影响运行。
