(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  /* ---- State ---- */
  var _moveCount = 0;
  var _timerRunning = false;
  var _startTime = 0;
  var _elapsed = 0;
  var _timerInterval = null;
  var _moveHistory = [];
  var _redoStack = [];
  var _solved = false;

  /* ---- DOM ---- */
  var moveCountEl = null;
  var timerEl = null;
  var undoBtn = null;
  var statusEl = null;

  function formatTime(ms) {
    var totalSec = Math.floor(ms / 1000);
    var min = Math.floor(totalSec / 60);
    var sec = totalSec % 60;
    var tenths = Math.floor((ms % 1000) / 100);
    return min + ':' + (sec < 10 ? '0' : '') + sec + '.' + tenths;
  }

  function updateMoveDisplay() {
    if (moveCountEl) {
      moveCountEl.textContent = _moveCount + ' move' + (_moveCount !== 1 ? 's' : '');
    }
  }

  function updateTimerDisplay() {
    if (!timerEl) return;
    if (_timerRunning) {
      var now = performance.now();
      timerEl.textContent = formatTime(_elapsed + (now - _startTime));
    } else {
      timerEl.textContent = formatTime(_elapsed);
    }
  }

  /* ---- Timer ---- */
  function startTimer() {
    if (_timerRunning) return;
    _timerRunning = true;
    _startTime = performance.now();
    _timerInterval = setInterval(updateTimerDisplay, 100);
  }

  function stopTimer() {
    if (!_timerRunning) return;
    _elapsed += performance.now() - _startTime;
    _timerRunning = false;
    clearInterval(_timerInterval);
    _timerInterval = null;
    updateTimerDisplay();
  }

  /* ---- Stats ---- */
  function recordMove(axisName, layerCoordinate, scalarAngle) {
    if (RC._isScrambling) return;
    _solved = false;
    _moveCount++;
    _moveHistory.push({ axisName: axisName, layer: layerCoordinate, angle: scalarAngle });
    _redoStack = [];
    updateMoveDisplay();
    startTimer();

    if (RC.isSolved && RC.isSolved()) {
      _solved = true;
      stopTimer();
      if (typeof RC.onSolve === 'function') RC.onSolve();
    }

    if (typeof RC.playClick === 'function') RC.playClick();
    if (typeof RC.resetIdleTimer === 'function') RC.resetIdleTimer();
  }

  function resetStats() {
    stopTimer();
    _moveCount = 0;
    _elapsed = 0;
    _startTime = 0;
    _moveHistory = [];
    _redoStack = [];
    _solved = false;
    updateMoveDisplay();
    updateTimerDisplay();
  }

  /* ---- Undo / Redo ---- */
  function undo() {
    if (_moveHistory.length === 0 || RC.busy()) return;
    var move = _moveHistory.pop();
    _redoStack.push(move);
    _moveCount = Math.max(0, _moveCount - 1);
    updateMoveDisplay();
    RC._isUndoRedo = true;
    RC.rotateLayer(move.axisName, move.layer, -move.angle, 210).then(function () {
      RC._isUndoRedo = false;
    });
  }

  function redo() {
    if (_redoStack.length === 0 || RC.busy()) return;
    var move = _redoStack.pop();
    _moveHistory.push(move);
    _moveCount++;
    updateMoveDisplay();
    RC._isUndoRedo = true;
    RC.rotateLayer(move.axisName, move.layer, move.angle, 210).then(function () {
      RC._isUndoRedo = false;
    });
  }

  /* ---- Init ---- */
  function initStats() {
    moveCountEl = document.querySelector('#move-count');
    timerEl = document.querySelector('#timer');
    undoBtn = document.querySelector('#undo');
    statusEl = document.querySelector('#status');

    if (undoBtn) {
      undoBtn.addEventListener('click', undo);
    }

    RC.onMoveComplete = recordMove;
    updateMoveDisplay();
    updateTimerDisplay();
  }

  /* ---- Exports ---- */
  RC.initStats = initStats;
  RC.resetStats = resetStats;
  RC.undo = undo;
  RC.redo = redo;
})();
