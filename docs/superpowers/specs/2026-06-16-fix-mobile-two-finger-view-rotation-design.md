# 修复：手机双指转视角被「转面」手势抢占

- **日期：** 2026-06-16
- **范围：** 仅 `src/interaction.js`
- **目标平台：** 手机浏览器（桌面端行为不变，仅做回归验证）

## 1. 问题

在手机浏览器中，双指操作（缩放 + 旋转视角）在魔方占满屏幕时会失效，退化成「转面」。

用户复现：将魔方放到最大（`minDistance`），第一根手指落在贴纸上 → 双指既无法缩放也无法旋转视角，反而触发了面转动。

## 2. 根因

- `src/interaction.js` 的 `onPointerDown`：单指点中贴纸时立即执行 `controls.enabled = false`，把 OrbitControls 关闭。
- `vendor/OrbitControls.js:984`（`onPointerDown`）与 `:1013`（`onPointerMove`）开头都是 `if ( scope.enabled === false ) return;`——**在 disabled 状态下连 `addPointer(event)` 都不执行**。
- 因此当第二根手指落下时，OrbitControls 没有记录任何触摸点，无法建立双指手势，整个手势退化为纯转面。
- 桌面端不受影响：右键走 `mouseButtons.RIGHT`，鼠标 `button !== 0` 不进入转面分支，OrbitControls 始终 enabled。

## 3. 目标行为

- 单指拖拽贴纸 = 转面（行为不变）。
- 双指 = 缩放 + 旋转视角（OrbitControls 默认 `DOLLY_ROTATE`，配置不变）。
- 第二根手指落下时，正在进行的转面手势**平滑回弹到最近的 90°**，随后控制权移交给 OrbitControls。

## 4. 设计

### 4.1 核心改动（均在 `src/interaction.js`）

**改动 1 — 延迟禁用 OrbitControls**

不再在 `onPointerDown` 中立即 `controls.enabled = false`。改为：单指按下时只记录手势状态，**不关闭 controls**；直到 `chooseGesture` 真正判定出转面轴、建立 pivot 并开始转动的那一刻，才禁用 controls。

这样，若用户只是轻触一下就上第二根手指，OrbitControls 仍处于 enabled 状态，第二根手指能被正常追踪。

**改动 2 — 第二根手指抢占控制权**

在 `onPointerDown` 顶部增加判断：若 `event.pointerType === 'touch'` 且当前已存在一个进行中的单指手势（`_activeGesture` 存在且 `_activeGesture.pivot` 已建立），则：

1. 调用新增的 `cancelGestureForOrbit()` 函数：
   - 用 `TWEEN.Tween` 将 `currentAngle` 平滑动画到 `snapAngle(currentAngle)`，缓动与时长与现有 `releaseGesture` 的 snap 完全一致（`TWEEN.Easing.Back.Out`，180ms）。
   - `onComplete` 中执行 `finishPivot` + 清理 pivot。
2. `_activeGesture = null`，使本模块不再拦截后续 `pointermove`。
3. **保持 `controls.enabled = true`**（因改动 1 而从未关闭），把控制权移交给 OrbitControls。

> `event.pointerType === 'touch'` 的限定确保桌面鼠标永远不触发抢占分支——桌面回归无风险。

**改动 3 — `_busy` 的语义保持**

抢占触发的 snap 动画期间应短暂占用 `_busy`，避免在 snap 动画过程中又来一次操作。snap 完成（`onComplete`）后释放 `_busy`。与现有 `releaseGesture` 的 `_busy` 管理一致。

### 4.2 指针捕获（Pointer Capture）的处理

这是本方案最微妙的部分，单独说明：

- **现状：** `onPointerDown` 里 `renderer.domElement.setPointerCapture(event.pointerId)`；`releaseGesture` 里对应 `releasePointerCapture`。
- **采用做法：** 抢占时**不 release 第一指的 pointer capture**。pointer capture 是 per-pointer 的，且 capture 目标就是 `renderer.domElement`（OrbitControls 也监听在此元素上），因此后续指针事件照样派发给 OrbitControls 的监听器。我们只清掉自己模块的 `_activeGesture`，相当于"放手不管"。这样 OrbitControls 的第二指 `onPointerDown` 能正常执行 `addPointer`，双指手势自然建立；第一指的 capture 在它自然抬起时由浏览器/OrbitControls 处理。
- **需要真机/模拟器验证此假设**（见 §5 验证计划，步骤 2）。

### 4.3 不变量与边界

- 桌面端完全不受影响（右键 / 滚轮路径未改）。
- `autoRotate`（`scene.js:69`）保持现状——本次只修交互 bug，不动自动旋转。
- 缩放极限 `minDistance=4.2 / maxDistance=10` 不变。
- `controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE` 不变（用户已确认保持双指同时缩放+旋转）。
- 单指贴纸拖拽、scramble、reset、undo 全部行为不变。

## 5. 验证计划

1. **桌面回归**：左键转面、右键转视角、滚轮缩放——与改动前一致。
2. **手机双指抢占（核心）**：单指拖起一个面转约 30° 时加入第二指 → 魔方平滑回弹到最近 90°，随后双指可正常缩放与旋转，不再退化成转面。**需在此步重点确认 §4.2 的指针捕获假设成立。**
3. **魔方放最大时**：在 `minDistance` 处、第一指落在贴纸上的双指手势仍能旋转视角（即用户原始 bug 场景）。
4. **单指轻触不转面**：拖动距离 < `MIN_GESTURE_PIXELS`（7px）时不建 pivot，此时加入第二指不应有副作用。

## 6. 范围外（YAGNI）

- 不增加「转动魔方 / 旋转视角」模式切换按钮。
- 不增加缩放按钮。
- 不修改 `autoRotate` 行为。
- 不修改任何 vendored 第三方库（`vendor/OrbitControls.js` 等）。
