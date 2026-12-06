/** 补充：Player 没有 handler 或名字对不上的指令（纯数据标记/分支/扩展） */
export const OVERLAY_C = {
  10: { cn: '空指令', category: 'other', engine: 'both', vanilla: false, params: [], note: '@> 占位符。子块末尾插入用；运行时为空操作。' },
  20110: { cn: '显示文章（续行）', category: 'message', engine: 'both', vanilla: false, params: [], note: 'string=续行文本，必须紧跟 10110/20110。' },
  22410: { cn: '注释（续行）', category: 'flow', engine: 'both', vanilla: false, params: [], note: 'string=续行注释。' },
  12110: { cn: '标签', category: 'flow', engine: 'both', vanilla: true, params: [{ i: 0, name: 'labelId', cn: '标签编号', type: 'int', range: [1, 100] }] },
  13260: {
    cn: '显示战斗动画(战斗)', category: 'battle', engine: 'both', vanilla: true,
    params: [
      { i: 0, name: 'animationId', cn: '动画ID', type: 'int' },
      { i: 1, name: 'target', cn: '目标', type: 'int' },
      { i: 2, name: 'wait', cn: '等待完成', type: 'bool' },
      { i: 3, name: 'allies', cn: '我方', type: 'bool' },
    ],
  },
  2050: {
    cn: '调用移动动作(EasyRPG)', category: 'move', engine: 'both', vanilla: false,
    params: [
      { i: 0, name: 'eventId', cn: '事件ID', type: 'int' },
      { i: 1, name: 'actionId', cn: '动作ID', type: 'int' },
      { i: 2, name: 'wait', cn: '等待完成', type: 'bool' },
    ],
    note: 'EasyRPG 扩展，原版引擎无此指令。',
  },
  2052: {
    cn: '变量动画(EasyRPG)', category: 'system', engine: 'both', vanilla: false,
    params: [
      { i: 0, name: 'variableId', cn: '变量ID', type: 'var' },
      { i: 1, name: 'operation', cn: '操作', type: 'int' },
      { i: 2, name: 'valueMode', cn: '取值模式', type: 'int' },
      { i: 3, name: 'value', cn: '值', type: 'int' },
    ],
    note: 'EasyRPG 扩展。',
  },
  2058: { cn: '字符串图片菜单(EasyRPG)', category: 'picture', engine: 'both', vanilla: false, params: [], note: 'EasyRPG 扩展。' },
  3027: { cn: '追加移动路线(Maniac)', category: 'move', engine: 'both', vanilla: false, params: [], note: 'Maniac 扩展。' },
  3028: { cn: '编辑图块(Maniac)', category: 'map', engine: 'both', vanilla: false, params: [], note: 'Maniac 扩展。' },
  3029: { cn: '文本处理控制(Maniac)', category: 'message', engine: 'both', vanilla: false, params: [], note: 'Maniac 扩展。' },
};
