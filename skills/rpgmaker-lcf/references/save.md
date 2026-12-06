# 存档

存档 = `Save##.lsd`。`Save01.lsd` 是 1 号存档。它和 `.ldb` 结构相似（chunk 流），但内容是**玩家状态**而不是作者数据。

## 1. 结构

```json
{
  "title": "游戏标题",
  "system": { ... },
  "screen": { ... },
  "pictures": [ ... ],
  "partyLocation": { ... },
  "boatLocation": { ... },
  "shipLocation": { ... },
  "airshipLocation": { ... },
  "actors": [ ... ],
  "inventory": { ... },
  "targets": { ... },
  "mapInfo": { ... },
  "panorama": { ... },
  "commonEvents": [ ... ],
  "foregroundEventExecstate": { ... }
}
```

## 2. 开关与变量

**开关和变量的「名字」在 `.ldb` 里，值在存档里。**

```
ldb.switches[10].name  = "剧情已推进"      ← 作者数据
lsd.system.switches[9] = true              ← 玩家状态（1 基编号 10 → 下标 9）
```

`system.switches` 是 `boolean[]`，`system.variables` 是 `number[]`，**按 1 基编号**（第 1 个开关是 `[0]`）。

两个数组的长度是**按需增长**的：游戏从没用过 100 号开关，数组就只有前几个元素。所以读值时要按 `arr[id - 1] ?? false`（开关）或 `?? 0`（变量）兜底，不能假设数组够长。

用工具：

```bash
node tools/lcf.mjs swget "游戏目录" 1          # 列出所有有名字或非默认的开关
node tools/lcf.mjs varget "游戏目录" 1         # 同上，变量
node tools/lcf.mjs swget "游戏目录" 1 10       # 单个
node tools/lcf.mjs sw  "游戏目录" 1 10 开      # 写入（自动补长数组）
node tools/lcf.mjs var "游戏目录" 1 5 42       # 变量写值
```

改开关/变量的**名字**（作者数据，和所有存档里的值无关）：

```bash
node tools/lcf.mjs name "游戏目录" sw  10 "剧情已推进"
node tools/lcf.mjs name "游戏目录" var 5  "金钱"
```

改名不会影响游戏逻辑（事件按 ID 引用，不按名字），但会让编辑器里更好读。

## 3. 其它常用字段

| 路径 | 含义 |
|---|---|
| `lsd:1.inventory.gold` | 金钱 |
| `lsd:1.inventory.itemIds` / `itemCounts` | 道具与数量（两个平行数组） |
| `lsd:1.partyLocation.mapId` / `x` / `y` | 队伍位置 |
| `lsd:1.actors[N].level` / `exp` / `hp` / `sp` | 角色状态 |
| `lsd:1.actors[N].equipment` | 装备 |
| `lsd:1.actors[N].conditions` | 状态 |
| `lsd:1.system.saveCount` | 存档次数 |
| `lsd:1.system.scene` | 存档时的场景 |
| `lsd:1.system.frameCount` | 游戏帧数（可作游玩时长参考） |
| `lsd:1.system.graphicsName` | 当时的窗口皮肤 |
| `lsd:1.system.teleportAllowed` / `escapeAllowed` / `saveAllowed` / `menuAllowed` | 当时的许可状态 |
| `lsd:1.inventory.timer1Frames` / `timer1Active` | 计时器 1 |
| `lsd:1.pictures` | 当时显示的图片 |

## 4. 存档与工程的耦合

存档不是自包含的——它依赖同名工程的 `.ldb` 和地图文件。具体耦合：

- `actors[].id` 对应 `ldb.actors[].id`
- `inventory.itemIds` 对应 `ldb.items[].id`
- `mapInfo.chipsetId` 与 `mapInfo.lowerTiles/upperTiles` 是地图的**快照**（存档时保存的地图状态，含 `11750 替换图块` 建立的替换表）
- `commonEvents` 保存了公共事件的执行状态

**后果**：改了 `.ldb` 里道具/角色的 ID 或数量，老存档可能读不出来或数据错位。改 ID 是高危操作。

## 5. 用存档做什么

| 目的 | 做法 |
|---|---|
| 跳过某段剧情 | 把对应开关设为开 |
| 直接给道具/钱 | 改 `inventory.gold`；道具要同时维护 `itemIds` 与 `itemCounts` 两个平行数组（见下面的脚本） |
| 改角色等级/属性 | 改 `actors[N].level` 等 |
| 测试某个分支 | 改 `system.variables[N]` 到目标值 |
| 研究游戏进度 | 读 `swget`/`varget` 看哪些开关开着 |

部分游戏在事件中用「变量 = 特定值」实现状态机，直接改值会使状态机停留在中间态。修改前先读取相关事件的逻辑。

给道具要同时维护两个平行数组，用脚本最稳（`set` 只能替换已有元素，加不了新道具）：

```js
import { openProject } from './tools/lib/project.mjs';
const p = openProject('游戏目录');
const s = p.loadSave(1);
s.inventory.gold = 99999;
const id = 12, n = 3;                    // 道具 id 与数量
const i = s.inventory.itemIds.indexOf(id);
if (i < 0) { s.inventory.itemIds.push(id); s.inventory.itemCounts.push(n); }
else s.inventory.itemCounts[i] += n;
p.saveSave(1, s);
```

## 6. 存档格式的限制

- **没有校验和**，但有些游戏会自己加密或用插件（Maniac Patch）扩展存档
- 2k3 的存档比 2k 多字段（ATB 模式、战斗指令等），跨引擎换存档会出问题
- 存档里的字符串（角色名、称号）也可能有码页问题，规则同 `.ldb`
- `double` 类型的 NaN 位模式无法用 JSON 表示——往返时这一处会变（唯一已知的必然差异）

## 7. 备份

写入存档前工具会自动备份成 `*.lcfskill-bak`。但存档是玩家数据，**动手前必须另行复制一份**：存档没有版本控制，改坏后无法恢复。
