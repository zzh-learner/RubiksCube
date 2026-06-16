(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  /* ---- Constants ---- */
  var EPSILON = 0.28;
  var HALF_TURN = Math.PI / 2;
  var MIN_GESTURE_PIXELS = 7;
  var PIXELS_PER_QUARTER_TURN = 132;

  /* ---- State ---- */
  var raycaster = new THREE.Raycaster();
  var pointer = new THREE.Vector2();
  var _busy = false;
  var _activeGesture = null;

  /* ---- DOM references ---- */
  var statusEl = document.querySelector('#status');

  function setStatus(text) {
    statusEl.textContent = text;
  }

  /* ---- Helpers ---- */
  function pointerToNdc(event) {
    var renderer = RC.renderer;
    var rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    return pointer;
  }

  function dominantSignedAxis(vector) {
    var AXES = RC.AXES;
    var abs = { x: Math.abs(vector.x), y: Math.abs(vector.y), z: Math.abs(vector.z) };
    var name = 'x';
    if (abs.y > abs.x && abs.y >= abs.z) name = 'y';
    if (abs.z > abs.x && abs.z > abs.y) name = 'z';
    var sign = vector[name] >= 0 ? 1 : -1;
    return AXES[name].clone().multiplyScalar(sign);
  }

  function getHit(event) {
    var camera = RC.camera;
    var interactiveMeshes = RC.interactiveMeshes;
    raycaster.setFromCamera(pointerToNdc(event), camera);
    var hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (!hits.length) return null;

    var hit = hits[0];
    var cubie = hit.object.userData.cubie;
    var normal;

    if (hit.object.userData.normalLocal) {
      normal = hit.object.userData.normalLocal
        .clone()
        .applyQuaternion(cubie.getWorldQuaternion(new THREE.Quaternion()));
    } else {
      var normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
      normal = hit.face.normal.clone().applyNormalMatrix(normalMatrix);
    }

    normal.normalize();
    return {
      cubie: cubie,
      point: hit.point.clone(),
      normal: dominantSignedAxis(normal)
    };
  }

  function projectVectorToScreen(origin, direction) {
    var renderer = RC.renderer;
    var camera = RC.camera;
    var rect = renderer.domElement.getBoundingClientRect();
    var a = origin.clone().project(camera);
    var b = origin.clone().add(direction).project(camera);
    return new THREE.Vector2(
      (b.x - a.x) * rect.width * 0.5,
      -(b.y - a.y) * rect.height * 0.5
    );
  }

  function axisNameFromVector(axis) {
    var abs = { x: Math.abs(axis.x), y: Math.abs(axis.y), z: Math.abs(axis.z) };
    if (abs.x >= abs.y && abs.x >= abs.z) return 'x';
    if (abs.y >= abs.x && abs.y >= abs.z) return 'y';
    return 'z';
  }

  function signedAxisComponent(axis, name) {
    return axis[name] >= 0 ? 1 : -1;
  }

  function snapAngle(angle) {
    return Math.round(angle / HALF_TURN) * HALF_TURN;
  }

  function cleanCubieTransforms() {
    var cubies = RC.cubies;
    for (var i = 0; i < cubies.length; i++) {
      var cubie = cubies[i];
      cubie.position.set(
        Math.round(cubie.position.x),
        Math.round(cubie.position.y),
        Math.round(cubie.position.z)
      );
      cubie.rotation.set(
        snapAngle(cubie.rotation.x),
        snapAngle(cubie.rotation.y),
        snapAngle(cubie.rotation.z)
      );
      cubie.updateMatrixWorld(true);
    }
  }

  function getLayerCubies(axisName, layerCoordinate) {
    var cubies = RC.cubies;
    var selected = [];
    for (var i = 0; i < cubies.length; i++) {
      var cubie = cubies[i];
      var worldPosition = cubie.getWorldPosition(new THREE.Vector3());
      if (Math.abs(worldPosition[axisName] - layerCoordinate) < EPSILON) {
        selected.push(cubie);
      }
    }
    return selected;
  }

  function createPivotForLayer(axisName, layerCoordinate) {
    var scene = RC.scene;
    var pivot = new THREE.Object3D();
    pivot.name = 'temporary-rotation-pivot';
    scene.add(pivot);

    var selected = getLayerCubies(axisName, layerCoordinate);

    /*
     * Pivot attach logic:
     * The cubies are selected from their current world positions, then
     * pivot.attach(cubie) reparents each one while preserving its world
     * transform. Rotating the pivot therefore performs the layer turn in
     * world space. At the end, scene.attach(cubie) puts the cubie back into
     * the scene and Three.js bakes the world matrix into the cubie's local
     * transform for us.
     */
    for (var i = 0; i < selected.length; i++) {
      pivot.attach(selected[i]);
    }

    return { pivot: pivot, selected: selected };
  }

  function finishPivot(pivot, selected) {
    var scene = RC.scene;
    for (var i = 0; i < selected.length; i++) {
      scene.attach(selected[i]);
    }
    scene.remove(pivot);
    cleanCubieTransforms();
  }

  function fireMoveComplete(axisName, layerCoordinate, scalarAngle) {
    if (typeof RC.onMoveComplete === 'function') {
      RC.onMoveComplete(axisName, layerCoordinate, scalarAngle);
    }
  }

  function setPivotRotation(pivot, axisName, axisSign, scalarAngle) {
    pivot.rotation.set(0, 0, 0);
    pivot.rotation[axisName] = axisSign * scalarAngle;
    pivot.updateMatrixWorld(true);
  }

  function rotateLayer(axisName, layerCoordinate, scalarAngle, duration) {
    if (duration === undefined) duration = 210;
    if (_busy) return Promise.resolve();
    _busy = true;
    setStatus('Turning');
    RC.updateButtons();

    var axisSign = scalarAngle >= 0 ? 1 : -1;
    var layerInfo = createPivotForLayer(axisName, layerCoordinate);
    var pivot = layerInfo.pivot;
    var selected = layerInfo.selected;
    var state = { angle: 0 };

    return new Promise(function (resolve) {
      new TWEEN.Tween(state)
        .to({ angle: Math.abs(scalarAngle) }, duration)
        .easing(TWEEN.Easing.Cubic.InOut)
        .onUpdate(function () { setPivotRotation(pivot, axisName, axisSign, state.angle); })
        .onComplete(function () {
          setPivotRotation(pivot, axisName, axisSign, Math.abs(scalarAngle));
          finishPivot(pivot, selected);
          _busy = false;
          setStatus('Ready');
          RC.updateButtons();
          fireMoveComplete(axisName, layerCoordinate, scalarAngle);
          resolve();
        })
        .start();
    });
  }

  function chooseGesture(hit, dx, dy) {
    var AXES = RC.AXES;
    var AXIS_NAMES = RC.AXIS_NAMES;
    var drag = new THREE.Vector2(dx, dy);
    if (drag.length() < MIN_GESTURE_PIXELS) return null;

    var faceNormal = hit.normal.clone();
    var normalAxisName = axisNameFromVector(faceNormal);
    var candidates = AXIS_NAMES
      .filter(function (name) { return name !== normalAxisName; })
      .map(function (name) { return AXES[name].clone(); });

    var origin = hit.cubie.getWorldPosition(new THREE.Vector3());
    var best = null;

    /*
     * Gesture projection algorithm:
     * A clicked face has two in-plane grid directions. We project each 3D
     * direction into 2D screen space, then compare it with the mouse drag via
     * dot product. The winning direction is the user's swipe tangent. The
     * actual twist axis is faceNormal x tangent, which makes the touched
     * sticker move with the pointer on front, back, top, and side faces.
     */
    for (var i = 0; i < candidates.length; i++) {
      var tangent = candidates[i];
      var projected = projectVectorToScreen(origin, tangent);
      if (projected.lengthSq() < 0.0001) continue;
      var tangent2D = projected.normalize();
      var score = Math.abs(tangent2D.dot(drag.clone().normalize()));
      if (!best || score > best.score) {
        best = { tangent: tangent, tangent2D: tangent2D, score: score };
      }
    }

    if (!best) return null;

    var twistAxis = faceNormal.clone().cross(best.tangent).normalize();
    var axisName = axisNameFromVector(twistAxis);
    var axisSign = signedAxisComponent(twistAxis, axisName);
    var layerCoordinate = Math.round(hit.cubie.getWorldPosition(new THREE.Vector3())[axisName]);
    var signedPixels = best.tangent2D.dot(drag);
    var pivotInfo = createPivotForLayer(axisName, layerCoordinate);

    return {
      hit: hit,
      pivot: pivotInfo.pivot,
      selected: pivotInfo.selected,
      axisName: axisName,
      axisSign: axisSign,
      layerCoordinate: layerCoordinate,
      tangent2D: best.tangent2D,
      start: _activeGesture.start.clone(),
      currentAngle: signedPixels / PIXELS_PER_QUARTER_TURN * HALF_TURN
    };
  }

  /* ---- Pointer events ---- */
  function onPointerDown(event) {
    var renderer = RC.renderer;

    // Second touch finger arrives while a single-finger face-turn is in
    // progress: hand the gesture over to OrbitControls. Snap the partial turn
    // to the nearest 90° (without recording a move), then stop tracking so
    // OrbitControls owns the (now two-finger) zoom/rotate. Desktop is
    // unaffected: pointerType === 'mouse' never enters this branch.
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

  function onPointerMove(event) {
    var renderer = RC.renderer;
    if (!_activeGesture || _activeGesture.pointerId !== event.pointerId || _busy) return;

    var dx = event.clientX - _activeGesture.start.x;
    var dy = event.clientY - _activeGesture.start.y;

    if (!_activeGesture.pivot) {
      var gesture = chooseGesture(_activeGesture.hit, dx, dy);
      if (!gesture) return;
      _activeGesture = Object.assign({}, _activeGesture, gesture);
      setStatus('Dragging');
    }

    var drag = new THREE.Vector2(dx, dy);
    _activeGesture.currentAngle = _activeGesture.tangent2D.dot(drag) / PIXELS_PER_QUARTER_TURN * HALF_TURN;
    setPivotRotation(
      _activeGesture.pivot,
      _activeGesture.axisName,
      _activeGesture.axisSign,
      _activeGesture.currentAngle
    );
  }

  function releaseGesture(event) {
    var renderer = RC.renderer;
    if (!_activeGesture || _activeGesture.pointerId !== event.pointerId) return;

    renderer.domElement.classList.remove('dragging');
    renderer.domElement.releasePointerCapture(event.pointerId);

    if (!_activeGesture.pivot) {
      _activeGesture = null;
      setStatus('Ready');
      RC.updateButtons();
      return;
    }

    _busy = true;
    setStatus('Snapping');
    RC.updateButtons();

    var gesture = _activeGesture;
    _activeGesture = null;
    var targetAngle = snapAngle(gesture.currentAngle);
    var state = { angle: gesture.currentAngle };

    new TWEEN.Tween(state)
      .to({ angle: targetAngle }, 180)
      .easing(TWEEN.Easing.Back.Out)
      .onUpdate(function () { setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, state.angle); })
      .onComplete(function () {
        setPivotRotation(gesture.pivot, gesture.axisName, gesture.axisSign, targetAngle);
        finishPivot(gesture.pivot, gesture.selected);
        _busy = false;
        setStatus('Ready');
        RC.updateButtons();
        fireMoveComplete(gesture.axisName, gesture.layerCoordinate, targetAngle);
      })
      .start();
  }

  /*
   * Called when a second touch finger lands while a single-finger face-turn is
   * in progress (pivot already established). We smoothly snap the partial turn
   * to the nearest 90° (mirroring releaseGesture's snap), then hand control to
   * OrbitControls for the two-finger zoom/rotate.
   *
   * Deliberate differences from releaseGesture:
   *  - No releasePointerCapture: the first finger's capture stays on the
   *    canvas; releasing it can break OrbitControls' multi-pointer tracking.
   *  - No fireMoveComplete: this is an interrupted gesture, not a completed
   *    turn — recording it would pollute move count / undo history.
   */
  function cancelGestureForOrbit(gesture) {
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

  /* ---- Init ---- */
  function initInteraction() {
    var renderer = RC.renderer;
    renderer.domElement.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', releaseGesture);
    renderer.domElement.addEventListener('pointercancel', releaseGesture);
  }

  /* ---- Busy state accessors ---- */
  function getBusy() { return _busy; }
  function setBusy(val) { _busy = val; }
  function getActiveGesture() { return _activeGesture; }

  /* ---- Exports ---- */
  RC.initInteraction = initInteraction;
  RC.rotateLayer = rotateLayer;
  RC.busy = getBusy;
  RC.setBusy = setBusy;
  RC.activeGesture = getActiveGesture;
  RC.cleanCubieTransforms = cleanCubieTransforms;
})();
