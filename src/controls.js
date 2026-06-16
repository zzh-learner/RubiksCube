(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  /* ---- DOM references ---- */
  var statusEl = document.querySelector('#status');
  var scrambleBtn = document.querySelector('#scramble');
  var resetBtn = document.querySelector('#reset');
  var undoBtn = document.querySelector('#undo');

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function updateButtons() {
    var busy = RC.busy();
    var activeGesture = RC.activeGesture();
    var disabled = busy || !!(activeGesture && activeGesture.pivot);
    scrambleBtn.disabled = disabled;
    resetBtn.disabled = disabled;
    if (undoBtn) undoBtn.disabled = disabled;
  }

  /* ---- Expose updateButtons for other modules ---- */
  RC.updateButtons = updateButtons;

  async function scramble() {
    if (RC.busy() || RC.activeGesture()) return;
    RC.setBusy(true);
    setStatus('Scramble');
    updateButtons();

    RC._isScrambling = true;
    if (typeof RC.resetStats === 'function') RC.resetStats();

    var AXIS_NAMES = RC.AXIS_NAMES;
    var HALF_TURN = Math.PI / 2;
    var moves = [];
    var previousAxis = '';
    for (var i = 0; i < 24; i++) {
      var axisName = AXIS_NAMES[Math.floor(Math.random() * AXIS_NAMES.length)];
      if (axisName === previousAxis) axisName = AXIS_NAMES[(AXIS_NAMES.indexOf(axisName) + 1) % AXIS_NAMES.length];
      previousAxis = axisName;
      var layer = Math.random() > 0.5 ? 1 : -1;
      var direction = Math.random() > 0.5 ? 1 : -1;
      moves.push({ axisName: axisName, layer: layer, angle: direction * HALF_TURN });
    }

    RC.setBusy(false);
    for (var j = 0; j < moves.length; j++) {
      var move = moves[j];
      await RC.rotateLayer(move.axisName, move.layer, move.angle, 92);
    }

    RC._isScrambling = false;
    setStatus('Ready');
    updateButtons();
  }

  function resetCube() {
    var activeGesture = RC.activeGesture();
    if ((activeGesture && activeGesture.pivot) || RC.busy()) return;
    TWEEN.removeAll();
    var cubies = RC.cubies;
    var scene = RC.scene;
    for (var i = 0; i < cubies.length; i++) {
      var cubie = cubies[i];
      scene.attach(cubie);
      cubie.position.copy(cubie.userData.initialPosition);
      cubie.rotation.set(0, 0, 0);
      cubie.quaternion.identity();
      cubie.updateMatrixWorld(true);
    }
    RC.cleanCubieTransforms();
    if (typeof RC.resetStats === 'function') RC.resetStats();
    setStatus('Ready');
    updateButtons();
  }

  function initControls() {
    scrambleBtn.addEventListener('click', scramble);
    resetBtn.addEventListener('click', resetCube);
    updateButtons();
  }

  /* ---- Exports ---- */
  RC.initControls = initControls;
})();
