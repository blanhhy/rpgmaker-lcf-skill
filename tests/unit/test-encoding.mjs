import { buildLosslessCodec } from '../../skills/rpgmaker-lcf/tools/lib/encoding.mjs';

let failures = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`  ok   ${name} ${extra}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${extra}`);
  }
};

for (const encName of ['cp936', 'cp932', 'cp949', 'cp950', 'cp1252']) {
  const t0 = Date.now();
  const codec = buildLosslessCodec(encName);
  const ms = Date.now() - t0;
  console.log(`\n== ${encName} (${ms}ms) ${JSON.stringify(codec.stats)}`);

  // 穷举：全部单字节 + 全部双字节组合，decode→encode 必须字节一致
  const all = new Uint8Array(256 + 256 * 256 * 2);
  let o = 0;
  for (let b = 0; b < 256; b++) all[o++] = b;
  for (let l = 0; l < 256; l++) for (let t = 0; t < 256; t++) {
    all[o++] = l;
    all[o++] = t;
  }
  const back = codec.encode(codec.decode(all));
  let bad = 0;
  for (let i = 0; i < all.length; i++) if (all[i] !== back[i]) bad++;
  check('穷举往返', bad === 0 && back.length === all.length, `len=${all.length} bad=${bad}`);

  // 可读性：正常文本必须原样
  const samples = {
    cp936: '你好，世界！这是一段测试文本',
    cp932: 'こんにちは、世界！テストです',
    cp949: '안녕하세요 세계',
    cp950: '你好，世界！這是一段測試文本',
    cp1252: 'Grüße, café — naïve',
  };
  const s = samples[encName];
  const rt = codec.decode(codec.encode(s));
  check('正常文本往返', rt === s, JSON.stringify(rt));

  // 不可表示字符必须抛错
  let threw = false;
  try {
    codec.encode('😀');
  } catch {
    threw = true;
  }
  check('不可表示抛错', threw);
}

// 真实脏数据：ウィンディを飼いたいんですが… 的 switches[15].name
const c936 = buildLosslessCodec('cp936');
const dirty = Uint8Array.of(0xb6, 0xb0, 0xc1, 0xac, 0xdd);
const dt = c936.decode(dirty);
check(
  '脏字节往返',
  Buffer.compare(Buffer.from(c936.encode(dt)), Buffer.from(dirty)) === 0,
  JSON.stringify(c936.display(dt)),
);

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
