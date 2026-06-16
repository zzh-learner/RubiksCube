# 修复：手机双指转视角被「转面」手势抢占

- **日期：** 2026-06-16
- **范围：** 仅 `src/interaction.js`
- **目标平台：** 手机浏览器（桌面端行为不变，仅做回归验证）

> **修订记录：** 初版（2026-06-16）方案为「延迟禁用 OrbitControls + 抢占时恢复 enabled」。经深入阅读 `vendor/OrbitControls.js` 的触摸状态机后，发现该方案在「单指已转面、第二指到来」的时序下不可行——OrbitControls 会因 `enabled === false` 错过第二指的 `addPointer`/`onTouchStart`，状态机无法补登记，双指手势永远建立不起来。本修订版改用「全程 `enabled = true` + 抢占」方案，§2/§4.1/§4.2/§4.3/§5 均已重写。

## 1. 问题

在手机浏览器中，双指操作（缩放 + 旋转视角）在魔方占满屏幕时会失效，退化成「转面」。

用户复现：将魔方放到最大（`minDistance`），第一根手指落在贴纸上 → 双指既无法缩放也无法旋转视角，反而触发了面转动。

## 2. 根因

- `src/interaction.js` 的 `onPointerDown`：单指点中贴纸时立即执行 `controls.enabled = false`，把 OrbitControls 关闭。
- `vendor/OrbitControls.js` 是事件驱动的状态机。其 `onPointerDown`（`:984`）开头 `if ( scope.enabled === false ) return;`——**在 disabled 状态下连 `addPointer(event)` 都不执行**。
- 双指手势的建立依赖 `onTouchStart`（`:1257`）检测到 `pointers.length === 2` 才会调用 `handleTouchStartDollyRotate` 并把 `state` 设为 `TOUCH_DOLLY_ROTATE`（`:1295`）。`pointers` 数组靠 `addPointer`（`:1403`）累积，而 `addPointer` 只在 `enabled === true` 时才被调用。
- 因此第二根手指落下时，若此刻 `enabled === false`，OrbitControls **错过了这根手指的 `addPointer` 与 `onTouchStart`**；即便后续我们再把 `enabled` 设回 `true`，状态机也无法为已落下的手指补登记——`state` 仍是 `NONE`，双指手势永远建立不起来，整个手势退化为纯转面。
- 桌面端不受影响：右键走 `mouseButtons.RIGHT`，鼠标 `button !== 0` 不进入转面分支。

## 3. 目标行为

- 单指拖拽贴纸 = 转面（行为不变）。
- 双指 = 缩放 + 旋转视角（OrbitControls 默认 `DOLLY_ROTATE`，配置不变）。
- 第二根手指落下时，正在进行的转面手势**平滑回弹到最近的 90°**，随后控制权移交给 OrbitControls。

## 4. 设计

### 4.1 核心思路：移除 `controls.enabled` 开关，全程 enabled

**关键洞察：`controls.enabled = false` 在当前架构里多余且有害。** `scene.js` 已配置：

- `mouseButtons.LEFT = undefined`（`:73`）→ 桌面左键 down 时 OrbitControls 走 `default: state = NONE`（`:1131`），不干扰转面。
- `touches.ONE = undefined`（`:77`）→ 手机单指 down 时同样 `state = NONE`，不干扰转面。

桌面端**现在就是全程 `enabled = true`、靠 `LEFT = undefined` 让 OrbitControls 对左键"装死"、由交互层负责转面**，一直工作正常。`enabled = false` 唯一的"作用"是防干扰，但 `touches.ONE/mouseButtons.LEFT = undefined` 已达到相同目的——而 `enabled = false` 反而杀死了双指检测。

**做法：删除 `src/interaction.js` 中所有对 `controls.enabled` 的写入**（共 3 处：`onPointerDown` 里的 `= false`、`releaseGesture` 里两处 `= true`）。OrbitControls 全程保持 `enabled = true`。

事件时序（修正后）：

| 事件 | OrbitControls | 交互层（`interaction.js`） |
|---|---|---|
| 第一指 down | `pointers=[p1]`, `state=NONE`（不动） | hit → 开始转面跟踪 |
| 第一指 move | `state=NONE` → 无操作 | 转面（pivot 旋转） |
| **第二指 down** | **`pointers=[p1,p2]`, `state=TOUCH_DOLLY_ROTATE`，双指手势开机** ✓ | 检测到已有 `_activeGesture` + touch → 抢占（见 4.2） |
| 双指 move | `state=TOUCH_DOLLY_ROTATE` → 缩放+旋转 ✓ | `_activeGesture` 已清空 → 不处理 |
| 双指 up | 逐根 `removePointer`，最后一根抬起后 `state=NONE` | 无 `_activeGesture` → 不处理 |

### 4.2 第二根手指抢占控制权

在 `onPointerDown` 顶部增加判断：若 `event.pointerType === 'touch'` 且当前已存在一个进行中的单指手势（`_activeGesture` 存在且 `_activeGesture.pivot` 已建立），则：

1. 调用新增的 `cancelGestureForOrbit(gesture)` 函数：
   - 用 `TWEEN.Tween` 将 `currentAngle` 平滑动画到 `snapAngle(currentAngle)`，缓动与时长与现有 `releaseGesture` 的 snap 完全一致（`TWEEN.Easing.Back.Out`，180ms）。
   - `onComplete` 中执行 `finishPivot` + 清理 pivot + `_busy = false` + `setStatus('Ready')` + `RC.updateButtons()`。
2. **在调用 `cancelGestureForOrbit` 之前**立即设 `_activeGesture = null`，使本模块不再拦截后续 `pointermove`/`pointerup`——后续双指移动完全交给 OrbitControls。
3. **不要**调用 `releasePointerCapture`：第一指的 pointer capture 目标就是 `renderer.domElement`（OrbitControls 也监听在此元素上），保留它不影响 OrbitControls 收到第二指的 `pointerdown`（pointer capture 是 per-pointer 的），反而 release 可能打断 OrbitControls 的多指追踪。
4. 设 `_busy = true` 占用忙状态，避免抢占 snap 动画进行中又来一次转面/抢占；snap 完成（`onComplete`）后释放 `_busy`。

> `event.pointerType === 'touch'` 的限定确保桌面鼠标永远不触发抢占分支——桌面回归无风险。

**抢占函数与 `releaseGesture` 的关系：** 二者的 snap 逻辑高度相似（都是 `currentAngle → snapAngle` 的 180ms Back.Out 动画）。`cancelGestureForOrbit` 是 `releaseGesture` 的"无 pointer 清理"版本——它不做 `releasePointerCapture`、不重新启用 controls（因已全程 enabled）。实现时可抽取共同部分，但为控制改动范围，先以独立函数实现，DRY 化留作后续。

### 4.3 不变量与边界

- 桌面端完全不受影响：右键 / 滚轮路径未改；抢占分支被 `pointerType === 'touch'` 限定。
- `autoRotate`（`scene.js:69`）保持现状——本次只修交互 bug，不动自动旋转。
- 缩放极限 `minDistance=4.2 / maxDistance=10` 不变。
- `controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE` 不变（用户已确认保持双指同时缩放+旋转）。
- 单指贴纸拖拽、scramble、reset、undo 全部行为不变。
- **`_busy` 行为不变：** scramble/undo 等仍通过 `_busy` 独占；抢占 snap 期间短暂占用 `_busy`，结束后释放。

## 5. 验证计划

1. **桌面回归**：左键转面、右键转视角、滚轮缩放——与改动前一致。`controls.enabled` 全程为 true 后，确认左键仍只转面、不误触发视角旋转（由 `mouseButtons.LEFT = undefined` 保证）。
2. **手机双指抢占（核心）**：单指拖起一个面转约 30° 时加入第二指 → 魔方平滑回弹到最近 90°，随后双指可正常缩放与旋转，**不再退化成转面**。此步确认抢占比时序（§4.1 表格）在真机成立。
3. **魔方放最大时**：在 `minDistance` 处、第一指落在贴纸上的双指手势仍能旋转视角（即用户原始 bug 场景）。
4. **单指轻触不转面**：拖动距离 < `MIN_GESTURE_PIXELS`（7px）时不建 pivot，此时加入第二指不应有副作用（`_activeGesture` 为 null，抢占分支不触发；OrbitControls 正常建立双指手势）。
5. **单指完成转面后双指**：单指把一个面转完并松手（`_activeGesture` 已清空）→ 再双指缩放/旋转，应正常工作（回归，确保未引入新的副作用）。
6. **状态隔离**：双指缩放/旋转进行中，视角变化不应触发任何 `onMoveComplete`/步数计数（抢占后 `_activeGesture` 为 null，`pointermove` 早退）。

## 6. 范围外（YAGNI）

- 不增加「转动魔方 / 旋转视角」模式切换按钮。
- 不增加缩放按钮。
- 不修改 `autoRotate` 行为。
- 不修改任何 vendored 第三方库（`vendor/OrbitControls.js` 等）。
