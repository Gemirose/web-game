# RUIN · 清零之城 — 海岛原型（v2）

开放世界海岛 + 激活制拆除 + 真实逻辑的电梯/扶梯。在 `ruin-proto`（第 0 阶段）基础上升级；`structure-solver.ts` 一行没改。

## 运行
```bash
npm install            # TypeScript 与类型；运行时 three / rapier 来自 index.html 的 import map（CDN）
npm run build          # tsc → dist/js，index.html → dist/
npm run serve          # 手机连同一 Wi-Fi 打开 http://<电脑IP>:8080
npm test               # 无头测试：求解器平衡 + 电梯/扶梯机械 + 世界逻辑冒烟（不需要浏览器）
```

## 世界
出生在老城广场 → 自由逛全岛（海岸线、沙滩、北岸山丘、CBD 台地、港口、购物中心景观、空中连廊）→ 走近可拆的楼点【交互键】接任务（激活）→ 进楼呼梯乘梯上楼 → 布雷/锤击 → 退到金线外长按引爆 → 完成任务（固化成废墟）。【地图】可快速旅行。

## 目录
| 路径 | 作用 |
|---|---|
| `src/world/island.ts` | 海岛高度场 heightAt（地形/水深/脚下高度/落位的唯一真相，纯函数） |
| `src/world/cityplan.ts` | 城市规划：街区网格 → 70 个地块；archetype 非空=可激活 |
| `src/world/terrain.ts` `water.ts` `scenery.ts` | 分块 LOD 地形 / 着色器海水（海岸泡沫）/ 一次 draw call 的全城楼群与街景 |
| `src/world/activation.ts` | 激活制状态机：proxy ↔ dormant ↔ active ↔ ruin |
| `src/world/world.ts` | 把以上拼成世界 + WalkEnv（脚下一切的查询）+ 扶梯连廊 + 地图/撤离 |
| `src/building.ts` | 一栋实景建筑：休眠/激活/废墟三态；楼板、核心筒、电梯、玻璃、灯带 |
| `src/elevator.ts` `elevator-view.ts` | 集选控制器（纯逻辑）/ 轿厢、层门、呼梯灯、导轨对重 |
| `src/escalator.ts` `escalator-view.ts` | 扶梯：斜面 + 传送带 / 循环踏步与护栏 |
| `src/physics.ts` + `rigid-bridge.ts` | 全世界共享一个 Rapier 世界；桥接层加了 onChunk / dispose / flush |
| `src/materials.ts` `scene.ts` `textures.ts` `dust.ts` | PBR+法线+玻璃+污渍补丁 / 天空+IBL+阴影跟随 / 程序化贴图 / 扬尘+冲击波+碎块 |
| `src/player.ts` `interact.ts` `input.ts` `ui.ts` `main.ts` | 三维行走 / 情境交互键 / 双输入 / HUD(电梯面板、地图) / 主循环 |
| `tools/` | balance-test（求解器平衡）、mech-test（电梯扶梯）、world-smoke + make-mocks（世界逻辑冒烟） |

## 参数
全部在 `src/config.ts`：画质分档（含 viewDist / shadowExtent / envMap / patches / props）、动态分辨率、世界（海平面/台地/LOD 距离/最大同时激活数）、原型（oldtown8 / tower14）、电梯、扶梯、工具、视觉。

## 已知限制
- 渲染层（光、雾、海、尘、材质补丁）在无网络环境写成，**未在真机上看过画面**；强度参数都在 config。
- 着色器补丁万一在某台设备编译失败，会记 localStorage `ruin.noPatch=1` 并提示刷新，下次自动关闭补丁。
- 没有声音、评分、联机、存档；玻璃塔与老楼之外的建筑（商场/住宅/港口）目前只做景。
