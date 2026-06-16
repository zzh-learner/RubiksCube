# 修复手机双指转视角被转面抢占 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复手机浏览器中双指缩放/旋转视角被「转面」手势抢占、退化成转面的 bug，使单指=转面、双指=缩放+旋转视角始终成立。

**Architecture:** 移除 `src/interaction.js` 中所有对 `controls.enabled` 的开关（共 3 处），让 OrbitControls 全程 `enabled = true`。由 `scene.js` 既有的 `mouseButtons.LEFT = undefined` / `touches.ONE = undefined` 保证单指/左键不干扰转面、双指能正常被 OrbitControls 状态机建立。新增「第二指抢占」逻辑：单指已开始转面时若第二根触摸手指落下，则把当前转面平滑 snap 到最近 90°（不记步数），并让出控制权给 OrbitControls。

**Tech Stack:** 原生 ES5 JavaScript、Three.js（`vendor/`）、tween.js（`vendor/`）。无构建系统、无测试框架——以手动浏览器验证为主（计划中给出明确的手动测试脚本）。

**Spec:** `docs/superpowers/specs/2026-06-16-fix-mobile-two-finger-view-rotation-design.md`

**测试说明（重要）：** 本项目无自动化测试框架（纯 HTML/CSS/JS，无 `package.json`）。所有验证通过在浏览器中手动操作完成。每个任务的「验证」步骤给出精确的手动测试脚本和期望结果。桌面端用 Chrome DevTools 的设备模拟（Toggle device toolbar → 选一个手机型号，如 iPhone 12）来模拟触摸，真机验证为最终确认手段。

**背景知识（执行者必读）：**
- `vendor/OrbitControls.js` 是事件驱动的状态机。双指手势在 `onTouchStart`（约 `:1257`）检测到 `pointers.length === 2` 时通过 `handleTouchStartDollyRotate` 建立（约 `:1295`），把内部 `state` 设为 `TOUCH_DOLLY_ROTATE`。`pointers` 数组由 `addPointer`（约 `:1403`）累积，而 `addPointer` 只在 `onPointerDown` 的 `enabled === true` 时才执行（约 `:986` 一开头 `return`）。
- 事件派发顺序：OrbitControls 的 `pointerdown` 监听器在 `scene.js` 创建时注册（先），`interaction.js` 的监听器在 `initInteraction()` 时注册（后）。所以每个 `pointerdown` 事件中 **OrbitControls 先处理、interaction 后处理**。这对抢占逻辑至关重要：第二指 down 时 OrbitControls 先跑（enabled，登记 pointer + 建立 `TOUCH_DOLLY_ROTATE`），然后我们的 `onPointerDown` 才跑抢占。

**唯一改动文件：** `src/interaction.js`。本计划不修改任何 vendored 文件、不修改 `scene.js`。

---

## Task 1: 移除 `controls.enabled` 的开关（桌面端基线）

本任务移除 3 处 `controls.enabled` 写入，使 OrbitControls 全程 `enabled = true`。桌面端行为应保持不变（左键转面、右键转视角、滚轮缩放）。

**Files:**
- Modify: `src/interaction.js`（`onPointerDown` 约 `:265-286`、`releaseGesture` 约 `:312-351`）

- [ ] **Step 1: 备份当前行为基线（手动测试，记录现状）**

  在 Chrome 中打开 `index.html`，确认当前桌面行为（改动前）：
  - 左键拖贴纸 → 转面 ✓
  - 右键拖 → 旋转视角 ✓
  - 滚轮 → 缩放 ✓
  - 转面过程中光标变 `grabbing`

  记录：这些是 Task 1 完成后必须**保持不变**的回归基线。

- [ ] **Step 2: 移除 `onPointerDown` 中的 `controls.enabled = false`**

  在 `src/interaction.js` 的 `onPointerDown`（约 `:265`）中，删除 `controls.enabled = false;` 这一行。当前代码：

  ```js
  function onPointerDown(event) {
    var renderer = RC.renderer;
    var controls = RC.controls;
    if (event.button !== 0 || _busy) return;

    var hit = getHit(event);
    if (!hit) return;

    event.preventDefault();
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.classList.add('dragging');
    controls.enabled = false;          // ← 删除此行
    _activeGesture = {
      pointerId: event.pointerId,
      hit: hit,
      start: new THREE.Vector2(event.clientX, event.clientY),
      pivot: null,
      currentAngle: 0
    };
    setStatus('Grabbed');
    RC.updateButtons();
  }
  ```

  删除后（同时移除不再使用的 `var controls = RC.controls;` 声明，因为本函数不再引用它）：

  ```js
  function onPointerDown(event) {
    var renderer = RC.renderer;
    if (event.button !== 0 || _busy) return;

    var hit = getHit(event);
    if (!hit) return;

    event.preventDefault();
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.classList.add('dragging');
    _activeGesture = {
      pointerId: event.pointerId,
      hit: hit,
      start: new THREE.Vector2(event.clientX, event.clientY),
      pivot: null,
      currentAngle: 0
    };
    setStatus('Grabbed');
    RC.updateButtons();
  }
  ```

  > 注意：Task 2 会在本函数顶部新增抢占分支，届时会再次需要判断 `event.pointerType`。此处先只做删除。

- [ ] **Step 3: 移除 `releaseGesture` 中的 `controls.enabled = true`（两处）**

  在 `releaseGesture`（约 `:312`）中有两处 `controls.enabled = true;`：一处在「未建 pivot 的早退分支」（约 `:322`），一处在「snap 完成回调」（约 `:345`）。删除这两行，并移除函数顶部不再使用的 `var controls = RC.controls;`。

  当前代码（早退分支）：

  ```js
    if (!_activeGesture.pivot) {
      _activeGesture = null;
      controls.enabled = true;        // ← 删除此行
      setStatus('Ready');
      RC.updateButtons();
      return;
    }
  ```

  改后：

  ```js
    if (!_activeGesture.pivot) {
      _activeGesture = null;
      setStatus('Ready');
      RC.updateButtons();
      return;
    }
  ```

  当前代码（snap 完成回调内）：

  ```js
      .onComplete(function () {
        setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, targetAngle);
        finishPivot(gesture.pivot, gesture.selected);
        _busy = false;
        controls.enabled = true;      // ← 删除此行
        setStatus('Ready');
        RC.updateButtons();
        fireMoveComplete(gesture.axisName, gesture.layerCoordinate, targetAngle);
      })
  ```

  改后：

  ```js
      .onComplete(function () {
        setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, targetAngle);
        finishPivot(gesture.pivot, gesture.selected);
        _busy = false;
        setStatus('Ready');
        RC.updateButtons();
        fireMoveComplete(gesture.axisName, gesture.layerCoordinate, targetAngle);
      })
  ```

  并删除 `releaseGesture` 顶部的 `var controls = RC.controls;`（约 `:314`）。

- [ ] **Step 4: 验证 — 桌面端回归**

  打开 `index.html`（桌面 Chrome）。确认与 Step 1 基线完全一致：
  - 左键拖贴纸 → 转面 ✓（关键：`enabled` 全程 true 后，左键仍只转面，不触发视角旋转——由 `mouseButtons.LEFT = undefined` 保证）
  - 右键拖 → 旋转视角 ✓
  - 滚轮 → 缩放 ✓
  - 转面时光标变 `grabbing`，松手恢复 ✓

  如果左键转面时视角也跟着动 → 说明 `scene.js` 的 `mouseButtons.LEFT` 配置有问题（不应发生），检查 `scene.js:71-75`。

- [ ] **Step 5: 验证 — 手机端基线（双指初步可用）**

  Chrome DevTools → Toggle device toolbar（Ctrl+Shift+M）→ 选 iPhone 12。
  - 单指拖贴纸 → 转面 ✓
  - 双指捏合/分开 → 缩放 ✓（此时单指未点中贴纸，直接双指）
  - 双指拖动 → 旋转视角 ✓

  **预期此时已部分修复**：因为 OrbitControls 全程 enabled，双指能被建立。但本任务**尚未处理**「单指已开始转面、第二指落下」的抢占——这会在 Task 2 解决。当前若在单指转面中途加第二指，会出现魔方停在非 90° 中途角度（pivot 未释放）+ 双指也响应的混乱状态，这是已知的、Task 2 修复前的中间态。

- [ ] **Step 6: 提交**

  ```bash
  git add src/interaction.js
  git commit -m "fix(interaction): keep OrbitControls always enabled to allow two-finger gestures during face turns

The previous controls.enabled = false on pointer-down killed OrbitControls'
addPointer path, so the second touch could never register and two-finger
zoom/rotate was impossible once a face-turn began. Left-button/touch-ONE are
already inert via mouseButtons.LEFT = undefined / touches.ONE = undefined."
  ```

---

## Task 2: 新增「第二指抢占」逻辑（核心修复）

本任务实现抢占：单指已开始转面（pivot 已建立）时，若第二根触摸手指落下，则把当前转面平滑 snap 到最近 90°、不记步数、让出控制权给 OrbitControls。

**Files:**
- Modify: `src/interaction.js`（新增 `cancelGestureForOrbit` 函数 + 在 `onPointerDown` 顶部加抢占分支）

- [ ] **Step 1: 新增 `cancelGestureForOrbit` 函数**

  在 `releaseGesture` 函数定义之后（约 `:352` 之前，`/* ---- Init ---- */` 之前）插入新函数。它复用 `releaseGesture` 的 snap 逻辑（`currentAngle → snapAngle` 的 180ms `Back.Out` 动画），但：
  - 不调用 `releasePointerCapture`（第一指的 capture 保留，见 spec §4.2）。
  - **不调用 `fireMoveComplete`**（这是被中断的手势，不是一次完整的转面意图；记步数/undo 会出现"转 0° 废步"，且抢占比时双指已接管视角）。
  - 设 `_busy = true` 防止抢占 snap 期间又被操作；`onComplete` 释放。

  ```js
  function cancelGestureForOrbit(gesture) {
    /*
     * Called when a second touch finger lands while a single-finger face-turn
     * is in progress. We smoothly snap the partial turn to the nearest 90°
     * (mirroring releaseGesture's snap), then hand control to OrbitControls.
     *
     * Deliberate differences from releaseGesture:
     *  - No releasePointerCapture: the first finger's capture stays on the
     *    canvas; releasing it can break OrbitControls' multi-pointer tracking.
     *  - No fireMoveComplete: this is an interrupted gesture, not a completed
     *    turn — recording it would pollute move count / undo history.
     */
    _busy = true;
    setStatus('Snapping');
    RC.updateButtons();

    var targetAngle = snapAngle(gesture.currentAngle);
    var state = { angle: gesture.currentAngle };

    new TWEEN.Tween(state)
      .to({ angle: targetAngle }, 180)
      .easing(TWEEN.Easing.Back.Out)
      .onUpdate(function () {
        setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, state.angle);
      })
      .onComplete(function () {
        setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, targetAngle);
        finishPivot(gesture.pivot, gesture.selected);
        _busy = false;
        setStatus('Ready');
        RC.updateButtons();
      })
      .start();
  }
  ```

- [ ] **Step 2: 在 `onPointerDown` 顶部加抢占分支**

  在 `onPointerDown`（Task 1 改后的版本）的**最开头**加入抢占判断，早于 `event.button !== 0` 检查（因为触摸事件 `button` 通常是 0，需在其之前拦截）。改后：

  ```js
  function onPointerDown(event) {
    var renderer = RC.renderer;

    // Second touch finger arrives while a single-finger face-turn is in
    // progress: hand the gesture over to OrbitControls. Snap the partial
    // turn to the nearest 90° without recording a move, then stop tracking
    // so OrbitControls owns the (now two-finger) zoom/rotate gesture.
    if (
      event.pointerType === 'touch' &&
      _activeGesture &&
      _activeGesture.pivot &&
      event.pointerId !== _activeGesture.pointerId
    ) {
      var gesture = _activeGesture;
      _activeGesture = null;
      renderer.domElement.classList.remove('dragging');
      cancelGestureForOrbit(gesture);
      return;
    }

    if (event.button !== 0 || _busy) return;

    var hit = getHit(event);
    if (!hit) return;

    event.preventDefault();
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.classList.add('dragging');
    _activeGesture = {
      pointerId: event.pointerId,
      hit: hit,
      start: new THREE.Vector2(event.clientX, event.clientY),
      pivot: null,
      currentAngle: 0
    };
    setStatus('Grabbed');
    RC.updateButtons();
  }
  ```

  关键点说明：
  - `event.pointerType === 'touch'`：仅触摸触发，桌面鼠标永不抢占。
  - `_activeGesture && _activeGesture.pivot`：仅当单指**已真正开始转面**（pivot 已建立，见 `onPointerMove` 中 `chooseGesture` 成功分支）才抢占。若第一指只是轻触未达 `MIN_GESTURE_PIXELS`，`pivot` 仍为 null，不抢占——此时 OrbitControls 正常以 `touches.ONE = undefined` 处理，第二指落下时它自然建立双指手势（见 spec §5 验证步骤 4）。
  - `event.pointerId !== _activeGesture.pointerId`：确保是**另一根**手指，不是同一手指的重复事件。
  - 抢占分支 `_activeGesture = null` 后 `return`：后续 `pointermove`/`pointerup` 因 `_activeGesture` 为 null 而早退，双指移动完全交给 OrbitControls。

- [ ] **Step 3: 验证 — 抢占核心场景（DevTools 设备模拟）**

  Chrome DevTools 设备模式（iPhone 12）。
  1. 单指点中一个贴纸，拖动约 30°（拖动距离明显但未满一个 90°）。
  2. **保持第一指不松**，落下第二指。
  3. **期望**：魔方平滑回弹到最近的 90° 位置（约 0°，因为 30° 离 0° 近）；随后双指可正常缩放和旋转视角；视角变化时魔方不再跟着转面。
  4. 双指松开后，单指重新拖贴纸 → 仍能正常转面 ✓。

  如果魔方**没有**回弹（停在 30°）→ 检查抢占分支是否进入（`_activeGesture.pivot` 是否已建立）。
  如果双指仍触发转面 → 检查 `_activeGesture` 是否在抢占分支里被置 null。

- [ ] **Step 4: 验证 — 抢占不记步数**

  承接 Step 3：抢占 snap 到 0° 后，检查右上角步数计数器。
  - **期望**：步数**不增加**（`cancelGestureForOrbit` 未调用 `fireMoveComplete`）。
  - 对比：正常单指转完一面松手，步数 +1（`releaseGesture` 调用了 `fireMoveComplete`）——确认两者行为差异符合预期。

  另测：单指拖约 60°（离 90° 近）后加第二指 → snap 到 90° → 步数仍不增加（被中断的手势一律不记）。这是设计决策，与 spec §4.2 一致。

- [ ] **Step 5: 验证 — pivot 未建立时加第二指（边界）**

  DevTools 设备模式。
  1. 单指点中贴纸但**几乎不动**（拖动 < 7px，未达 `MIN_GESTURE_PIXELS`）。
  2. 落下第二指。
  3. **期望**：抢占分支不触发（`_activeGesture.pivot` 为 null）；双指正常缩放/旋转视角；魔方无任何面转动、步数不增加。
  - 若此场景下魔方出现意外转动 → 说明 `_activeGesture.pivot` 判定逻辑有误，回查 `onPointerMove` 中 `chooseGesture` 的调用条件。

- [ ] **Step 6: 验证 — 桌面端不受影响**

  关闭设备模式（桌面 Chrome）。
  - 左键拖贴纸 → 转面 ✓
  - 右键拖 → 旋转视角 ✓
  - 滚轮 → 缩放 ✓
  - 鼠标绝不会触发抢占（`pointerType === 'mouse'`，抢占分支第一个条件就不满足）✓

- [ ] **Step 7: 验证 — 魔方放最大时的原始 bug 场景**

  这是用户最初报告的场景。
  DevTools 设备模式。
  1. 双指向外分开，把魔方缩放到最大（相机到 `minDistance = 4.2`）。
  2. 单指点中贴纸拖动约 30°。
  3. 落下第二指。
  4. **期望**：与 Step 3 一致——魔方回弹到最近 90°，随后双指可旋转视角（即便魔方占满屏幕，双指建立仍正常，因为 OrbitControls 全程 enabled）。

- [ ] **Step 8: 验证 — 视角旋转不污染步数/状态（隔离）**

  DevTools 设备模式。
  1. 直接双指旋转视角（不碰贴纸）。
  2. **期望**：步数不增加、status 不变（不应出现 'Grabbed'/'Dragging'）、无 `onMoveComplete` 触发。
  - 这是回归测试，确保全程 enabled 后 OrbitControls 的视角旋转不会误触发转面逻辑（`_activeGesture` 为 null，`onPointerMove`/`releaseGesture` 早退）。

- [ ] **Step 9: 提交**

  ```bash
  git add src/interaction.js
  git commit -m "fix(interaction): yield to OrbitControls when second touch finger lands mid-turn

When a single-finger face-turn is in progress (pivot established) and a
second touch finger lands, snap the partial turn to the nearest 90°
(without recording a move) and clear _activeGesture so OrbitControls owns
the two-finger zoom/rotate. Desktop unaffected (pointerType !== 'touch')."
  ```

---

## Task 3: 真机验证与回归

模拟器验证不足以覆盖真实触摸时序（pointer capture、多点触摸派发）。本任务用真机做最终确认。

**Files:** 无代码改动。

- [ ] **Step 1: 部署到可被手机访问的环境**

  选项 A（推荐）：推送到 `main`，GitHub Pages 自动部署（README 说明从 main 根目录服务）。手机访问 `https://zzh-learner.github.io/RubiksCube`。
  选项 B：本地起静态服务器，手机与电脑同网段，访问电脑 IP。例（需 Python）：

  ```bash
  python -m http.server 8000
  ```

  手机浏览器访问 `http://<电脑局域网IP>:8000/`。

- [ ] **Step 2: 真机验证清单（逐项确认）**

  在手机浏览器上执行，全部应为 ✓：

  1. **单指转面**：单指拖贴纸转 90° 松手 → 面转动、步数 +1 ✓
  2. **双指缩放**：双指捏合/分开 → 魔方缩放 ✓
  3. **双指旋转**：双指拖动 → 视角旋转 ✓
  4. **抢占回弹**：单指拖约 30° + 第二指落下 → 平滑回弹最近 90°、步数不增、随后双指缩放/旋转正常 ✓
  5. **魔方放最大**：缩到最大后单指拖 30° + 第二指 → 回弹 + 双指旋转正常 ✓（原始 bug 场景）
  6. **轻触不转面**：单指点贴纸几乎不动 + 第二指 → 无转动、双指正常 ✓
  7. **松手后再双指**：单指转完一面松手 → 再双指 → 缩放/旋转正常 ✓
  8. **视角旋转不污染**：纯双指旋转视角 → 步数不变、status 不变 ✓

  任一项失败：记录失败项 + 复现步骤，回到对应 Task 的对应 Step 排查。

- [ ] **Step 3: 桌面真机回归（可选但推荐）**

  桌面浏览器打开 `index.html`，确认 Task 1 Step 4 的桌面基线仍完全一致。本项目同时服务桌面与手机，桌面回归不可省。

- [ ] **Step 4: 更新 README（如有需要）**

  检查 `README.md` 第 17 行附近的操作说明（`🖱️ 鼠标/触屏拖拽转动魔方面` / `📷 右键拖拽(或双指)旋转视角,滚轮缩放`）。若措辞与新行为有出入则更新；若仍准确则不动。

  当前 README 描述（`README.md:16-17`）：
  ```
  - 🖱️ 鼠标/触屏拖拽转动魔方面
  - 📷 右键拖拽(或双指)旋转视角,滚轮缩放
  ```
  这与新行为一致（双指 = 旋转视角 + 缩放），**无需修改**。仅在发现不一致时改动。

- [ ] **Step 5: 提交（仅当 Step 4 有改动时）**

  若 README 无改动则跳过本步。若改了：

  ```bash
  git add README.md
  git commit -m "docs: update interaction notes for two-finger view rotation"
  ```

---

## 完成定义 (Definition of Done)

全部满足：
1. Task 1 + Task 2 已提交，`src/interaction.js` 不再有任何 `controls.enabled =` 写入。
2. Task 3 真机验证清单 8 项全部 ✓。
3. 桌面端回归基线（左键转面/右键转视角/滚轮缩放）完全不变。
4. 抢占 snap 不记步数、不写 undo 历史。
5. `vendor/` 与 `scene.js` 未被修改。

## 风险与回滚

- **风险点：** 真机上 pointer capture 行为与规范/模拟器不一致（个别浏览器实现差异），可能导致 OrbitControls 收不到第二指 `pointerdown`。若 Step 2 第 4/5 项在真机失败：
  - 先在 `onPointerDown` 抢占分支临时加 `console.log` 确认分支是否进入。
  - 若分支未进入（`_activeGesture.pivot` 为 null）→ 排查 `chooseGesture` 在该拖动量下是否建立了 pivot。
  - 若分支进入了但 OrbitControls 仍未接管 → 这是 pointer capture 差异，需评估是否在抢占分支对第一指调用 `releasePointerCapture`（spec §4.2 当前的保守选择是不 release）。此为 fallback，需真机数据再定。
- **回滚：** 本修复仅改 `src/interaction.js`。回滚即 `git revert` Task 1 + Task 2 两个提交，恢复 `controls.enabled` 开关行为。
