(function () {
  'use strict';

  var RC = window.RubiksCube;

  /* ---- Initialize interaction (pointer events) ---- */
  RC.initInteraction();

  /* ---- Initialize keyboard controls ---- */
  RC.initKeyboard();

  /* ---- Initialize stats (move counter, timer, undo) ---- */
  RC.initStats();

  /* ---- Initialize UI controls (scramble / reset / undo buttons) ---- */
  RC.initControls();

  /* ---- Initialize effects (confetti, sound, idle rotation) ---- */
  RC.initEffects();

  /* ---- Start animation loop ---- */
  RC.animate();
})();
