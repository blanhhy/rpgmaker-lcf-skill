# 外部参考

本模块提供 LCF 处理相关的常见外部参考，包含 EasyRPG、Maniac Patch以及翻译工具等。

## 工作流程

1. 当前任务是否需要外部资料？

自查以下问题：

- 用户的任务是否明确或隐含要求必须查阅这些项目的源码或文档？
- 遇到棘手等问题，文档没有解释（或解释错误/不清晰），FAQ 中也确认过不存在？

如果答案都是否，放弃阅读本文档

2. 确认具体需求

| 用途 | 地址 | 说明 |
|---|---|---|
| liblcf | https://github.com/EasyRPG/liblcf | LCF 的 schema 与序列化实现；rpgrt 基于 liblcf |
| EasyRPG Player | https://github.com/EasyRPG/Player | RPG_RT.exe 的开源实现 |
| EasyRPG Editor | https://github.com/EasyRPG/Editor | 复刻 RPG Maker 风格的编辑器，一些功能仍在开发中 |
| R48 | https://github.com/20kdc/gabien-app-r48 | 完备的跨平台 LCF 编辑器，包含独立实现的 LCF 数据模型，以及实用的开发功能 |
| Maniac Patch | https://github.com/blanhhy/maniac-patch-snapshots | RM2003 上广泛使用的补丁程序 |
| WindyTranslator | https://github.com/SomiaWhiteRing/WindyTranslator | 基于 RPG Rewriter 的翻译器 |
| RPG Rewriter | https://www.vgperson.com/posts.php?p=rpgmakerguide | 闭源但在此公开了源码 |

若需求和以上项目都不太相关，停止流程。

用户未明确要求使用网页搜索时，**不要搜索**。

## 常见动作

- **指令参数**：在 Player 的 `src/game_interpreter*.cpp` 搜 `CommandXxx`，看它读了哪些 `com.parameters[i]`，以及 `CmdSetup<&..., N>` 里的 N（最小参数个数）。
- **字段**：在 liblcf 的 `src/generated/lcf/rpg/*.h` 看结构体，字段顺序、类型、默认值齐全。
- **行为差异**：同一个指令在 `game_interpreter.cpp`（通用）、`game_interpreter_map.cpp`（地图）、`game_interpreter_battle.cpp`（战斗）里可能各有一份实现。
- **Maniac**：`https://github.com/blanhhy/maniac-patch-snapshots` 是各发行版快照，可按指令码搜参数读取。Maniac 在 `3000` 段（3001~3029）和 `5001~5005` 加了一批指令，并把不少原版指令的参数改成了位域打包。

