(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  var HALF_TURN = Math.PI / 2;

  var KEY_MAP = {
    U: { axisName: 'y', layer: 1, angle: -HALF_TURN },
    D: { axisName: 'y', layer: -1, angle: HALF_TURN },
    R: { axisName: 'x', layer: 1, angle: -HALF_TURN },
    L: { axisName: 'x', layer: -1, angle: HALF_TURN },
    F: { axisName: 'z', layer: 1, angle: -HALF_TURN },
    B: { axisName: 'z', layer: -1, angle: HALF_TURN }
  };

  function onKeyDown(event) {
    var key = event.key.toUpperCase();

    if ((event.ctrlKey || event.metaKey) && (key === 'Z' || key === 'Y')) {
      event.preventDefault();
      if (RC.busy()) return;
      if (key === 'Z' && event.shiftKey) {
        if (typeof RC.redo === 'function') RC.redo();
      } else if (key === 'Z') {
        if (typeof RC.undo === 'function') RC.undo();
      } else if (key === 'Y') {
        if (typeof RC.redo === 'function') RC.redo();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var mapping = KEY_MAP[key];
    if (!mapping) return;

    event.preventDefault();
    if (RC.busy() || RC.activeGesture()) return;

    var angle = event.shiftKey ? -mapping.angle : mapping.angle;
    RC.rotateLayer(mapping.axisName, mapping.layer, angle, 210);
  }

  function initKeyboard() {
    window.addEventListener('keydown', onKeyDown);
  }

  /* ---- Exports ---- */
  RC.initKeyboard = initKeyboard;
})();
