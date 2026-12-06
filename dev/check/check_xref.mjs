import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 检查文档里的章节引用是否指向存在的章节：
//   `references/X.md` §N  → X.md 里必须有 §N
//   第 N 节                → 同一行最近出现的 `references/X.md`，没有则视为本文档
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKILL = path.join(ROOT, 'skills', 'rpgmaker-lcf');
const REF = path.join(SKILL, 'references');
const files = [
  path.join(SKILL, 'SKILL.md'),
  ...fs.readdirSync(REF).filter((f) => f.endsWith('.md')).map((f) => path.join(REF, f)),
];

/** 收集一个文件里的章节号："## 3." → 3，"### 4.2 选项" → 4.2。 */
function headings(file) {
  const out = new Set();
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^#{2,3}\s+(\d+(?:\.\d+)?)(?:[.．、]|\s)/);
    if (m) out.add(m[1]);
  }
  return out;
}

const cache = new Map();
function sectionsOf(file) {
  if (!cache.has(file)) cache.set(file, headings(file));
  return cache.get(file);
}

let bad = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const where = `${path.relative(ROOT, file)}:${i + 1}`;

    const mentions = [];
    for (const m of line.matchAll(/`?references\/([\w-]+\.md)`?/g)) {
      mentions.push({ name: m[1], index: m.index });
    }

    for (const m of line.matchAll(/§\s*(\d+(?:\.\d+)?)/g)) {
      const before = mentions.filter((x) => x.index < m.index).pop();
      const target = before ? path.join(REF, before.name) : file;
      const label = before ? `${before.name} §${m[1]}` : `§${m[1]}`;
      if (!fs.existsSync(target)) {
        console.log(`${where} MISSING FILE ${before.name}`);
        bad++;
      } else if (!sectionsOf(target).has(m[1])) {
        console.log(`${where} MISSING SECTION ${label}（现有 ${[...sectionsOf(target)].join(',')}）`);
        bad++;
      }
    }

    for (const m of line.matchAll(/第\s*(\d+(?:\.\d+)?)\s*节/g)) {
      const before = mentions.filter((x) => x.index < m.index).pop();
      const target = before ? path.join(REF, before.name) : file;
      const label = before ? `${before.name} 第 ${m[1]} 节` : `第 ${m[1]} 节`;
      if (!fs.existsSync(target)) {
        console.log(`${where} MISSING FILE ${before.name}`);
        bad++;
      } else if (!sectionsOf(target).has(m[1])) {
        console.log(`${where} MISSING SECTION ${label}（现有 ${[...sectionsOf(target)].join(',')}）`);
        bad++;
      }
    }
  });
}
console.log('bad refs:', bad);
process.exitCode = bad ? 1 : 0;
