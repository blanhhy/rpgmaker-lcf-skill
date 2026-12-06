// 第三方依赖的打包入口。`npm run build:vendor` 用 esbuild 把它连同 rpgrt / iconv-lite /
// chardet 一起打成同目录下的 deps.mjs（单文件，无 node_modules）。
// 改依赖版本后重跑构建，不要手改 deps.mjs。
export * from 'rpgrt';
export { default as chardet } from 'chardet';
export { default as iconv } from 'iconv-lite';
