# RUIN · 清零之城 — 第 0 阶段原型

目标：用最小代价回答三个问题 —— ① 求解器 + Rapier 在浏览器（尤其 iPhone）里跑得动吗？② 楼能不能按"算计"倒向？③ 手机上能不能玩。

## 运行

```bash
npm install          # 仅用于 TypeScript 与类型；运行时的 three / rapier 来自 index.html 的 import map（CDN）
npm run build        # tsc → dist/js，index.html → dist/
npm run serve        # http://<电脑局域网IP>:8080 ，手机连同一 Wi-Fi 直接打开
npm run test:balance # 无头平衡测试：不开浏览器，验证"拆几根柱会怎样倒"
```

静态托管：把整个 `dist/` 丢到任意静态服务（GitHub Pages / Cloudflare Pages）即可，没有服务端。

## 玩法最小闭环
走进楼 → 锤砸柱 / 布雷（可设延时） → 退到地面金色安全线外 → **长按**引爆 → 看楼按求解器结果塌 → 左上角面板读帧时间 → 「数据」复制报告。

底层西侧一列柱开局就被侵蚀（颜色更暗，锤 1 下即碎）：拆掉它们楼会"呻吟"但不倒；再拆第二列，楼向缺口一侧倾覆。
手机触控：左半屏拖动=移动（推到底奔跑），右半屏拖动=转向，右下「使用」大键，底部/右侧工具栏。

## 文件
| 文件 | 作用 |
|---|---|
| `src/config.ts` | **全部可调参数**：画质分档（DPR/阴影/粒子/活跃刚体上限）、求解器、工具、输入、视觉 |
| `src/structure-solver.ts` `src/rigid-bridge.ts` | 求解器与 Rapier 桥接（桥接层仅改了 Rapier 导入方式） |
| `src/layout.ts` | 8 层框架楼的纯数据生成（无 three/rapier，可无头测试） |
| `src/building.ts` | 一栋楼：求解器 + Rapier 世界 + InstancedMesh + 工具（锤/雷/引爆）+ 渲染同步 |
| `src/main.ts` | 启动、固定步长主循环、画质分档与自动降档、坍塌期性能采集 |
| `src/scene.ts` `src/dust.ts` `src/viewmodel.ts` `src/textures.ts` | 光/雾/天空/街道/情绪；扬尘/碎块/爆闪；手持模型；程序化贴图 |
| `src/input.ts` `src/ui.ts` `src/player.ts` `src/perf.ts` | 双输入；HUD；移动与碰撞；帧时间统计 |
| `tools/balance-test.ts` | 无头平衡测试 |

## 第 0 阶段测数方法
1. 手机上先看左上角面板确认档位与 DPR。想测固定档位：点「画质」循环到具体档位（会关闭自动降档）。
2. 布雷 → 长按引爆。坍塌结束时顶部提示 P95 / 最大值，面板里"上次坍塌"一行保留。
3. 点「数据」→ 复制（http 局域网下剪贴板可能不可用，文本框里长按手动复制）。
4. 每个档位、每台设备至少测 5 次，换不同拆法（一列 / 两列 / 差速）。

## 已知限制（原型有意为之）
- 没有声音、没有评分、没有联机、没有存档。
- 帧间隔 = rAF 间隔（含 vsync），反映真实卡顿；GPU 耗时在浏览器里测不到，CPU 分项只用来定位瓶颈。
- 渲染层在没有网络的环境里写成，未在真机上看过画面；光照/雾/尘的强度都在 `config.ts` 的 `look` 里。
