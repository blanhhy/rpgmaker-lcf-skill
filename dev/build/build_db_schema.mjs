/**
 * 从 schema 生成 Skill 用的 data/db-schema.json。
 *
 * 输入：.work/schema/{fields,enums_raw,structs}.json（由 build_schema.py 生成）
 * 输出：data/db-schema.json
 *
 * 只读仓库内的 CSV 派生数据，不依赖本机任何其他目录。
 * 用法：node dev/build/build_db_schema.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORK = path.join(ROOT, '.work', 'schema');
const OUT = path.join(ROOT, 'skills', 'rpgmaker-lcf', 'data', 'db-schema.json');

const read = (n) => JSON.parse(fs.readFileSync(path.join(WORK, n), 'utf8'));

const fields = read('fields.json');
const enumsRaw = read('enums_raw.json');
const structList = read('structs.json');

/** snake_case → camelCase（liblcf CSV 的字段名与 rpgrt 的 JSON key 的唯一差异） */
const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

/** structs.csv → { 结构名: {file, base, hasIndex} } */
const structMeta = {};
for (const s of structList) {
  structMeta[s.structure] = {
    file: s.file || null,
    base: s.base || null,
    hasIndex: s.has_index === '1' ? true : s.has_index === '0' ? false : null,
  };
}

const structures = {};
for (const [name, list] of Object.entries(fields)) {
  const meta = structMeta[name] ?? { file: null, base: null, hasIndex: null };
  structures[name] = {
    file: meta.file,
    base: meta.base,
    hasIndex: meta.hasIndex,
    fields: list.map((f) => ({
      field: f.field,
      key: camel(f.field),
      index: f.index,
      type: f.type,
      default: f.default,
      size: f.size === '1' || f.size === 't' ? true : false,
      persist: f.persist === '1',
      is2k3: f.is2k3 === '1',
      comment: f.comment,
    })),
  };
}

// enums_raw.enums 是 { 结构: [[Entry, name, Value], ...] }，按结构→条目分组
const enums = {};
for (const [structure, rows] of Object.entries(enumsRaw.enums ?? {})) {
  const s = (enums[structure] ??= {});
  for (const [entry, name, value] of rows) {
    const e = (s[entry] ??= {});
    e[name] = Number(value);
  }
}

const doc = {
  _doc:
    '由 liblcf 格式表（rpgrt vendor/liblcf-csv）生成。' +
    'fields[].index 是 chunk id（hex 字符串），key 是 rpgrt JSON 里的字段名。' +
    'default 里 "a|b" 表示 2k|2k3 两套默认值。size=true 表示该字段是配对的长度/计数字段。' +
    'persist=true 表示等于默认值也要写。is2k3=true 表示仅 2k3。' +
    'structures[].file 是该结构所属文件（ldb/lmu/lsd/lmt），hasIndex 表示记录带 id。',
  structures,
  enums,
};

fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');
const fieldCount = Object.values(structures).reduce((n, s) => n + s.fields.length, 0);
console.log(
  `wrote ${path.relative(ROOT, OUT)}: ${Object.keys(structures).length} 结构 / ${fieldCount} 字段 / ${Object.keys(enums).length} 枚举组`
);
