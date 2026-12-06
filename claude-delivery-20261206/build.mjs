// build.mjs — tsc 已把 src/*.ts 编译到 dist/js/*.js（保留 ES 模块与裸模块名 three / @dimforge/rapier3d-compat，
// 由 index.html 的 import map 解析）。这里只负责把 index.html 放进 dist，得到可直接静态托管的目录。
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
copyFileSync('index.html', 'dist/index.html');
console.log('✔ dist/ 就绪：把整个 dist 目录丢到任意静态托管即可（GitHub Pages / Cloudflare Pages / 本地 npm run serve）');
