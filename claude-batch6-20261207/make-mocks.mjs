// make-mocks.mjs — 为 world-smoke 生成 three / @dimforge/rapier3d-compat 的"宽松替身"到 .mock/node_modules。
// 做法：扫描 src 里出现过的 THREE.X / RAPIER.X 名字，生成同名导出；数学类（Vector3/Quaternion/Matrix4/Color）给最小真实实现，
// 其余一律是"什么都能调用、什么都能读写"的深层代理。Rapier 替身带一个极简动力学：动态体下落、落地即发一次大接触力事件、0.5s 后睡眠。
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });
const src = walk('src').map(f => readFileSync(f, 'utf8')).join('\n');
const names = [...new Set([...src.matchAll(/THREE\.(\w+)/g)].map(m => m[1]))].sort();

const real = new Set(['Vector3', 'Vector2', 'Quaternion', 'Matrix4', 'Color']);
const objs = new Set(['Group', 'Mesh', 'Sprite', 'InstancedMesh', 'Object3D', 'PointLight', 'DirectionalLight']);
let three = `
const deep = () => new Proxy(function(){}, { get:(t,p)=> p===Symbol.toPrimitive ? (()=>0) : (p==='then'?undefined:deep()), apply:()=>deep(), set:()=>true, construct:()=>deep() });
class Generic { constructor(){ return deep(); } }
export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
  set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;} clone(){return new Vector3(this.x,this.y,this.z);}
  add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;} sub(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this;}
  addScaledVector(v,s){this.x+=v.x*s;this.y+=v.y*s;this.z+=v.z*s;return this;} multiplyScalar(s){this.x*=s;this.y*=s;this.z*=s;return this;}
  setScalar(s){this.x=this.y=this.z=s;return this;} length(){return Math.hypot(this.x,this.y,this.z);} normalize(){const l=this.length()||1;return this.multiplyScalar(1/l);}
  dot(v){return this.x*v.x+this.y*v.y+this.z*v.z;} crossVectors(a,b){const x=a.y*b.z-a.z*b.y,y=a.z*b.x-a.x*b.z,z=a.x*b.y-a.y*b.x;this.x=x;this.y=y;this.z=z;return this;}
  setComponent(i,v){ if(i==0)this.x=v; else if(i==1)this.y=v; else this.z=v; return this;} applyQuaternion(){return this;} }
export class Vector2 { constructor(x=0,y=0){this.x=x;this.y=y;} }
export class Quaternion { constructor(){this.x=this.y=this.z=0;this.w=1;} set(x,y,z,w){this.x=x;this.y=y;this.z=z;this.w=w;return this;} copy(){return this;} identity(){this.x=this.y=this.z=0;this.w=1;return this;} setFromUnitVectors(){return this;} setFromEuler(){return this;} setFromAxisAngle(){return this;} setFromRotationMatrix(){return this;} }
export class Matrix4 { compose(){return this;} makeTranslation(){return this;} makeScale(){return this;} makeBasis(){return this;} clone(){return new Matrix4();} }
export class Color { constructor(){this.r=this.g=this.b=1;} setRGB(r,g,b){this.r=r;this.g=g;this.b=b;return this;} set(){return this;} copy(c){this.r=c.r;this.g=c.g;this.b=c.b;return this;} lerp(){return this;} multiplyScalar(s){this.r*=s;this.g*=s;this.b*=s;return this;} addScalar(){return this;} setScalar(s){this.r=this.g=this.b=s;return this;} setHSL(){return this;} clone(){return new Color();} }
class Obj { constructor(){ this.position=new Vector3(); this.quaternion=new Quaternion(); this.rotation=new Vector3(); this.scale=new Vector3(1,1,1); this.visible=true; return new Proxy(this,{ get:(t,p)=> p in t ? t[p] : deep(), set:(t,p,v)=>{ t[p]=v; return true; } }); } }
`;
for (const n of names) {
  if (real.has(n)) continue;
  if (/(Mapping|Blending|Wrapping|Space|Usage|Side|ShadowMap|Filter|Format|Type|Lib|Utils)$/.test(n)) three += `export const ${n} = deep();\n`;
  else if (objs.has(n)) three += `export class ${n} extends Obj {}\n`;
  else three += `export class ${n} extends Generic {}\n`;
}
const rapier = `
let H = 1;
export const init = async () => {};
export const ActiveEvents = { CONTACT_FORCE_EVENTS: 1 };
export const RigidBodyType = { Dynamic: 0, Fixed: 1 };
function chain(kind) { const t = { cfg: { kind } }; const self = () => new Proxy(t, { get:(tt,p)=> p==='cfg'? tt.cfg : (...a)=>{ tt.cfg[p]=a; return self(); } }); return self(); }
export class ColliderDesc { static cuboid(){ return chain('cuboid'); } }
export class RigidBodyDesc { static dynamic(){ return chain('dynamic'); } static fixed(){ return chain('fixed'); } }
class Body { constructor(cfg){ this.cfg=cfg; const t=cfg.setTranslation||[0,0,0]; this.p={x:t[0],y:t[1],z:t[2]}; const l=cfg.setLinvel||[0,0,0]; this.v={x:l[0],y:l[1],z:l[2]}; this.rot=(cfg.setRotation&&cfg.setRotation[0])||{x:0,y:0,z:0,w:1}; this.dynamic=cfg.kind==='dynamic'; this.handles=[]; this.sleep=false; this.t=0; this.landed=false; }
  translation(){return this.p;} rotation(){return this.rot;} linvel(){return this.v;} angvel(){return {x:0,y:0,z:0};} isSleeping(){return this.sleep;} setBodyType(t){ this.dynamic = t===0; } }
export class World { constructor(){ this.bodies=new Set(); this.timestep=1/60; this.ip={numSolverIterations:4}; this.colliders=0; }
  get integrationParameters(){ return this.ip; }
  createRigidBody(d){ const b=new Body(d.cfg); this.bodies.add(b); return b; }
  createCollider(d,parent){ const c={handle:H++, parent}; if(parent&&parent.handles) parent.handles.push(c.handle); this.colliders++; return c; }
  removeCollider(){ this.colliders--; } removeRigidBody(b){ this.bodies.delete(b); } free(){}
  step(eq){ for(const b of this.bodies){ if(!b.dynamic||b.sleep) continue; b.v.y-=9.81*this.timestep; b.p.y+=b.v.y*this.timestep;
      if(b.p.y<2){ b.p.y=2; if(!b.landed){ b.landed=true; if(eq) eq.pending.push({c1:b.handles[0]??1,c2:999999,f:1e9}); } b.v.y=0; b.t+=this.timestep; if(b.t>0.5) b.sleep=true; } } } }
export class EventQueue { constructor(){ this.pending=[]; } drainContactForceEvents(f){ const p=this.pending; this.pending=[]; for(const e of p) f({collider1:()=>e.c1,collider2:()=>e.c2,totalForceMagnitude:()=>e.f}); } }
`;
const put = (dir, pkg, code) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'index.js'), code); writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: pkg, type: 'module', main: 'index.js' })); };
put('.mock/node_modules/three', 'three', three);
put('.mock/node_modules/@dimforge/rapier3d-compat', '@dimforge/rapier3d-compat', rapier);
writeFileSync('.mock/package.json', '{"type":"module"}');
copyFileSync('tools/world-smoke.mjs', '.mock/smoke.mjs');
console.log(`✔ .mock 就绪（three 替身导出 ${names.length} 个名字）`);
