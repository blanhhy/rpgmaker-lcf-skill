/**
 * 事件指令语义覆盖层（Curated overlay）
 *
 * 与 .work/params-resolved.json（从 EasyRPG-Player 源码自动提取的参数读取事实）合并，
 * 生成 data/commands.json。
 *
 * 每个条目：
 *   cn        中文名（编辑器里的名字）
 *   category  分类：message/system/party/actor/flow/screen/picture/move/audio/map/shop/battle/other
 *   engine    '2k' | '2k3' | 'both'
 *   params    [{i, name, cn, type, values?, range?, note?}]
 *             type: int|bool|enum|var|switch|string|music|sound|bitfield|any
 *   block     {kind:'if'|'loop'|'choice'|'comment', else?:code, end:code} 或 null
 *   vanilla   true = 原版编辑器可见（Agent 写事件时优先）
 *   note      重要语义/坑
 */
export const OVERLAY = {
  // ───────────── 消息 ─────────────
  10110: {
    cn: '显示文章', category: 'message', engine: 'both', vanilla: true,
    params: [],
    note: '正文在 string 字段。后续 20110 是续行；若紧接 10140 选项或 10150 数字输入，由本条一并触发。',
  },
  10120: {
    cn: '更改文章选项', category: 'message', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'transparent', cn: '窗口透明', type: 'bool' },
      { i: 1, name: 'position', cn: '窗口位置', type: 'enum', values: { 0: '上', 1: '中', 2: '下' } },
      { i: 2, name: 'positionFixed', cn: '位置固定', type: 'bool', note: 'p2==0 表示固定' },
      { i: 3, name: 'continueEvents', cn: '事件继续运行', type: 'bool' },
    ],
  },
  10130: {
    cn: '显示脸图', category: 'message', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'faceIndex', cn: '脸图编号', type: 'int', range: [0, 15] },
      { i: 1, name: 'rightSide', cn: '显示在右侧', type: 'bool' },
      { i: 2, name: 'flipped', cn: '左右翻转', type: 'bool' },
    ],
    note: '脸图文件名在 string 字段（FaceSet 名，不含扩展名）。',
  },
  10140: {
    cn: '显示选项', category: 'message', engine: 'both', vanilla: true,
    params: [{ i: 0, name: 'cancelType', cn: '取消时', type: 'int', note: '4=禁止取消；0..3=取消时跳到的选项分支序号' }],
    block: { kind: 'choice', end: 20141 },
    note: '选项文字是紧随其后的若干条 20140（每条 string=选项文字，parameters[0]=选项序号），最后 20141 收尾。',
  },
  10150: {
    cn: '输入数字', category: 'message', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'digits', cn: '位数', type: 'int', range: [1, 8] },
      { i: 1, name: 'variableId', cn: '存入变量', type: 'var' },
    ],
  },
  20110: { cn: '显示文章（续行）', category: 'message', engine: 'both', vanilla: false, params: [], note: '只能紧跟 10110/20110，string=续行文本。' },
  20140: { cn: '选项分支', category: 'message', engine: 'both', vanilla: false, params: [{ i: 0, name: 'optionIndex', cn: '选项序号', type: 'int' }], block: { kind: 'if', end: 20141 }, note: 'string=选项文字。' },
  20141: { cn: '选项结束', category: 'message', engine: 'both', vanilla: false, params: [] },

  // ───────────── 开关/变量/计时器 ─────────────
  10210: {
    cn: '开关操作', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '寻址', type: 'enum', values: { 0: '单个', 1: '范围' } },
      { i: 1, name: 'startId', cn: '起始开关', type: 'switch' },
      { i: 2, name: 'endId', cn: '结束开关', type: 'switch' },
      { i: 3, name: 'value', cn: '操作', type: 'enum', values: { 0: 'OFF', 1: 'ON' } },
    ],
    note: '只支持 0/1 两种寻址；范围时 end<start 会自动交换。',
  },
  10220: {
    cn: '变量操作', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '目标寻址', type: 'enum', values: { 0: '单个', 1: '范围' } },
      { i: 1, name: 'startId', cn: '起始变量', type: 'var' },
      { i: 2, name: 'endId', cn: '结束变量', type: 'var' },
      { i: 3, name: 'operation', cn: '运算', type: 'enum', values: { 0: '赋值', 1: '加', 2: '减', 3: '乘', 4: '除', 5: '取余' } },
      { i: 4, name: 'operandType', cn: '操作数类型', type: 'enum', values: { 0: '常量', 1: '变量', 2: '变量（间接）', 3: '随机数', 4: '道具', 5: '角色', 6: '事件/角色位置', 7: '其他', 8: '敌人', 9: '队伍成员(Maniac)', 10: '开关(Maniac)' } },
      { i: 5, name: 'arg1', cn: '操作数1', type: 'any' },
      { i: 6, name: 'arg2', cn: '操作数2', type: 'any' },
      { i: 7, name: 'bitfield', cn: '取值模式位域', type: 'bitfield', note: 'Maniac/2k3 1.5+ 用；低4位控制 arg1，次4位控制 arg2' },
    ],
    note: '操作数类型 5=角色时 arg2 是属性编号(0等级/1EXP/2HP/3MP/4最大HP/5最大MP/6攻击/7防御/8精神/9敏捷/10武器ID/11盾/12甲/13盔/14饰)；6=事件位置时 arg2(0地图/1X/2Y/3朝向/4屏幕X/5屏幕Y)；7=其他时 arg1(0金钱/1计时器1/2队伍人数/3存档数/4战斗数/5胜/6败/7逃/8MIDI tick/9计时器2)；8=敌人时 arg2(0HP/1SP/2最大HP/3最大SP/4攻击/5防御/6精神/7敏捷)。',
  },
  10230: {
    cn: '计时器操作', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'operation', cn: '操作', type: 'enum', values: { 0: '设置秒数', 1: '开始', 2: '停止' }, note: '"开始"只启动计时器，秒数由前一条"设置秒数"决定' },
      { i: 1, name: 'valueMode', cn: '时间取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'seconds', cn: '秒数/变量', type: 'int', note: '仅操作为"设置秒数"时使用' },
      { i: 3, name: 'visible', cn: '显示计时器', type: 'bool', note: '仅操作为"开始"时使用' },
      { i: 4, name: 'battle', cn: '战斗中也显示', type: 'bool', note: '仅操作为"开始"时使用' },
      { i: 5, name: 'timerId', cn: '计时器编号', type: 'enum', values: { 1: '计时器1', 2: '计时器2(2k3)' } },
    ],
  },

  // ───────────── 金钱/道具/队伍 ─────────────
  10310: {
    cn: '增减金钱', category: 'party', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'operation', cn: '操作', type: 'enum', values: { 0: '增加', 1: '减少' } },
      { i: 1, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'value', cn: '数值', type: 'int' },
    ],
  },
  10320: {
    cn: '增减道具', category: 'party', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'operation', cn: '操作', type: 'enum', values: { 0: '增加', 1: '减少' } },
      { i: 1, name: 'itemMode', cn: '道具取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'itemId', cn: '道具ID/变量ID', type: 'int' },
      { i: 3, name: 'valueMode', cn: '数量取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'value', cn: '数量', type: 'int' },
    ],
  },
  10330: {
    cn: '队伍成员操作', category: 'party', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'operation', cn: '操作', type: 'enum', values: { 0: '加入', 1: '离开' } },
      { i: 1, name: 'idMode', cn: '角色取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
    ],
  },

  // ───────────── 角色数值 ─────────────
  10410: {
    cn: '增减经验值', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'operation', cn: '操作', type: 'enum', values: { 0: '增加', 1: '减少' } },
      { i: 3, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'value', cn: '数值', type: 'int' },
      { i: 5, name: 'showMessage', cn: '显示升级讯息', type: 'bool' },
    ],
    note: 'value=OperateValue(p2,p3,p4)，show_msg=p5，共 6 参。实测 [1,2,0,1,43,0]=指定角色2 减43经验 不显示讯息。',
  },
  10420: {
    cn: '增减等级', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'operation', cn: '操作', type: 'enum', values: { 0: '增加', 1: '减少' } },
      { i: 3, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'value', cn: '数值', type: 'int' },
      { i: 5, name: 'showMessage', cn: '显示升级讯息', type: 'bool' },
    ],
    note: 'value=OperateValue(p2,p3,p4)，show_msg=p5，共 6 参。',
  },
  10430: {
    cn: '增减能力值', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'operation', cn: '操作', type: 'enum', values: { 0: '增加', 1: '减少' } },
      { i: 3, name: 'parameter', cn: '能力值', type: 'enum', values: { 0: '最大HP', 1: '最大MP', 2: '攻击', 3: '防御', 4: '精神', 5: '敏捷' } },
      { i: 4, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 5, name: 'value', cn: '数值', type: 'int' },
    ],
    note: 'value=OperateValue(p2,p4,p5)，p3 是能力值序号，共 6 参。实测 [1,1,1,0,1,45]。',
  },
  10440: {
    cn: '增减技能', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'remove', cn: '操作', type: 'bool', note: 'true=忘记' },
      { i: 3, name: 'valueMode', cn: '技能取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'skillId', cn: '技能ID/变量ID', type: 'int' },
    ],
    note: 'remove=p2!=0，skill_id=ValueOrVariable(p3,p4)，共 5 参。',
  },
  10450: {
    cn: '更换装备', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'slotOrItem', cn: '槽位/道具', type: 'enum', values: { 0: '按道具ID', 1: '卸下指定槽位' } },
      { i: 3, name: 'valueMode', cn: '取值模式/槽位', type: 'int', note: 'p2==0 时是取值模式(0常量/1变量)；p2==1 时是槽位(0武器/1盾/2甲/3盔/4饰品/5全部)' },
      { i: 4, name: 'value', cn: '道具ID/变量ID', type: 'int' },
    ],
    note: 'p2==0 → item_id=ValueOrVariable(p3,p4)，装备槽由道具 type 决定；p2==1 → item_id=0、slot=p3+1（slot==6 即全卸）。实测 [0,0,1,5,0]=队伍全体卸下全部装备。',
  },
  10460: {
    cn: '增减HP', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'remove', cn: '操作', type: 'bool', note: 'true=减少' },
      { i: 3, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'value', cn: '数值', type: 'int' },
      { i: 5, name: 'lethal', cn: '可致死', type: 'bool' },
    ],
    note: 'amount=ValueOrVariable(p3,p4)，remove=p2!=0，lethal=p5!=0，共 6 参。',
  },
  10470: {
    cn: '增减MP', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'remove', cn: '操作', type: 'bool', note: 'true=减少' },
      { i: 3, name: 'valueMode', cn: '数值取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 4, name: 'value', cn: '数值', type: 'int' },
    ],
    note: 'amount=ValueOrVariable(p3,p4)，remove=p2!=0，共 5 参（无 lethal，MP 最低 0）。',
  },
  10480: {
    cn: '增减状态', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'remove', cn: '操作', type: 'bool', note: 'true=解除' },
      { i: 3, name: 'stateId', cn: '状态ID', type: 'int' },
    ],
    note: 'remove=p2!=0，state_id=p3（状态ID 没有取值模式，永远是常量），共 4 参。实测 [1,1,0,14]=角色1 施加状态14。',
  },
  10490: {
    cn: '完全恢复', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
    ],
    note: '共 2 参。实测 [0,0]=队伍全体。',
  },
  10500: {
    cn: '模拟攻击', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'attack', cn: '攻击力', type: 'int' },
      { i: 3, name: 'defense', cn: '防御力', type: 'int' },
      { i: 4, name: 'spirit', cn: '精神', type: 'int' },
      { i: 5, name: 'variance', cn: '波动', type: 'int' },
      { i: 6, name: 'storeToVariable', cn: '结果存入变量', type: 'bool' },
      { i: 7, name: 'variableId', cn: '变量ID', type: 'int' },
    ],
    note: '公式 result = atk - 目标防御*def/400 - 目标精神*spi/800，再按 variance 波动、最低 0，然后扣血（可致死）；p6!=0 时把 result 写入变量 p7。共 8 参。',
  },

  // ───────────── 角色名/外观 ─────────────
  10610: { cn: '更改角色名字', category: 'actor', engine: 'both', vanilla: true, params: [{ i: 0, name: 'actorId', cn: '角色ID', type: 'int' }], note: 'string=新名字。' },
  10620: { cn: '更改角色称号', category: 'actor', engine: 'both', vanilla: true, params: [{ i: 0, name: 'actorId', cn: '角色ID', type: 'int' }], note: 'string=新称号。' },
  10630: {
    cn: '更改角色图像', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'actorId', cn: '角色ID', type: 'int' },
      { i: 1, name: 'characterIndex', cn: '图像编号', type: 'int', range: [0, 7] },
      { i: 2, name: 'transparent', cn: '半透明', type: 'bool' },
    ],
    note: 'string=CharacterSet 名。',
  },
  10640: { cn: '更改角色脸图', category: 'actor', engine: 'both', vanilla: true, params: [{ i: 0, name: 'actorId', cn: '角色ID', type: 'int' }, { i: 1, name: 'faceIndex', cn: '脸图编号', type: 'int' }], note: 'string=FaceSet 名。' },
  10650: {
    cn: '更改交通工具图像', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'vehicle', cn: '交通工具', type: 'enum', values: { 0: '小船', 1: '大船', 2: '飞空艇' } },
      { i: 1, name: 'characterIndex', cn: '图像编号', type: 'int' },
    ],
    note: 'string=CharacterSet 名。',
  },
  10660: {
    cn: '更改系统BGM', category: 'audio', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'context', cn: 'BGM类型', type: 'enum', values: { 0: '标题', 1: '战斗', 2: '胜利', 3: '失败', 4: 'GameOver', 5: '乘船', 6: '乘大船', 7: '乘飞空艇' } },
      { i: 1, name: 'fadein', cn: '淡入(毫秒)', type: 'int' },
      { i: 2, name: 'volume', cn: '音量', type: 'int' },
      { i: 3, name: 'tempo', cn: '节拍', type: 'int' },
      { i: 4, name: 'balance', cn: '左右平衡', type: 'int' },
    ],
    note: 'string=BGM 文件名，p[1..4] 依次是淡入/音量/节拍/平衡。Maniac 才把这几项的取值模式打包进 p[5] 的 4 位组。',
  },
  10670: {
    cn: '更改系统SE', category: 'audio', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'context', cn: 'SE类型', type: 'enum', values: { 0: '光标', 1: '确定', 2: '取消', 3: 'Buzzer', 4: '装备', 5: '存档', 6: '读档', 7: '战斗' } },
      { i: 1, name: 'volume', cn: '音量', type: 'int' },
      { i: 2, name: 'tempo', cn: '节拍', type: 'int' },
      { i: 3, name: 'balance', cn: '左右平衡', type: 'int' },
    ],
    note: 'string=SE 文件名，p[1..3] 依次是音量/节拍/平衡。Maniac 才把这几项的取值模式打包进 p[4]。',
  },
  10680: {
    cn: '更改系统图像', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'stretch', cn: '拉伸', type: 'bool' },
      { i: 1, name: 'font', cn: '字体', type: 'enum', values: { 0: 'Gothic', 1: 'Mincho' } },
    ],
    note: 'string=System 图名。',
  },
  10690: {
    cn: '更改画面转场', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'transition', cn: '转场编号', type: 'int', range: [0, 20] },
      { i: 1, name: 'mode', cn: '应用', type: 'enum', values: { 0: '出场', 1: '入场' } },
    ],
  },
  10710: {
    cn: '敌人出现', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'troopMode', cn: '敌群取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 1, name: 'troopId', cn: '敌群ID/变量ID', type: 'int' },
      { i: 2, name: 'backgroundMode', cn: '战斗背景', type: 'enum', values: { 0: '使用地图/地形设置', 1: '指定图片（名字在 string）', 2: '指定地形' } },
      { i: 3, name: 'escapeMode', cn: '逃跑时', type: 'enum', values: { 0: '禁止逃跑', 1: '结束事件处理', 2: '走逃跑分支' } },
      { i: 4, name: 'defeatMode', cn: '失败时', type: 'enum', values: { 0: 'Game Over', 1: '走失败分支' } },
      { i: 5, name: 'firstStrike', cn: '先制攻击（2k 用这个）', type: 'bool' },
      { i: 6, name: 'battleCondition', cn: '战斗条件（2k3）', type: 'enum', values: { 0: '正常', 1: '先制', 2: '背后', 3: '包围', 4: '夹击' } },
      { i: 7, name: 'formation', cn: '队形（2k3）', type: 'enum', values: { 0: '默认', 1: '手动', 2: '地形', 3: '随机' } },
      { i: 8, name: 'terrainId', cn: '地形ID（2k3，背景模式=2 时）', type: 'int' },
      { i: 9, name: 'reserved', cn: '未使用', type: 'int' },
    ],
    note: '2k 写 6 参（p0..p5）；2k3 写 10 参。p[2] 是战斗背景来源，p[3] 逃跑、p[4] 失败、p[5] 先制标志、p[6] 战斗条件（2k3）。背景图名在 string 字段。',
  },
  10720: {
    cn: '商店处理', category: 'shop', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'shopType', cn: '商店类型', type: 'enum', values: { 0: '买卖都行', 1: '只能买', 2: '只能卖' } },
      { i: 1, name: 'goodsType', cn: '商品来源', type: 'enum', values: { 0: '固定商品', 1: '变量指定' } },
      { i: 2, name: 'hasHandlers', cn: '使用商店事件', type: 'bool' },
      { i: 3, name: 'goodsFrom', cn: '商品起始下标', type: 'int', note: '原版写 0；商品从 p[4] 起' },
      { i: 4, name: 'goods', cn: '商品ID列表', type: 'int[]', variadic: true, note: '从 p[4] 到末尾，每个元素一个商品 ID；商品越多参数越长（实测 4/7/8/10/16/19/26…）' },
    ],
    block: { kind: 'if', end: 20722 },
    note: 'p[1] 才是商品来源（0=固定，1=变量），p[4..] 是商品 ID 列表（变量模式时这些值是变量号，每个变量存一个道具 ID）。后面 20720 交易成功 / 20721 未交易 / 20722 结束商店。实测参数长度 4/7/8/10…，商品越多越长。',
  },
  10730: {
    cn: '旅馆处理', category: 'shop', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'innType', cn: '旅馆类型', type: 'enum', values: { 0: '通常', 1: '休息', 2: '住宿' } },
      { i: 1, name: 'price', cn: '价格', type: 'int' },
      { i: 2, name: 'hasHandlers', cn: '使用旅馆事件', type: 'bool' },
    ],
    block: { kind: 'if', end: 20732 },
  },
  10740: {
    cn: '名字输入处理', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'actorId', cn: '角色ID', type: 'int' },
      { i: 1, name: 'charset', cn: '字符集', type: 'int' },
      { i: 2, name: 'useDefaultName', cn: '使用默认名字', type: 'bool' },
    ],
  },
  20710: { cn: '胜利时', category: 'battle', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20713 } },
  20711: { cn: '逃跑时', category: 'battle', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20713 } },
  20712: { cn: '失败时', category: 'battle', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20713 } },
  20713: { cn: '战斗结束', category: 'battle', engine: 'both', vanilla: false, params: [] },
  20720: { cn: '交易时', category: 'shop', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20722 } },
  20721: { cn: '不交易时', category: 'shop', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20722 } },
  20722: { cn: '商店结束', category: 'shop', engine: 'both', vanilla: false, params: [] },
  20730: { cn: '住宿时', category: 'shop', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20732 } },
  20731: { cn: '不住宿时', category: 'shop', engine: 'both', vanilla: false, params: [], block: { kind: 'if', end: 20732 } },
  20732: { cn: '旅馆结束', category: 'shop', engine: 'both', vanilla: false, params: [] },
};
