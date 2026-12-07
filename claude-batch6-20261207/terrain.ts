/**
 * world/terrain.ts — 地形网格：96m 一块的分块 + 三档 LOD + 裙边 + 时间切片生成。
 *
 * 手机上的做法：
 *  · 只生成/保留可见距离（tier.viewDist）内的块；离开范围自动回收；每帧最多建 perFrame 块（默认 1）→ 走动时不会卡一下。
 *  · LOD 按块中心距离：近 36×36 / 中 18×18 / 远 8×8；CBD 台地内部是平的，直接用 2×2（4 个三角形）。
 *  · 完全沉在深水下（<-14m）的块直接不建，水面反正看不到它。
 *  · 块之间用"裙边"（边缘顶点向下延伸 skirt 米）遮住不同 LOD 的接缝，不需要缝合三角形。
 * 地形网格只用于显示；玩家脚下高度来自 island.heightAt（同一个函数，所以脚和地面永远对得上）；物理地面是平的台地盒子。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from '../config.js';
import { heightAt, plateauMask, slopeAt, surfaceAt, vnoise } from './island.js';

const T = CONFIG.world.terrain;
const C = (h: string) => new THREE.Color(h);
const COLORS = [C('#cbb98d'), C('#5c7752'), C('#6d7174'), C('#2b343b')];   // 沙 / 草 / 岩 / 台地硬化地面
const WET = C('#9b967b');

interface Chunk { mesh: THREE.Mesh; lod: number }

export class Terrain {
  readonly group = new THREE.Group();
  private chunks = new Map<string, Chunk>();
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  private flatCache = new Map<string, boolean>();
  private lastX = 1e9; private lastZ = 1e9;

  constructor(private tier: TierCfg) {}
  setTier(t: TierCfg): void { this.tier = t; this.lastX = 1e9; }

  private isFlat(ix: number, iz: number): boolean {
    const k = `${ix},${iz}`; let f = this.flatCache.get(k);
    if (f === undefined) {
      const S = T.chunk; f = true;
      for (let a = 0; a <= 4 && f; a++) for (let b = 0; b <= 4; b++) if (plateauMask(ix * S + a * S / 4, iz * S + b * S / 4) < 0.999) { f = false; break; }
      this.flatCache.set(k, f);
    }
    return f;
  }
  private uwCache = new Map<string, boolean>();
  private underwater(ix: number, iz: number): boolean {
    const k = `${ix},${iz}`; let r = this.uwCache.get(k);
    if (r === undefined) {                                  // 世界是静态的：每块只判一次，之后查表
      const S = T.chunk; r = true;
      for (let a = 0; a <= 2 && r; a++) for (let b = 0; b <= 2; b++) if (heightAt(ix * S + a * S / 2, iz * S + b * S / 2) > -14) { r = false; break; }
      this.uwCache.set(k, r);
    }
    return r;
  }

  /** 每帧调用：按玩家位置补建/回收；最多处理 perFrame 个块 */
  update(px: number, pz: number): void {
    const S = T.chunk, view = this.tier.viewDist;
    if (Math.hypot(px - this.lastX, pz - this.lastZ) < 6 && this.chunks.size > 0 && !this.pendingWork) return;
    this.lastX = px; this.lastZ = pz;
    const r = Math.ceil((view + S) / S), cx = Math.floor(px / S), cz = Math.floor(pz / S);
    const want: { key: string; ix: number; iz: number; lod: number; d: number }[] = [];
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const d = Math.hypot((ix + 0.5) * S - px, (iz + 0.5) * S - pz);
      if (d > view + S * 0.7) continue;
      const key = `${ix},${iz}`;
      if (this.underwater(ix, iz)) continue;
      const lod = this.isFlat(ix, iz) ? 3 : d < T.lodDist[0] ? 0 : d < T.lodDist[1] ? 1 : 2;
      want.push({ key, ix, iz, lod, d });
    }
    const keep = new Set(want.map(w => w.key));
    for (const [k, c] of this.chunks) if (!keep.has(k)) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); this.chunks.delete(k); }
    want.sort((a, b) => a.d - b.d);
    let built = 0; this.pendingWork = false;
    for (const w of want) {
      const cur = this.chunks.get(w.key);
      if (cur && cur.lod === w.lod) continue;
      if (built >= T.perFrame) { this.pendingWork = true; break; }
      const mesh = this.build(w.ix, w.iz, w.lod);
      if (cur) { this.group.remove(cur.mesh); cur.mesh.geometry.dispose(); }
      this.group.add(mesh); this.chunks.set(w.key, { mesh, lod: w.lod }); built++;
    }
  }
  private pendingWork = false;
  get chunkCount(): number { return this.chunks.size; }
  /** 开局一次性把周围建好（加载界面里调用，避免进游戏后看到地形一块块冒出来） */
  prewarm(px: number, pz: number): void { for (let i = 0; i < 400; i++) { this.lastX = 1e9; this.update(px, pz); if (!this.pendingWork) break; } }

  private build(ix: number, iz: number, lod: number): THREE.Mesh {
    const S = T.chunk, res = lod === 3 ? 2 : T.res[lod], x0 = ix * S, z0 = iz * S, step = S / res, n = res + 1, w = n + 2;
    const nv = n * n, edge = 4 * res, total = nv + edge;
    // 高度网格多算一圈邻点（-1..n）：每个顶点只调用 1 次 heightAt，法线与坡度用相邻点差分得到
    const H = new Float32Array(w * w);
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * w + (i + 1)] = heightAt(x0 + i * step, z0 + j * step);
    const hAt = (i: number, j: number) => H[(j + 1) * w + (i + 1)];
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    const tmp = new THREE.Color();
    const put = (vi: number, i: number, j: number, skirt: number) => {
      const x = x0 + i * step, z = z0 + j * step, h = hAt(i, j);
      pos[3 * vi] = x; pos[3 * vi + 1] = h - skirt; pos[3 * vi + 2] = z;
      const nx = hAt(i - 1, j) - hAt(i + 1, j), nz = hAt(i, j - 1) - hAt(i, j + 1), l = Math.hypot(nx, 2 * step, nz);
      nor[3 * vi] = nx / l; nor[3 * vi + 1] = 2 * step / l; nor[3 * vi + 2] = nz / l;
      const sl = Math.hypot(nx, nz) / (2 * step), sf = surfaceAt(x, z, h, sl);
      tmp.copy(COLORS[sf]);
      if (sf === 0 && h < 0.5) tmp.lerp(WET, Math.min(1, (0.5 - h) / 1.5));                 // 潮湿的沙
      const v = 0.9 + vnoise(x * 0.09, z * 0.09) * 0.2;                                    // 低频色斑，避免一整片同色
      col[3 * vi] = tmp.r * v; col[3 * vi + 1] = tmp.g * v; col[3 * vi + 2] = tmp.b * v;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, i, j, 0);
    // 裙边：沿四条边各复制一圈向下的顶点，遮住相邻块 LOD 不同造成的接缝
    const sk = T.skirt; let vi = nv;
    const skirtIdx: number[][] = [[], [], [], []];
    for (let i = 0; i < n - 1; i++) {
      [[i, 0], [i, n - 1], [0, i], [n - 1, i]].forEach(([ci, cj], s) => { put(vi, ci, cj, sk); skirtIdx[s][i] = vi++; });
    }
    const idx: number[] = [];
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    const link = (s: number, ring: (i: number) => number, flip: boolean) => {
      for (let i = 0; i < res - 1; i++) {
        const t0 = ring(i), t1 = ring(i + 1), b0 = skirtIdx[s][i], b1 = skirtIdx[s][i + 1];
        if (flip) idx.push(t0, t1, b0, t1, b1, b0); else idx.push(t0, b0, t1, t1, b0, b1);
      }
    };
    link(0, i => i, false); link(1, i => (n - 1) * n + i, true); link(2, i => i * n, true); link(3, i => i * n + (n - 1), false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(total > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }

    dispose(): void { for (const c of this.chunks.values()) c.mesh.geometry.dispose(); this.chunks.clear(); this.mat.dispose(); }
}
void slopeAt;
