# 工具参考

工具是一个 Node 脚本：`tools/lcf.mjs`。零网络依赖，`tools/node_modules/` 里已内置全部依赖（rpgrt、iconv-lite、chardet），复制整个 skill 目录即可用。

要求 Node ≥ 18。工具在输出被管道/程序捕获时会自动把非 ASCII 转成 `\uXXXX`（避免终端码页造成乱码）；在终端里看中文，或需要原样中文时加 `--unicode`。

## 命令总表

| 命令 | 用途 |
|---|---|
| `info` | 工程概况：引擎、码页、各表记录数、往返自检 |
| `db` | 打印一张数据库表（或单条记录） |
| `get` / `set` / `apply` | 按路径读写任意字段 |
| `events` | 批量反汇编事件（无参数只给索引） |
| `codes` | 指令直方图（一次看出工程用了哪些事件功能） |
| `cmd` | 批量查指令参数规范（`cmd 10110 10130` / `cmd --cat message`），不需要游戏目录 |
| `plot` | 按顺序提取台词（`--map N` / `--ce N`），每条前标指令序号 `[12]` |
| `flow` | 起点与地图之间的跳转关系（场所移动），快速看推进路线 |
| `refs` | 找出所有引用某开关/变量/道具/角色的指令与事件页出现条件 |
| `ev` / `evset` | 单个事件的反汇编与写回 |
| `script` | 用小脚本语法生成事件指令 |
| `map` / `render` | 地图摘要 / ASCII 可视化 |
| `find` | 全文检索 |
| `assets` | 素材使用统计 |
| `ls` | 列出某个素材目录里的文件（查素材是否存在） |
| `compare` | 比较两个工程（共用地图 / 素材 / 事件名） |
| `text` | 提取可翻译文本（可按地图/事件/前缀过滤） |
| `check` | 自检：强制重编码每个文件再读回，逐字段比对（确认没有静默损坏） |
| `enc` / `normalize` | 码页判定 / 显式归一化 |
| `sw` / `var` / `swget` / `varget` / `name` | 存档开关变量、开关变量改名 |
| `add-event` / `del-event` | 新建 / 删除事件 |

## 路径语法

```
ldb.actors[1].name
ldb.system.titleName
lmt.maps[2].name
lmu:5.events[3].pages[1].eventCommands[0].string
lsd:1.system.switches[10]
```

- 前缀 `ldb` / `lmt` / `lmu:<地图ID>` / `lsd:<存档号>`
- `[N]` 对**带 `id` 字段的数组**（角色、道具、地图、事件、事件页、技能…）按 **id** 查，不按下标。事件页的 id 就是编辑器里的页号（从 1 开始），所以 `pages[1]` 是第一页。
- `[#N]` 永远按**下标**（0 基）：`pages[#0]` 是第一页，`eventCommands[#2]` 是第 3 条指令。
- `[N]` 对**不带 `id` 的数组**（`eventCommands`、`lowerLayer`…）按**下标**查。
- 例外：`lsd:<n>.system.switches` / `variables` 的 `[N]` 按 **1 基编号**（与玩家看到的编号一致）。
- 遇到对象（如 `actors[1].parameters`、`lsd:1.inventory`）不能用下标，要用字段名；字段名写错时工具会列出可用字段，不会静默创建新字段。`parameters` 是对象：`ldb.actors[1].parameters.maxhp[4]` 才是 5 级 MaxHP。

记录 ID 是稀疏的，所以「第 3 个角色」和「id=3 的角色」可能不是同一个。用 `db` 看 id；路径写错时工具会提示该数组的 id 范围。

## 常用示例

### 了解工程

```bash
node tools/lcf.mjs info "<游戏目录>"
```

输出：引擎（2k/2k3）、码页（含来源）、标题、各表记录数、地图数、事件数、指令数、存档列表、往返自检结果。

### 查数据库

```bash
node tools/lcf.mjs db "游戏" actors            # 全部角色
node tools/lcf.mjs db "游戏" actors 1          # id=1 的角色
node tools/lcf.mjs db "游戏" items             # 全部道具
node tools/lcf.mjs db "游戏" system            # 系统设置
node tools/lcf.mjs db "游戏" terms             # 用语（全部 UI 文案）
```

表名支持中文别名：`角色` `职业` `技能` `道具` `敌人` `敌群` `状态` `属性` `动画` `图块组` `地形` `公共事件` `开关` `变量`。

### 读写字段

```bash
node tools/lcf.mjs get "游戏" "ldb.actors[1].name"
node tools/lcf.mjs set "游戏" "ldb.items[5].price" 500
node tools/lcf.mjs set "游戏" "ldb.actors[1].name" '"新名字"'
node tools/lcf.mjs set "游戏" "lmu:1.events[3].pages[0].trigger" 0
```

值按 JSON 解析：字符串要带引号，数字和布尔不用。写入前会先做未改动往返自检，不通过就拒绝写。

`--dry` 只预览。`--force` 跳过往返自检（跳过完整性校验，仅在确认工程含脏数据且只需修改单处时使用）。

### 批量改

```bash
node tools/lcf.mjs apply "游戏" 补丁.json
```

补丁格式：

```json
[
  { "path": "ldb.items[5].price", "value": 500 },
  { "path": "ldb.items[6].price", "value": 800 }
]
```

或 `{ "changes": [...] }`。

### 事件

```bash
node tools/lcf.mjs events "游戏" --map 1            # 整张地图的全部事件
node tools/lcf.mjs events "游戏" --ce 3             # 公共事件 3
node tools/lcf.mjs events "游戏" --troop 2          # 敌群 2 的战斗事件
node tools/lcf.mjs ev     "游戏" --map 1 --event 3 --page 1
node tools/lcf.mjs evset  "游戏" 事件.txt --map 1 --event 3
```

反汇编格式见 `references/events.md`。每行左侧有行号（`  12|11510 播放BGM ...`），便于指出「第 12 条指令」；`evset` 会自动忽略行号，`ev` 的输出可以直接 `evset` 回去（恒等变换）。

### 写新事件

```bash
node tools/lcf.mjs script "游戏" 剧本.txt --map 1 --event 3 --create
node tools/lcf.mjs script "游戏" 剧本.txt --ce 5
node tools/lcf.mjs script "游戏" 剧本.txt --map 1 --event 3 --dry
```

`--create` 在事件不存在时新建。**`script` 覆盖整个事件页**，不追加。要追加就先用 `ev` 导出、在末尾加行、再 `evset`。

剧本每行一条指令，缩进用两个空格表示块内。可用的行：

| 行 | 作用 |
|---|---|
| `face 脸图名/索引` | 更改脸图（生成 `10130`，自动排在后面的 `say` 之前） |
| `say [脸图名/索引] 正文` | 显示文章（`10110`） |
| `cont 正文` | 续行（`20110`） |
| `wait 秒` | 等待（`11410`，小数按帧换算） |
| `bgm 曲名 [音量]` / `se 音效名` / `bgm stop` | 音乐与音效 |
| `pic ID 文件名 X Y [宽] [高]` / `movepic ID X Y [时长]` / `erasepic ID` | 图片 |
| `tint R G B 饱和度 时长 [是\|否]` / `flash R G B 强度 时长 [是\|否] [单次\|开始\|结束]` / `shake 力度 速度 时长 [是\|否] [单次\|开始\|结束]` | 画面特效；`tint` 的分量是 0~200（100=不变），`flash` 与 `11320` 是 0~31；`开始`/`结束` 仅 2k3 |
| `move 目标 X Y` / `walk 目标 方向 [步数]` / `turn 目标 方向` | 位置与朝向（`move` 是瞬移） |
| `if 开关 ID 开\|关` / `if 变量 ID 运算符 值` / `else` / `endif` | 条件分歧 |
| `var 变量 运算符 值` / `sw 开关 开\|关` | 变量与开关 |
| `loop` / `break` / `endloop` | 循环 |
| `choice <取消分支\|禁止>` / `opt 编号` / `endchoice` | 选项 |
| `battle 敌群ID [正常\|背后\|先制\|突袭]` / `win` / `escape` / `lose` / `endbattle` | 战斗 |
| `shop [买\|卖\|买卖] 道具ID...` / `inn 价格` / `timer 秒` / `timer 停止` | 商店、旅馆、计时器 |
| `label 名字` / `jump 名字` / `call 公共事件ID` | 跳转与调用 |
| `comment 正文` / `end` | 注释、结束事件处理 |
| `raw 指令码 参数...` / `raws 指令码 正文` | 直接用原始参数写任意指令 |

`var` 的运算符：`=` `+` `-` `*` `/` `%`（也可写 `赋值` `加` `减` `乘` `除` `模`）。`if` 的运算符：`==` `>=` `<=` `>` `<` `!=`（也可写 `等于` `大于等于` 等）。

### 查指令参数

```bash
node tools/lcf.mjs cmd 10110 10130 11070   # 批量查多条的参数、枚举、备注
node tools/lcf.mjs cmd ShowMessage         # 也可以用英文名
node tools/lcf.mjs cmd --cat battle        # 按意图列出某类候选指令
```

写事件时先 `ev`/`events` 看现有事件用了哪些指令，再 `cmd` 批量查那几条的参数（使用任何指令前必须先查参数规范）。`cmd --cat <分类>` 可按意图列候选。

### 地图

```bash
node tools/lcf.mjs map    "游戏" 3
node tools/lcf.mjs render "游戏" 3
node tools/lcf.mjs render "游戏" 3 --json
```

`render` 的 ASCII 图：`.` 可通行、`#` 四向都不通、字母是事件。图下方列出事件详情。

### 检索

```bash
node tools/lcf.mjs find "游戏" 勇者
node tools/lcf.mjs find "游戏" 勇者 --i          # 忽略大小写
node tools/lcf.mjs find "游戏" "勇.*者" --regex
node tools/lcf.mjs find "游戏" 剑 --limit 20
```

检索范围：所有数据库字符串、地图事件名、全部事件指令的 `string`、地图名、用语。结果带位置，可直接拿去 `get`/`set`。

### 素材

```bash
node tools/lcf.mjs assets "游戏"
node tools/lcf.mjs assets "游戏" --verbose
node tools/lcf.mjs assets "游戏" --rtp "<RTP 目录>;<RTP2003 目录>"
node tools/lcf.mjs assets "游戏" --json
```

RTP 素材靠内置名单识别，不需要本机安装 RTP；`--rtp` 用于额外比对本机实际文件。统计口径：`文件`（磁盘上）、`引用`（被引用的不同名字数）、`缺失`（既不在工程也不在 RTP 名单）、`未用`（在工程但没被引用）、`RTP`（只在 RTP 名单里）。

查某个素材文件到底在不在（写事件前确认素材名）：

```bash
node tools/lcf.mjs ls "游戏" FaceSet
node tools/lcf.mjs ls "游戏" FaceSet 大人     # 只列包含「大人」的
```

### 翻译

```bash
node tools/lcf.mjs text "游戏"                     # 全部可翻译文本（TSV：路径 + 原文）
node tools/lcf.mjs text "游戏" --json > t.json      # 每项 {loc, text}
node tools/lcf.mjs text "游戏" --map 3 --event 1    # 只看一张地图上的一个事件
node tools/lcf.mjs text "游戏" --ce 5               # 只看一个公共事件
node tools/lcf.mjs text "游戏" --prefix ldb.terms   # 只看某个路径前缀
node tools/lcf.mjs text "游戏" --map 3 --limit 40 --offset 40   # 分批：第 41~80 条
```

条目多的工程使用分批（`--offset` / `--limit`），避免一次改写上千条。

翻译时改每项的 `text`，或新增 `translation`（优先使用）。写回：

```bash
node tools/lcf.mjs apply "游戏" t.json
```

`apply` 接受 `loc`/`path` + `text`/`translation`/`value`，按目标文件分组，每个文件只读写一次。

### 存档

```bash
node tools/lcf.mjs swget "游戏" 1
node tools/lcf.mjs varget "游戏" 1
node tools/lcf.mjs sw  "游戏" 1 10 开
node tools/lcf.mjs var "游戏" 1 5 42
node tools/lcf.mjs var "游戏" 1 5 42 --dry
node tools/lcf.mjs name "游戏" sw 10 "剧情已推进"    # 改名字（存在 ldb 里，与存档无关）
node tools/lcf.mjs name "游戏" var 5 "金钱"
```

### 自检与编码

```bash
node tools/lcf.mjs check "游戏"
node tools/lcf.mjs enc   "游戏"
node tools/lcf.mjs enc   "游戏" --json
node tools/lcf.mjs normalize "游戏" --to cp936 --categories misc,filename --dry
```

`check` 退出码：0 正常，2 有 error。

## 直接调用库（批量查询时更快）

命令一次只能查一件事。要遍历、过滤、交叉统计时，直接 import 库写几行脚本更省事：

```js
// 路径按实际安装位置替换，下面用 skill 目录的相对路径表示
import { openProject } from './tools/lib/project.mjs';

const p = openProject('游戏目录');
const db = p.loadDatabase();
console.log(db.items.filter((i) => i.price > 0).map((i) => i.name));

for (const [id, map] of p.loadAllMaps()) {
  if (map.events.length) console.log(id, map.width, map.height, map.events.length);
}
```

`Project` 的常用方法：

| 方法 | 说明 |
|---|---|
| `loadDatabase()` | 读 `RPG_RT.ldb`，返回 `{actors, items, skills, ...}` |
| `loadTreeMap()` | 读 `RPG_RT.lmt`，返回 `{maps, start}` |
| `loadAllMaps()` | 读全部 `Map####.lmu`，返回 `Map(id → MapUnit)` |
| `loadMap(id)` | 读一张地图 |
| `loadSave(n)` / `listSaves()` | 读存档 / 列出存档号 |
| `saveDatabase()` / `saveMap(id)` / `saveTreeMap()` / `saveSave(n, save)` | 写回（自动自检、备份、原子写） |
| `verifyRoundtrip()` | 自检，返回每个文件是否可无损读写 |

`p.encodings` 是 `{text, misc, filename}` 三类码页，`p.engine` 是 `'2k'` 或 `'2k3'`。

事件相关函数在 `tools/lib/events.mjs`：`disassemble(commands)`、`assemble(text)`、`compileScript(text)`、`reindent(commands)`。移动路线在 `tools/lib/move.mjs`：`encodeRoute(route, encodeText)`、`decodeRoute(ints, decodeText)`。

## 写操作的通用行为

1. **先自检**：打开工程 → 把每个文件解一遍再编一遍 → 确认能读能写。自检不过直接拒绝。
2. **未修改透传**：值没变的文件直接写回原始字节，不重新编码。所以「只改一个文件」不会碰到其它文件。
3. **原子写**：先写 `.tmp-<pid>` 再 rename。
4. **备份**：原文件第一次被改时复制成 `*.lcfskill-bak`，之后不再覆盖（保留最初的原始版本）。
5. **不可表示即报错**：字符在目标码页里表示不出来时抛错，绝不写 `?`。
6. **不要并行写同一个文件**：写入是「读整个文件 → 改 → 写回」，两个进程同时改同一文件会互相覆盖。多项改动合并成一次 `apply`（按文件分组，一次读写一遍）。

## 工具报错

**命令报错时先读错误信息本身。** 工具的错误信息是中文的，通常已写明原因和改法（例如路径下标用错会提示「按 id 查找，按位置请用 [#序号]」，字段名写错会列出可用字段）。先照错误信息改，改不动再查对应模块文档。

**「找不到 RPG_RT.ldb」** — 传入的目录不是工程根目录。工程根目录的特征是同时有 `RPG_RT.ldb`、`RPG_RT.lmt`、`RPG_RT.ini`。

**「往返自检失败」** — 工程里有脏数据（截断的字符串、错误的长度字段）。先用 `check` 看具体位置；能不改就不改，非要改加 `--force` 但要知道风险。

**中文输出乱码** — 工具在非终端环境下会自动转义非 ASCII；在终端直接查看时加 `--unicode`。

**`set` 报「字符无法编码」** — 目标码页里没有这个字，见 `references/faq.md` §3。
