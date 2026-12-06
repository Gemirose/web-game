/**
 * textures.ts — 全部程序化贴图（Canvas 绘制），不依赖任何外部图片，静态托管零资源。
 * 色彩定调：湿冷青蓝为主，砖墙与灯光用暖金/沙色作对比。
 */
import * as THREE from 'three';

function rng(seed: number) {                       // mulberry32：固定种子 → 每次打开都一样
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
function tex(c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/** 可平铺的值噪声（格点哈希 + 平滑插值），size 为格数 */
function tileNoise(size: number, cells: number, r: () => number): (x: number, y: number) => number {
  const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = (x / size) * cells, fy = (y / size) * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
    const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

/** 冷灰混凝土：低频斑驳 + 细颗粒，1 米一张 */
export function concreteTexture(size = 256): THREE.CanvasTexture {
  const [c, x] = mk(size, size), r = rng(11);
  const n1 = tileNoise(size, 4, r), n2 = tileNoise(size, 16, r);
  const img = x.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const v = 0.74 + 0.16 * n1(i, j) + 0.08 * n2(i, j) + (r() - 0.5) * 0.06;
    const k = (j * size + i) * 4;
    img.data[k] = 150 * v; img.data[k + 1] = 166 * v; img.data[k + 2] = 174 * v; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** 老砖墙：25cm×10cm 的砖，一张贴图覆盖 1m×1m（4 列 × 10 行），颜色逐块抖动 */
export function brickTexture(size = 256): THREE.CanvasTexture {
  const [c, x] = mk(size, size), r = rng(23);
  x.fillStyle = '#7d766c'; x.fillRect(0, 0, size, size);
  const rows = 10, cols = 4, bh = size / rows, bw = size / cols, m = Math.max(1, size / 128);
  for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
    const ox = (j % 2) * bw / 2, l = 150 + r() * 36 - 18;
    x.fillStyle = `rgb(${l + 22},${l - 18},${l - 52})`;
    x.fillRect(i * bw + ox + m, j * bh + m, bw - 2 * m, bh - 2 * m);
  }
  const img = x.getImageData(0, 0, size, size);                 // 加一层细噪点，避免过于"贴纸"
  for (let k = 0; k < img.data.length; k += 4) { const d = (r() - 0.5) * 22; img.data[k] += d; img.data[k + 1] += d; img.data[k + 2] += d; }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** 柏油路面（1024×128 对应 120m×14m）：双向车道，金色虚线，边线，中段斑马线 */
export function roadTexture(): THREE.CanvasTexture {
  const W = 1024, H = 128, [c, x] = mk(W, H), r = rng(5);
  x.fillStyle = '#262d33'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.06})`; x.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  const ppm = W / 120;
  x.fillStyle = 'rgba(220,206,160,0.85)';
  x.fillRect(0, 6, W, 2); x.fillRect(0, H - 8, W, 2);                       // 边线
  for (let px = 0; px < W; px += 6 * ppm) x.fillRect(px, H / 2 - 1.5, 3 * ppm, 3);  // 中线（3m 实 3m 空）
  x.fillStyle = 'rgba(214,222,226,0.8)';
  for (let k = -5; k <= 5; k++) x.fillRect(W / 2 + k * 0.9 * ppm - 0.2 * ppm, 14, 0.5 * ppm, H - 28);   // 斑马线
  return tex(c);
}

/** 通用地面颗粒（沥青/水泥共用，染色靠材质 color） */
export function groundTexture(): THREE.CanvasTexture {
  const S = 256, [c, x] = mk(S, S), r = rng(77), n = tileNoise(S, 8, r);
  const img = x.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const v = 0.8 + 0.14 * n(i, j) + (r() - 0.5) * 0.1, k = (j * S + i) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = 255 * v; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** 远景天际线：不透明剪影 + 零星暖色窗光，透明背景，圆柱内壁环绕 */
export function skylineTexture(): THREE.CanvasTexture {
  const W = 2048, H = 256, [c, x] = mk(W, H), r = rng(3);
  const layer = (color: string, minH: number, maxH: number, win: number) => {
    let px = -20;
    while (px < W) {
      const w = 26 + r() * 60, h = minH + r() * (maxH - minH);
      x.fillStyle = color; x.fillRect(px, H - h, w, h);
      for (let wy = H - h + 8; wy < H - 6; wy += 9) for (let wx = px + 5; wx < px + w - 5; wx += 8)
        if (r() < win) { x.fillStyle = `rgba(240,196,118,${0.35 + r() * 0.5})`; x.fillRect(wx, wy, 3, 4); }
      px += w + r() * 10;
    }
  };
  layer('#1d4553', 90, 230, 0.05);
  layer('#143543', 50, 150, 0.04);
  layer('#0d2a36', 20, 80, 0.02);
  return tex(c);
}

/** 近景街区外墙：深青灰 + 网格窗，少量亮灯 */
export function windowsTexture(): THREE.CanvasTexture {
  const S = 128, [c, x] = mk(S, S), r = rng(41);
  x.fillStyle = '#21404c'; x.fillRect(0, 0, S, S);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {
    x.fillStyle = r() < 0.07 ? '#e6bf7a' : '#10303c';
    x.fillRect(6 + i * 20, 5 + j * 15, 12, 9);
  }
  return tex(c);
}

/** 软圆斑（闪光 sprite 用） */
export function radialTexture(): THREE.CanvasTexture {
  const [c, x] = mk(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return tex(c, false, false);
}

/** 安全线虚线条（沿 U 方向平铺） */
export function dashTexture(): THREE.CanvasTexture {
  const [c, x] = mk(64, 8);
  x.fillStyle = '#f0c15a'; x.fillRect(0, 0, 36, 8);
  return tex(c);
}

/** 雷管上的延时数字标签 */
export function labelTexture(text: string): THREE.CanvasTexture {
  const [c, x] = mk(128, 64);
  x.font = '700 40px ui-monospace, Menlo, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = 'rgba(6,18,24,0.9)'; x.strokeText(text, 64, 34);
  x.fillStyle = '#f4c968'; x.fillText(text, 64, 34);
  return tex(c, false);
}


/** 高度场 → 法线贴图（Sobel，可平铺）。strength 越大凹凸越强 */
function normalFromHeight(h: Float32Array, size: number, strength: number): THREE.CanvasTexture {
  const [c, x] = mk(size, size), img = x.createImageData(size, size);
  const at = (i: number, j: number) => h[((j + size) % size) * size + ((i + size) % size)];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = (at(i + 1, j - 1) + 2 * at(i + 1, j) + at(i + 1, j + 1)) - (at(i - 1, j - 1) + 2 * at(i - 1, j) + at(i - 1, j + 1));
    const dz = (at(i - 1, j + 1) + 2 * at(i, j + 1) + at(i + 1, j + 1)) - (at(i - 1, j - 1) + 2 * at(i, j - 1) + at(i + 1, j - 1));
    let nx = -dx * strength, ny = -dz * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (j * size + i) * 4;
    img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = (nz * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return tex(c, true, false);                                  // 法线贴图不是颜色，不做 sRGB 转换
}

/** 混凝土法线：细颗粒 + 低频起伏 + 模板缝（每 1m 一条浅缝，像浇筑分缝） */
export function concreteNormal(size = 256): THREE.CanvasTexture {
  const r = rng(12), n1 = tileNoise(size, 8, r), n2 = tileNoise(size, 32, r), h = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let v = n1(i, j) * 0.6 + n2(i, j) * 0.4 + (r() - 0.5) * 0.15;
    if (i < 2 || j < 2) v -= 0.5;                               // 分缝
    h[j * size + i] = v;
  }
  return normalFromHeight(h, size, 2.2);
}

/** 砖墙法线：灰缝凹陷，砖面带细微起伏（与 brickTexture 同排布：4 列 × 10 行，错缝） */
export function brickNormal(size = 256): THREE.CanvasTexture {
  const r = rng(24), n = tileNoise(size, 24, r), h = new Float32Array(size * size);
  const rows = 10, cols = 4, bh = size / rows, bw = size / cols, m = Math.max(1, size / 128);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const row = Math.floor(j / bh), ox = (row % 2) * bw / 2;
    const fx = ((i - ox) % bw + bw) % bw, fy = j % bh;
    const mortar = fx < m || fx > bw - m || fy < m || fy > bh - m;
    h[j * size + i] = (mortar ? 0 : 0.8) + n(i, j) * 0.25;
  }
  return normalFromHeight(h, size, 3.0);
}

/** 拉丝金属（电梯轿厢/层门）：水平细丝纹，偏冷灰 */
export function metalTexture(): THREE.CanvasTexture {
  const S = 128, [c, x] = mk(S, S), r = rng(61);
  for (let j = 0; j < S; j++) { const v = 150 + (r() - 0.5) * 40; x.fillStyle = `rgb(${v * 0.92},${v},${v * 1.04})`; x.fillRect(0, j, S, 1); }
  return tex(c);
}

/** 电梯楼层显示屏：128×64，数字 + 运行方向箭头。返回贴图与重绘函数（只在楼层/方向变化时调用） */
export function makeFloorDisplay(): { tex: THREE.CanvasTexture; draw: (floor: number, dir: number, out: boolean) => void } {
  const [c, x] = mk(128, 64), t = tex(c, false);
  const draw = (floor: number, dir: number, out: boolean) => {
    x.fillStyle = '#04100f'; x.fillRect(0, 0, 128, 64);
    x.font = '700 44px ui-monospace, Menlo, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = out ? '#ff6a3d' : '#ffb347'; x.fillText(out ? '--' : String(floor + 1), 64, 34);
    x.fillStyle = '#ffb347';
    if (!out && dir !== 0) { x.beginPath(); const y0 = dir > 0 ? 20 : 46, y1 = dir > 0 ? 32 : 34; x.moveTo(14, y1); x.lineTo(26, y1); x.lineTo(20, y0); x.closePath(); x.fill(); }
    t.needsUpdate = true;
  };
  draw(0, 0, false);
  return { tex: t, draw };
}
