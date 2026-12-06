// 自包含检查：装到用户机器上的文件不得引用本机绝对路径或开发期目录。
// 这些文件会被复制到 skills 目录，换一台机器就必须仍然可用。
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..', 'skills', 'rpgmaker-lcf');
const BAD = [
  /[A-Za-z]:\\Users\\/,
  /[A-Za-z]:\\Games\\/,
  /[A-Za-z]:\\[^\s'"`]*\.REFERENCE/,
  /\.REFERENCE/,
  /\bE:\\/,
  /\bD:\\/,
];
const TARGETS = ['SKILL.md'];
for (const f of fs.readdirSync(path.join(root, 'references'))) {
  if (f.endsWith('.md')) TARGETS.push(path.join('references', f));
}

let bad = 0;
for (const rel of TARGETS) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const re of BAD) {
      if (re.test(line)) {
        bad++;
        console.log(`FAIL ${rel}:${i + 1}  ${line.trim()}`);
        break;
      }
    }
  });
}
if (bad) {
  console.log(`\n${bad} 处引用了本机路径或开发期目录。skill 必须自包含。`);
  process.exit(1);
}
console.log(`自包含检查通过（${TARGETS.length} 个文件，无本机绝对路径）`);
