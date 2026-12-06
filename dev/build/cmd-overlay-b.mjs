/** 事件指令语义覆盖层 B：地图/移动/画面/图片/音频/流程/战斗 */
export const OVERLAY_B = {
  // ───────────── 位置/传送 ─────────────
  10810: {
    cn: '场所移动', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'mapId', cn: '地图ID', type: 'int' },
      { i: 1, name: 'x', cn: 'X坐标', type: 'int' },
      { i: 2, name: 'y', cn: 'Y坐标', type: 'int' },
      { i: 3, name: 'direction', cn: '朝向', type: 'enum', values: { 0: '保持', 2: '下', 4: '左', 6: '右', 8: '上' } },
    ],
    note: 'direction 源码是 p3-1（0 表示不改）。地图 ID 0 表示不换地图。',
  },
  10820: {
    cn: '记忆场所', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'varMapId', cn: '地图ID变量', type: 'var' },
      { i: 1, name: 'varX', cn: 'X变量', type: 'var' },
      { i: 2, name: 'varY', cn: 'Y变量', type: 'var' },
    ],
  },
  10830: {
    cn: '回忆场所', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'varMapId', cn: '地图ID变量', type: 'var' },
      { i: 1, name: 'varX', cn: 'X变量', type: 'var' },
      { i: 2, name: 'varY', cn: 'Y变量', type: 'var' },
    ],
  },
  10840: { cn: '上下交通工具', category: 'map', engine: 'both', vanilla: true, params: [] },
  10850: {
    cn: '设定交通工具位置', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'vehicle', cn: '交通工具', type: 'enum', values: { 0: '小船', 1: '大船', 2: '飞空艇' } },
      { i: 1, name: 'valueMode', cn: '坐标取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'mapId', cn: '地图ID', type: 'int' },
      { i: 3, name: 'x', cn: 'X', type: 'int' },
      { i: 4, name: 'y', cn: 'Y', type: 'int' },
    ],
  },
  10860: {
    cn: '设定事件位置', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'eventId', cn: '事件ID', type: 'int', note: '10005=本事件' },
      { i: 1, name: 'valueMode', cn: '坐标取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 2, name: 'x', cn: 'X', type: 'int' },
      { i: 3, name: 'y', cn: 'Y', type: 'int' },
      { i: 4, name: 'direction', cn: '朝向', type: 'enum', values: { 0: '保持', 2: '下', 4: '左', 6: '右', 8: '上' }, note: '仅常量模式下立即生效' },
    ],
  },
  10870: { cn: '交换事件位置', category: 'map', engine: 'both', vanilla: true, params: [{ i: 0, name: 'eventA', cn: '事件A', type: 'int' }, { i: 1, name: 'eventB', cn: '事件B', type: 'int' }] },
  10910: {
    cn: '取得地形ID', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'valueMode', cn: '坐标取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 1, name: 'x', cn: 'X', type: 'int' },
      { i: 2, name: 'y', cn: 'Y', type: 'int' },
      { i: 3, name: 'variableId', cn: '存入变量', type: 'var' },
    ],
  },
  10920: {
    cn: '取得事件ID', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'valueMode', cn: '坐标取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 1, name: 'x', cn: 'X', type: 'int' },
      { i: 2, name: 'y', cn: 'Y', type: 'int' },
      { i: 3, name: 'variableId', cn: '存入变量', type: 'var' },
    ],
  },

  // ───────────── 画面 ─────────────
  11010: { cn: '淡出画面', category: 'screen', engine: 'both', vanilla: true, params: [{ i: 0, name: 'transition', cn: '转场', type: 'int' }] },
  11020: { cn: '淡入画面', category: 'screen', engine: 'both', vanilla: true, params: [{ i: 0, name: 'transition', cn: '转场', type: 'int' }] },
  11030: {
    cn: '画面色调', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'red', cn: '红', type: 'int', range: [0, 200], note: '百分比，100=不变；0=完全去掉红色' },
      { i: 1, name: 'green', cn: '绿', type: 'int', range: [0, 200], note: '百分比，100=不变' },
      { i: 2, name: 'blue', cn: '蓝', type: 'int', range: [0, 200], note: '百分比，100=不变' },
      { i: 3, name: 'saturation', cn: '饱和度', type: 'int', range: [0, 200], note: '百分比，100=不变；0=灰阶；>100 更鲜艳' },
      { i: 4, name: 'duration', cn: '时间(0.1秒)', type: 'int' },
      { i: 5, name: 'wait', cn: '等待完成', type: 'bool' },
    ],
    note: '四项都是 0~200 的百分比，100 表示该项不改变。四项全写 0 是黑屏；要恢复原色写四个 100。',
  },
  11040: {
    cn: '画面闪烁', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'red', cn: '红', type: 'int', range: [0, 31] },
      { i: 1, name: 'green', cn: '绿', type: 'int', range: [0, 31] },
      { i: 2, name: 'blue', cn: '蓝', type: 'int', range: [0, 31] },
      { i: 3, name: 'value', cn: '强度', type: 'int', range: [0, 31] },
      { i: 4, name: 'duration', cn: '时间(0.1秒)', type: 'int', range: [0, 1000] },
      { i: 5, name: 'wait', cn: '等待完成', type: 'bool' },
      { i: 6, name: 'flashType', cn: '闪烁方式', type: 'enum', values: { 0: '单次闪烁', 1: '开始闪烁（持续）', 2: '结束闪烁' }, since: '2k3' },
    ],
    note: '四个颜色分量都是 0~31。方式 1 会让画面一直闪到执行方式 2 为止，可用于边闪边演。',
  },
  11050: {
    cn: '画面震动', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'strength', cn: '强度', type: 'int', range: [1, 9] },
      { i: 1, name: 'speed', cn: '速度', type: 'int', range: [1, 9] },
      { i: 2, name: 'duration', cn: '时间(0.1秒)', type: 'int', range: [0, 1000] },
      { i: 3, name: 'wait', cn: '等待完成', type: 'bool' },
      { i: 4, name: 'shakeType', cn: '震动方式', type: 'enum', values: { 0: '单次震动', 1: '开始震动（持续）', 2: '结束震动' }, since: '2k3' },
    ],
    note: '时间写 0 等同于结束震动。方式 1 会一直震到执行方式 2 为止。',
  },
  11060: {
    cn: '画面滚动', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'mode', cn: '模式', type: 'enum', values: { 0: '锁定玩家', 1: '解除锁定', 2: '滚动', 3: '复位' } },
      { i: 1, name: 'direction', cn: '方向', type: 'enum', values: { 2: '下', 4: '左', 6: '右', 8: '上' } },
      { i: 2, name: 'distance', cn: '距离', type: 'int' },
      { i: 3, name: 'speed', cn: '速度', type: 'int', range: [1, 6] },
      { i: 4, name: 'wait', cn: '等待完成', type: 'bool' },
    ],
  },
  11070: {
    cn: '天气效果', category: 'screen', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'type', cn: '类型', type: 'enum', values: { 0: '无', 1: '雨', 2: '雪', 3: '雾' } },
      { i: 1, name: 'strength', cn: '强度', type: 'int', range: [0, 3] },
    ],
  },

  // ───────────── 图片 ─────────────
  11110: {
    cn: '显示图片', category: 'picture', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'pictureId', cn: '图片ID', type: 'int', range: [1, 1000] },
      { i: 1, name: 'positionMode', cn: '坐标模式/原点', type: 'bitfield', note: '低8位=取值模式(0常量/1变量)；高8位=Maniac 原点(0左上/1居中/2右上/3左下/4右下/5上中/6下中/7左中/8右中)' },
      { i: 2, name: 'x', cn: 'X坐标', type: 'int', range: [-640, 960] },
      { i: 3, name: 'y', cn: 'Y坐标', type: 'int', range: [-480, 720] },
      { i: 4, name: 'fixedToMap', cn: '固定在地图', type: 'bool' },
      { i: 5, name: 'magnifyWidth', cn: '缩放X(%)', type: 'int', range: [0, 2000] },
      { i: 6, name: 'topTransparency', cn: '不透明度(%)', type: 'int', range: [0, 100] },
      { i: 7, name: 'useTransparentColor', cn: '使用透明色', type: 'bool' },
      { i: 8, name: 'red', cn: '红', type: 'int', range: [0, 200] },
      { i: 9, name: 'green', cn: '绿', type: 'int', range: [0, 200] },
      { i: 10, name: 'blue', cn: '蓝', type: 'int', range: [0, 200] },
      { i: 11, name: 'saturation', cn: '饱和度', type: 'int', range: [0, 200] },
      { i: 12, name: 'effectMode', cn: '特效', type: 'enum', values: { 0: '无', 1: '旋转', 2: '正弦波' } },
      { i: 13, name: 'effectPower', cn: '特效强度', type: 'int' },
      { i: 14, name: 'bottomTransparency', cn: '下部不透明度/flags', type: 'bitfield', note: '低8位=下部不透明度(2k3<1.12)；高8位=Maniac flags' },
      { i: 15, name: 'effectDivisor', cn: '特效除数', type: 'int' },
      { i: 16, name: 'effectBitfield', cn: '特效位域', type: 'bitfield', note: '低4位=强度取值模式，次4位=除数取值模式' },
      { i: 17, name: 'bitfield17', cn: '取值模式位域', type: 'bitfield', note: '低8位=图片ID取值模式；>>3 控制 RGB/S 取值模式' },
      { i: 18, name: 'nameCharsToReplace', cn: '文件名替换字符数', type: 'int' },
      { i: 19, name: 'nameReplaceVarId', cn: '文件名替换变量', type: 'var' },
      { i: 20, name: 'scaleBitfield', cn: '缩放/高度位域', type: 'bitfield' },
      { i: 21, name: 'topTransMode', cn: '不透明度取值模式', type: 'int' },
      { i: 22, name: 'spritesheetCols', cn: '精灵表列数', type: 'int' },
      { i: 23, name: 'spritesheetRows', cn: '精灵表行数', type: 'int' },
      { i: 24, name: 'spritesheetMode', cn: '精灵表模式', type: 'int' },
      { i: 25, name: 'spritesheetSpeed', cn: '精灵表速度/帧', type: 'int' },
      { i: 26, name: 'spritesheetOnce', cn: '精灵表播放一次', type: 'bool' },
      { i: 27, name: 'mapLayer', cn: '地图图层', type: 'enum', values: { 0: '远景', 1: '玩家下tile', 2: '玩家下事件', 3: '与玩家同级', 4: '玩家上tile', 5: '玩家上事件', 6: '天气', 7: '动画', 8: '消息窗', 9: '计时器' } },
      { i: 28, name: 'battleLayer', cn: '战斗图层', type: 'enum', values: { 0: '背景', 3: '战斗者', 6: '天气', 8: '窗口', 9: '计时器' } },
      { i: 29, name: 'flags', cn: 'flags', type: 'bitfield' },
    ],
    note: '2k3 原版只写 14 个参数（到 p13）；p14 起是 2k3 1.12+ 与 Maniac。图片名在 string 字段（不含扩展名）。',
  },
  11120: {
    cn: '移动图片', category: 'picture', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'pictureId', cn: '图片ID', type: 'int' },
      { i: 1, name: 'positionMode', cn: '坐标模式/原点', type: 'bitfield' },
      { i: 2, name: 'x', cn: 'X坐标', type: 'int' },
      { i: 3, name: 'y', cn: 'Y坐标', type: 'int' },
      { i: 4, name: 'effectBitfield', cn: '特效取值位域', type: 'bitfield', note: 'Maniac 专用：低4位=特效强度取值模式，次4位=特效除数取值模式；原版不读' },
      { i: 5, name: 'magnifyWidth', cn: '缩放X(%)', type: 'int' },
      { i: 6, name: 'topTransparency', cn: '不透明度(%)', type: 'int' },
      { i: 7, name: 'effectDivisor', cn: '特效除数', type: 'int', note: 'Maniac 专用；原版不读' },
      { i: 8, name: 'red', cn: '红', type: 'int' },
      { i: 9, name: 'green', cn: '绿', type: 'int' },
      { i: 10, name: 'blue', cn: '蓝', type: 'int' },
      { i: 11, name: 'saturation', cn: '饱和度', type: 'int' },
      { i: 12, name: 'effectMode', cn: '特效', type: 'enum', values: { 0: '无', 1: '旋转', 2: '正弦波' } },
      { i: 13, name: 'effectPower', cn: '特效强度', type: 'int' },
      { i: 14, name: 'duration', cn: '移动时间(0.1秒)', type: 'int' },
      { i: 15, name: 'options', cn: '选项', type: 'bitfield', note: '!=0 表示等待完成' },
      { i: 16, name: 'bottomTransparency', cn: '下部不透明度/flags', type: 'bitfield' },
      { i: 17, name: 'bitfield17', cn: '取值模式位域', type: 'bitfield', note: '低8位=图片ID模式；>=4096 时 >>3 控制颜色' },
      { i: 18, name: 'nameCharsToReplace', cn: '文件名替换字符数', type: 'int' },
      { i: 19, name: 'nameReplaceVarId', cn: '文件名替换变量', type: 'var' },
      { i: 20, name: 'scaleBitfield', cn: '缩放位域', type: 'bitfield' },
      { i: 21, name: 'topTransMode', cn: '不透明度取值模式', type: 'int' },
    ],
    note: '原版 2k/2k3 只写 15 个参数（到 p14）。',
  },
  11130: {
    cn: '消除图片', category: 'picture', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'pictureId', cn: '图片ID', type: 'int' },
      { i: 1, name: 'idType', cn: '消除方式', type: 'enum', values: { 0: '指定ID', 1: 'ID取自变量', 2: '范围', 3: '范围(变量)', 4: '间接变量', 5: '全部' } },
      { i: 2, name: 'pictureIdMax', cn: '结束ID', type: 'int' },
    ],
  },
  11210: {
    cn: '显示战斗动画', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'animationId', cn: '动画ID', type: 'int' },
      { i: 1, name: 'targetEventId', cn: '目标事件ID', type: 'int', note: '10005=本事件' },
      { i: 2, name: 'wait', cn: '等待完成', type: 'bool' },
      { i: 3, name: 'global', cn: '全体', type: 'bool' },
    ],
  },

  // ───────────── 角色/事件表现 ─────────────
  11310: { cn: '玩家显示状态', category: 'screen', engine: 'both', vanilla: true, params: [{ i: 0, name: 'visible', cn: '显示', type: 'bool' }] },
  11320: {
    cn: '闪烁角色', category: 'actor', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'eventId', cn: '事件ID', type: 'int', note: '10001 玩家、10005 本事件' },
      { i: 1, name: 'red', cn: '红', type: 'int', range: [0, 31] },
      { i: 2, name: 'green', cn: '绿', type: 'int', range: [0, 31] },
      { i: 3, name: 'blue', cn: '蓝', type: 'int', range: [0, 31] },
      { i: 4, name: 'power', cn: '强度', type: 'int', range: [0, 31], note: '越大越明显，31 最明显' },
      { i: 5, name: 'duration', cn: '时间(0.1秒)', type: 'int', range: [0, 1000] },
      { i: 6, name: 'wait', cn: '等待完成', type: 'bool' },
    ],
  },
  11330: {
    cn: '移动事件', category: 'move', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'eventId', cn: '事件ID', type: 'int', note: '10001=玩家 10005=本事件' },
      { i: 1, name: 'moveFrequency', cn: '移动频率', type: 'int', range: [1, 8], note: '0 或 >8 会被当 6' },
      { i: 2, name: 'flags', cn: '标志', type: 'bitfield', note: 'bit0=重复(循环执行)，bit8-11(即第3个4位组)=事件ID取值模式' },
      { i: 3, name: 'skippable', cn: '可被跳过', type: 'bool' },
      { i: 4, name: 'route', cn: '移动路线', type: 'moveRoute', note: '从这里开始是打包的移动指令字节流，不是 string 字段' },
    ],
    note: '移动路线编码：每个移动指令 = 1 个 int 的 command_id；32/33(开关ON/OFF) 后跟 1 个 BER 变长整数；34(换行走图) 后跟「BER 长度 + 该长度的字节值 + 1 个 BER」；35(播放SE) 后跟「BER 长度 + 字节值 + 3 个 BER」。其余指令(0~31,36~41)无参数。BER 规则：value<<=7 | (b&0x7F)，b&0x80 表示还有下一字节。',
  },
  11340: { cn: '等待移动结束', category: 'move', engine: 'both', vanilla: true, params: [] },
  11350: { cn: '停止所有移动', category: 'move', engine: 'both', vanilla: true, params: [] },
  11410: {
    cn: '等待', category: 'flow', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'duration', cn: '时间(0.1秒)', type: 'int' },
      { i: 1, name: 'waitType', cn: '等待类型(Maniac)', type: 'int', note: '0=时间 1=按键 2=变量' },
      { i: 2, name: 'valueMode', cn: '取值模式(Maniac)', type: 'int' },
    ],
  },

  // ───────────── 音频 ─────────────
  11510: {
    cn: '播放BGM', category: 'audio', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'fadein', cn: '淡入(毫秒)', type: 'int' },
      { i: 1, name: 'volume', cn: '音量', type: 'int' },
      { i: 2, name: 'tempo', cn: '节拍', type: 'int' },
      { i: 3, name: 'balance', cn: '左右平衡', type: 'int' },
    ],
    note: 'string=BGM 文件名（空或 "(OFF)" 表示停止）。实测默认 [0,100,100,50]。',
  },
  11520: { cn: 'BGM淡出', category: 'audio', engine: 'both', vanilla: true, params: [{ i: 0, name: 'fadeout', cn: '淡出时间(秒)', type: 'int' }] },
  11530: { cn: '记忆BGM', category: 'audio', engine: 'both', vanilla: true, params: [] },
  11540: { cn: '播放记忆的BGM', category: 'audio', engine: 'both', vanilla: true, params: [] },
  11550: {
    cn: '播放SE', category: 'audio', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'volume', cn: '音量', type: 'int' },
      { i: 1, name: 'tempo', cn: '节拍', type: 'int' },
      { i: 2, name: 'balance', cn: '左右平衡', type: 'int' },
    ],
    note: 'string=SE 文件名。实测默认 [100,100,50]。',
  },
  11560: {
    cn: '播放影片', category: 'audio', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'valueMode', cn: '坐标取值', type: 'enum', values: { 0: '常量', 1: '变量' } },
      { i: 1, name: 'x', cn: 'X', type: 'int' },
      { i: 2, name: 'y', cn: 'Y', type: 'int' },
      { i: 3, name: 'width', cn: '宽', type: 'int' },
      { i: 4, name: 'height', cn: '高', type: 'int' },
    ],
    note: '影片文件名在 string 字段。',
  },
  11610: {
    cn: '按键输入处理', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'variableId', cn: '存入变量', type: 'var' },
      { i: 1, name: 'wait', cn: '等待按键', type: 'bool' },
      { i: 2, name: 'oldDirectionMask', cn: '方向键(旧版位掩码)', type: 'bool', note: '2k<1.50 / 2k3<1.05 用；非 0 表示四方向都接受' },
      { i: 3, name: 'decisionKey', cn: '确定键', type: 'bool' },
      { i: 4, name: 'cancelKey', cn: '取消键', type: 'bool' },
      { i: 5, name: 'shiftKey', cn: 'Shift键', type: 'bool' },
      { i: 6, name: 'downKey', cn: '下键', type: 'bool' },
      { i: 7, name: 'leftKey', cn: '左键', type: 'bool' },
      { i: 8, name: 'rightKey', cn: '右键', type: 'bool' },
      { i: 9, name: 'upKey', cn: '上键', type: 'bool' },
    ],
    note: '标准 10 参布局（2k>=1.50 与 2k3>=1.05）。p[2] 只对旧版(2k<1.50/2k3<1.05)有效，非 0 表示四方向都接受；新版用 p[6..9] 逐键。按键写入变量的编码见 events 模块「按键输入处理」。',
  },

  // ───────────── 地图属性 ─────────────
  11710: { cn: '更改地图图块组', category: 'map', engine: 'both', vanilla: true, params: [{ i: 0, name: 'chipsetId', cn: '图块组ID', type: 'int' }] },
  11720: {
    cn: '更改远景图', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'scrollHorz', cn: '水平滚动', type: 'bool' },
      { i: 1, name: 'scrollVert', cn: '垂直滚动', type: 'bool' },
      { i: 2, name: 'autoHorz', cn: '水平自动滚动', type: 'bool' },
      { i: 3, name: 'autoHorzSpeed', cn: '水平速度', type: 'int' },
      { i: 4, name: 'autoVert', cn: '垂直自动滚动', type: 'bool' },
      { i: 5, name: 'autoVertSpeed', cn: '垂直速度', type: 'int' },
    ],
    note: '远景图名在 string 字段。',
  },
  11740: { cn: '更改遇敌步数', category: 'map', engine: 'both', vanilla: true, params: [{ i: 0, name: 'steps', cn: '步数', type: 'int' }] },
  11750: {
    cn: '替换图块', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'upperLayer', cn: '上层', type: 'bool' },
      { i: 1, name: 'oldTileId', cn: '原图块ID', type: 'int' },
      { i: 2, name: 'newTileId', cn: '新图块ID', type: 'int' },
    ],
  },
  11810: {
    cn: '设定传送点', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'useCurrentMap', cn: '使用当前地图', type: 'bool' },
      { i: 1, name: 'mapId', cn: '地图ID', type: 'int' },
      { i: 2, name: 'x', cn: 'X', type: 'int' },
      { i: 3, name: 'y', cn: 'Y', type: 'int' },
      { i: 4, name: 'switchOn', cn: '打开开关', type: 'bool' },
      { i: 5, name: 'switchId', cn: '开关ID', type: 'switch' },
    ],
  },
  11820: { cn: '更改传送许可', category: 'system', engine: 'both', vanilla: true, params: [{ i: 0, name: 'allowed', cn: '允许', type: 'bool' }] },
  11830: {
    cn: '设定逃脱点', category: 'map', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'mapId', cn: '地图ID', type: 'int' },
      { i: 1, name: 'x', cn: 'X', type: 'int' },
      { i: 2, name: 'y', cn: 'Y', type: 'int' },
      { i: 3, name: 'switchOn', cn: '打开开关', type: 'bool' },
      { i: 4, name: 'switchId', cn: '开关ID', type: 'switch' },
    ],
  },
  11840: { cn: '更改逃脱许可', category: 'system', engine: 'both', vanilla: true, params: [{ i: 0, name: 'allowed', cn: '允许', type: 'bool' }] },

  // ───────────── 系统菜单 ─────────────
  11910: {
    cn: '打开存档画面', category: 'system', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'systemFunction', cn: '系统功能(Maniac)', type: 'enum', values: { 0: '存档', 1: '读档', 2: '菜单', 3: '全屏', 4: '设置', 5: '调试', 6: '许可信息', 7: '回到标题' } },
      { i: 1, name: 'valueMode', cn: '取值模式', type: 'int' },
      { i: 2, name: 'value', cn: '值', type: 'int' },
      { i: 3, name: 'isDbActor', cn: '按数据库角色', type: 'int' },
      { i: 4, name: 'actorIndex', cn: '角色索引', type: 'int' },
    ],
  },
  11930: { cn: '更改存档许可', category: 'system', engine: 'both', vanilla: true, params: [{ i: 0, name: 'allowed', cn: '允许', type: 'bool' }] },
  11950: { cn: '打开菜单画面', category: 'system', engine: 'both', vanilla: true, params: [] },
  11960: { cn: '更改菜单许可', category: 'system', engine: 'both', vanilla: true, params: [{ i: 0, name: 'allowed', cn: '允许', type: 'bool' }] },

  // ───────────── 流程控制 ─────────────
  12010: {
    cn: '条件分歧', category: 'flow', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'type', cn: '条件类型', type: 'enum', values: { 0: '开关', 1: '变量', 2: '计时器1', 3: '金钱', 4: '道具', 5: '角色', 6: '事件/角色朝向', 7: '交通工具', 8: '确定键触发', 9: 'BGM已播放完', 10: '计时器2(2k3)', 11: '2k3系统(2k3)', 12: 'Maniac其他', 13: 'Maniac开关间接', 14: 'Maniac变量间接', 15: 'Maniac字符串', 16: 'Maniac表达式' } },
      { i: 1, name: 'arg1', cn: '参数1', type: 'any' },
      { i: 2, name: 'arg2', cn: '参数2', type: 'any' },
      { i: 3, name: 'arg3', cn: '参数3', type: 'any' },
      { i: 4, name: 'compare', cn: '比较运算符', type: 'enum', values: { 0: '等于', 1: '大于等于', 2: '小于等于', 3: '大于', 4: '小于', 5: '不等于' } },
      { i: 5, name: 'hasElse', cn: '存在否则分支', type: 'bool', note: '编辑器据此判断要不要显示「否则」分支；写入时必须与实际是否存在 22010 一致（实测 100% 相关，无例外）' },
    ],
    block: { kind: 'if', else: 22010, end: 22011 },
    note: '按 type 解释参数：0 开关 → p1=开关ID,p2=期望值(0=开,1=关)；1 变量 → p1=变量ID,p2=取值模式(0常量/1变量),p3=值或变量号,p4=比较符；2 计时器1 → p1=秒,p2=比较(0>=,1<=)；3 金钱 → p1=金额,p2=比较(0>=,1<=)；4 道具 → p1=道具ID,p2=比较(0=持有,1=未持有)；5 角色 → p1=角色ID,p2=子类型(0在队/1名字/2等级/3HP/4技能/5装备/6状态),p3=值，子类型 1(名字) 时名字在 string；6 朝向 → p1=事件ID,p2=朝向(2下/4左/6右/8上),p3=取值模式；7 交通工具 → p1=0船/1大船/2飞空艇；8 确定键触发本事件；9 BGM 至少播放完一遍；10 计时器2；11 2k3 → p1=0有存档/1测试模式/2ATB等待/3全屏。',
  },
  12110: { cn: '标签', category: 'flow', engine: 'both', vanilla: true, params: [{ i: 0, name: 'labelId', cn: '标签编号', type: 'int' }] },
  12120: { cn: '跳跃至标签', category: 'flow', engine: 'both', vanilla: true, params: [{ i: 0, name: 'labelId', cn: '标签编号', type: 'int' }] },
  12210: { cn: '循环', category: 'flow', engine: 'both', vanilla: true, params: [], block: { kind: 'loop', end: 22210 }, note: 'Maniac 下参数 >=5 时为计数循环（p0=类型,p1=位域,p2=起始,p3=结束,p4=计数变量）。' },
  12220: { cn: '中断循环', category: 'flow', engine: 'both', vanilla: true, params: [] },
  22210: { cn: '循环结束', category: 'flow', engine: 'both', vanilla: false, params: [] },
  12310: { cn: '结束事件处理', category: 'flow', engine: 'both', vanilla: true, params: [] },
  12320: { cn: '暂时消除事件', category: 'flow', engine: 'both', vanilla: true, params: [] },
  12330: {
    cn: '呼叫事件', category: 'flow', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'callType', cn: '调用类型', type: 'enum', values: { 0: '公共事件', 1: '地图事件', 2: '间接', 3: 'Maniac公共事件(变量)', 4: 'Maniac公共事件(间接)' } },
      { i: 1, name: 'eventId', cn: '事件ID', type: 'int' },
      { i: 2, name: 'eventPage', cn: '事件页', type: 'int' },
    ],
  },
  12410: { cn: '注释', category: 'flow', engine: 'both', vanilla: true, params: [], note: '正文在 string 字段；后续 22410 为续行。' },
  22410: { cn: '注释（续行）', category: 'flow', engine: 'both', vanilla: false, params: [] },
  12420: { cn: 'Game Over', category: 'flow', engine: 'both', vanilla: true, params: [] },
  12510: { cn: '返回标题画面', category: 'flow', engine: 'both', vanilla: true, params: [] },
  22010: { cn: '除此以外', category: 'flow', engine: 'both', vanilla: false, params: [] },
  22011: { cn: '分歧结束', category: 'flow', engine: 'both', vanilla: false, params: [] },

  // ───────────── 战斗 ─────────────
  13110: {
    cn: '增减敌人HP', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'enemyIndex', cn: '敌人索引', type: 'int', note: '0 基（敌群中的序号-1）' },
      { i: 1, name: 'remove', cn: '减少', type: 'bool' },
      { i: 2, name: 'valueMode', cn: '数值模式', type: 'enum', values: { 0: '常量', 1: '变量', 2: '百分比' } },
      { i: 3, name: 'value', cn: '数值', type: 'int' },
      { i: 4, name: 'lethal', cn: '可致死', type: 'bool' },
    ],
  },
  13120: {
    cn: '增减敌人MP', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'enemyIndex', cn: '敌人索引', type: 'int' },
      { i: 1, name: 'remove', cn: '减少', type: 'bool' },
      { i: 2, name: 'valueMode', cn: '数值模式', type: 'enum', values: { 0: '常量', 1: '变量', 2: '百分比' } },
      { i: 3, name: 'value', cn: '数值', type: 'int' },
    ],
  },
  13130: {
    cn: '增减敌人状态', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'enemyIndex', cn: '敌人索引', type: 'int' },
      { i: 1, name: 'remove', cn: '解除', type: 'bool' },
      { i: 2, name: 'stateId', cn: '状态ID', type: 'int' },
    ],
  },
  13150: { cn: '显示隐藏敌人', category: 'battle', engine: 'both', vanilla: true, params: [{ i: 0, name: 'enemyIndex', cn: '敌人索引', type: 'int' }] },
  13210: { cn: '更改战斗背景', category: 'battle', engine: 'both', vanilla: true, params: [], note: '背景名在 string 字段。' },
  13260: {
    cn: '显示战斗动画(战斗)', category: 'battle', engine: '2k3', vanilla: true,
    params: [
      { i: 0, name: 'animationId', cn: '动画ID', type: 'int' },
      { i: 1, name: 'target', cn: '目标', type: 'int' },
      { i: 2, name: 'wait', cn: '等待完成', type: 'bool' },
      { i: 3, name: 'allies', cn: '我方', type: 'bool' },
    ],
  },
  13310: {
    cn: '条件分歧(战斗)', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'type', cn: '条件类型', type: 'enum', values: { 0: '开关', 1: '变量', 2: '敌群', 3: '回合', 4: '敌人HP', 5: '角色HP', 6: '角色状态', 7: '角色指令' } },
      { i: 1, name: 'arg1', cn: '参数1', type: 'any' },
      { i: 2, name: 'arg2', cn: '参数2', type: 'any' },
      { i: 3, name: 'arg3', cn: '参数3', type: 'any' },
      { i: 4, name: 'compare', cn: '比较', type: 'enum', values: { 0: '等于', 1: '大于等于', 2: '小于等于', 3: '大于', 4: '小于', 5: '不等于' } },
      { i: 5, name: 'hasElse', cn: '存在否则分支', type: 'bool', note: '同 12010：必须与实际是否存在 23310 一致' },
    ],
    block: { kind: 'if', else: 23310, end: 23311 },
  },
  23310: { cn: '除此以外(战斗)', category: 'battle', engine: 'both', vanilla: false, params: [] },
  23311: { cn: '分歧结束(战斗)', category: 'battle', engine: 'both', vanilla: false, params: [] },
  13410: { cn: '战斗中断', category: 'battle', engine: 'both', vanilla: true, params: [] },

  // ───────────── 2k3 专有 ─────────────
  1005: { cn: '呼叫公共事件', category: 'flow', engine: '2k3', vanilla: true, params: [{ i: 0, name: 'commonEventId', cn: '公共事件ID', type: 'int' }] },
  1006: {
    cn: '强制逃跑', category: 'battle', engine: '2k3', vanilla: true,
    params: [
      { i: 0, name: 'mode', cn: '模式', type: 'int' },
      { i: 1, name: 'enemyIndex', cn: '敌人索引', type: 'int' },
      { i: 2, name: 'check', cn: '检查', type: 'bool' },
    ],
  },
  1007: {
    cn: '启用连击', category: 'battle', engine: '2k3', vanilla: true,
    params: [
      { i: 0, name: 'actorId', cn: '角色ID', type: 'int' },
      { i: 1, name: 'commandId', cn: '指令ID', type: 'int' },
      { i: 2, name: 'multiple', cn: '连击数', type: 'int' },
    ],
  },
  1008: {
    cn: '更改职业', category: 'actor', engine: '2k3', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'classId', cn: '职业ID', type: 'int', note: '0=无职业' },
      { i: 3, name: 'level1', cn: '等级重置为1', type: 'bool' },
      { i: 4, name: 'skillMode', cn: '技能', type: 'enum', values: { 0: '不变', 1: '替换', 2: '追加' } },
      { i: 5, name: 'paramMode', cn: '能力值', type: 'enum', values: { 0: '不变', 1: '减半', 2: '等级1', 3: '当前等级' } },
      { i: 6, name: 'showMessage', cn: '显示讯息', type: 'bool' },
    ],
    note: '2k3 专有。class_id=p2(0=无职业)，level1=p3>0，skill_mode=p4，param_mode=p5，show_msg=p6，共 7 参。',
  },
  1009: {
    cn: '更改战斗指令', category: 'battle', engine: '2k3', vanilla: true,
    params: [
      { i: 0, name: 'addressing', cn: '角色范围', type: 'enum', values: { 0: '队伍全体', 1: '指定角色', 2: '变量指定角色' } },
      { i: 1, name: 'actorId', cn: '角色ID/变量ID', type: 'int' },
      { i: 2, name: 'commandId', cn: '指令组ID', type: 'int' },
      { i: 3, name: 'add', cn: '追加', type: 'bool', note: 'false=替换' },
    ],
    note: '2k3 专有。cmd_id=p2，add=p3!=0，共 4 参。',
  },
  5001: { cn: '打开读档画面', category: 'system', engine: '2k3', vanilla: true, params: [] },
  5002: { cn: '退出游戏', category: 'system', engine: '2k3', vanilla: true, params: [] },
  5003: { cn: '切换ATB模式', category: 'battle', engine: '2k3', vanilla: true, params: [] },
  5004: { cn: '切换全屏', category: 'system', engine: '2k3', vanilla: true, params: [] },
  5005: { cn: '打开视频设置', category: 'system', engine: '2k3', vanilla: true, params: [] },
};
