# 地图与图块

## 1. 地图文件

一张地图 = 一个 `Map####.lmu`。**文件名就是地图 ID**，`Map0005.lmu` 是 5 号地图。改名等于改 ID，编辑器左栏的顺序由 `RPG_RT.lmt` 决定，不靠文件名。

`.lmu` 顶层字段：

| 字段 | 含义 |
|---|---|
| `width` / `height` | 格数，范围 20×15 ~ 500×500 |
| `chipsetId` | 图块组 ID（1 基） |
| `lowerLayer` | 下层图块数组，长度 = width × height |
| `upperLayer` | 上层图块数组，长度 = width × height |
| `events` | 事件数组 |
| `scrollType` | 0 不循环 / 1 纵向 / 2 横向 / 3 双向 |
| `parallaxFlag` / `parallaxName` | 远景图开关与文件名 |
| `parallaxLoopX/Y`、`parallaxAutoLoopX/Sx/...` | 远景滚动与自动滚动速度（−8~8） |
| `generatorFlag` 等 | 迷宫生成器参数（编辑器用） |

索引方式：`index = y * width + x`。

## 2. 图块 ID（chip_id）

这是 RM2kx 地图的核心概念。图块组里所有图块被编号成 **chip_id**，地图层里存的就是 chip_id。

| 块 | 起始 ID | 图块数 | 步长 | 说明 |
|---|---|---|---|---|
| A | 0 | 2 | 1000 | 海岸自动图块，12 帧 |
| B | 2000 | 1 | 1000 | 海水/深海水，12 帧 |
| C | 3000 | 3 | 50 | C1-C3 动画图块，4 帧竖排 |
| D | 4000 | 12 | 50 | D1-D12 地形自动图块，每块 50 个变体 |
| E | 5000 | 144 | 1 | 下层标准图块（**最常用**） |
| F | 10000 | 144 | 1 | 上层图块 |

- 下层可用 ID：0~5143（A/B/C/D/E 共 162 个「图块位」）
- 上层可用 ID：10000~10143（144 个）
- **上层空 = 10000**（BLOCK_F 的第 0 个，透明图块）
- 下层标准图块 5143 就是「E 区第 143 个」，一整片纯色地面常这么写

自动图块（A/B/C/D）是特殊的下层图块，其中带有动画的图块会在运行时自动改变。

## 3. 通行位

通行性不存在地图里，存在**图块组**（`Chipset`）里：

| 字段 | 长度 | 对应 |
|---|---|---|
| `passableDataLower` | 162 | 下层 162 个图块位 |
| `passableDataUpper` | 144 | 上层 144 个图块位 |
| `terrainData` | 162 | 每个图块位属于哪个地形（1 基，默认全 1） |

每个通行字节是位标志：

| 位 | 值 | 含义 |
|---|---|---|
| 0 | 0x01 | 可向下走 |
| 1 | 0x02 | 可向左走 |
| 2 | 0x04 | 可向右走 |
| 3 | 0x08 | 可向上走 |
| 4 | 0x10 | 高于角色（遮挡） |
| 5 | 0x20 | 墙 |
| 6 | 0x40 | 柜台（可隔着对话） |

`0x0F` = 四向全通。默认值：下层全 `0x0F`，上层第 0 个 `0x1F`、其余 `0x0F`。

**判定某格能否通行**：取下层 chip 的通行位；若上层不是 10000（有东西），还要与上层通行位取交集。

## 4. 事件

```json
{ "id": 1, "name": "", "x": 5, "y": 8, "pages": [ ... ] }
```

### 4.1 事件页

一个事件最多 100 页。**运行时取「满足条件的页里编号最大的那个」**——这是做「剧情推进」的标准手法：页 1 无条件，页 2 加「开关 A 为开」，开关一开就自动切到页 2。

```json
{
  "id": 1,
  "condition": { "flags": {...}, "switchAId": 1, ... },
  "characterName": "CharSet名",
  "characterIndex": 0,
  "characterDirection": 2,
  "characterPattern": 1,
  "translucent": false,
  "moveType": 0,
  "moveFrequency": 3,
  "trigger": 0,
  "layer": 1,
  "overlapForbidden": false,
  "animationType": 0,
  "moveSpeed": 3,
  "moveRoute": { "moveCommands": [], "repeat": true, "skippable": false },
  "eventCommands": []
}
```

### 4.2 出现条件

`map` / `plot` 会直接把每页的条件渲染成文字（`开关A 3「剧情已推进」开`、`变量 5 大于等于 10`），`refs sw 3` 能反过来找出所有用这个开关做条件的页。原始结构如下：`condition.flags` 里每个布尔决定对应子条件是否生效：

| 标志 | 子条件 | 说明 |
|---|---|---|
| `switchA` | `switchAId` | 开关 A 为开 |
| `switchB` | `switchBId` | 开关 B 为开 |
| `variable` | `variableId` + `compareOperator` + `variableValue` | 变量比较，6 种运算符 |
| `item` | `itemId` | 持有某道具 |
| `actor` | `actorId` | 某角色在队 |
| `timer` | `timerSec` | 计时器 1 |
| `timer2` | `timer2Sec` | 计时器 2（2k3） |

**计时器的特殊语义**：`timerSec = 0` 表示「计时器运行中就不出现」；计时器没在运行时该条件被忽略。

### 4.3 图像

- `characterName` 是 CharSet 文件名（不含扩展名），`characterIndex` 是 0~7（一张 CharSet 有 8 个角色：2 行 × 4 列）
- **`characterName` 为空字符串时，`characterIndex` 被当作 chip_id 直接使用**——这就是「用图块当事件图像」。要上层图块就写 ≥10000 的 ID
- `characterIndex = 0` 且 `characterName = ""` 是默认透明图块，事件不可见

### 4.4 移动

| 字段 | 值 |
|---|---|
| `moveType` | 0 不动 / 1 随机 / 2 纵向 / 3 横向 / 4 接近主角 / 5 远离主角 / 6 自定义 |
| `moveFrequency` | 1~8，越大越频繁 |
| `moveSpeed` | 1~6（x8 慢 ~ x4 快），玩家默认 3 |
| `moveRoute` | `moveType=6` 时的路线 |

### 4.5 动画类型

| 值 | 含义 |
|---|---|
| 0 | 踏步动画（只在移动时动） |
| 1 | 行走动画（静止也动） |
| 2 | 方向固定、无动画 |
| 3 | 方向固定、有动画 |
| 4 | 固定图像（不随方向变） |
| 5 | 旋转 |
| 6 | 步帧固定 |

0 和 1 在玩家触发事件时会**转向玩家**。

### 4.6 图层与触发

| 字段 | 值 |
|---|---|
| `layer` | 0 角色下方 / 1 与角色同层 / 2 角色上方 |
| `overlapForbidden` | 禁止重叠（无视图层） |
| `trigger` | 0 决定键 / 1 玩家接触 / 2 事件接触 / 3 自动执行 / 4 并行处理 |

同层事件无法被玩家踏入，此时从相邻格面向该事件即满足接触条件。

## 5. 地图树（`.lmt`）

编辑器左栏的树 + 初始位置。

```json
{
  "maps": [ { "id": 0, "name": "游戏标题", "parentMap": 0, ... }, { "id": 1, "name": "村口", "parentMap": 0 } ],
  "treeOrder": [0, 1, 2],
  "activeNode": 1,
  "start": { "partyMapId": 1, "partyX": 5, "partyY": 8, "boatMapId": 0, ... }
}
```

- `maps[0]` 是树根，`name` 是游戏标题
- `parentMap` 决定层级（0 = 顶层）
- `start` 里除了队伍初始位置，还有船/大船/飞空艇的初始地图与坐标
- 每张地图的 `MapInfo` 还带：`teleport`/`escape`/`save`/`menu`（0 与父相同 / 1 允许 / 2 禁止）、`bgmType`/`bgmName`、`battleBackName`、`type`

**传送/逃脱/存档的三态**只在有父地图时才有「与父地图相同」的意义。

## 6. 遇敌

- 地图的 `troops` 列表里每个敌群**概率均等**。要 50%/30%/20% 就按比例重复添加
- 区域（`areas`）可以再叠加敌群
- `Set Encounter Rate` = 平均步数，0 = 不遇敌
- 地形也有 `encounterRate`（0~500%，默认 100），会相乘

## 7. 描述一张地图

```bash
node tools/lcf.mjs map    "游戏目录" 3          # 尺寸/图块组/事件数/远景
node tools/lcf.mjs render "游戏目录" 3          # ASCII 通行图 + 事件表
```

`render` 输出每格 `.`（可通行）或 `#`（四向都不通），事件格用字母占位，下方列出事件的 id/名/坐标/页数/触发/图层/图像。这是让人（或 Agent）快速理解地图布局的最有效手段。

它还会给出「地形设定分布」——按图块组 `terrainData` 与地形表统计（比如「草原 114 格(38%)，海洋：浅滩 186 格(62%)」）。这是**作者在数据库里分配的地形**，用于遇敌/伤害判定，与画面长相无关。

**能从数据里说什么、不能说什么**：

- 能：尺寸、通行性（四向通/墙/柜台/高于角色）、事件分布与逻辑、图块组名字、地形设定、远景图名。
- 不能：图块画的是什么。chip_id 只指向图块组里的格子，具体美术在 PNG 里；不要根据 chip_id 数字臆测「这里是水/草地」。
- 想描述外观时，用图块组名（`基本套装`/`地下城套装`）加上素材文件名作近似，并说明这是推断。

## 8. 修改地图的约束

- **改尺寸会删数据**：缩小地图时越界图块与事件被删除，不可恢复
- 改 `chipsetId` 会让整张图换外观（通行性也跟着变）
- `lowerLayer` / `upperLayer` 长度必须始终等于 `width × height`，否则编辑器打不开
- 新增事件用 `lcf.mjs add-event`，它会处理 id 分配和坐标校验
- 事件页的顺序有意义（取满足条件的最大编号页），插入页时要考虑
