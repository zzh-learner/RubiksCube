(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  /* ---- Audio ---- */
  var _audioCtx = null;
  var _muted = localStorage.getItem('rubiks-muted') === 'true';

  function ensureAudio() {
    if (!_audioCtx) {
      _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (_audioCtx.state === 'suspended') {
      _audioCtx.resume();
    }
  }

  function playClick() {
    if (_muted || !_audioCtx) return;
    var now = _audioCtx.currentTime;
    var osc = _audioCtx.createOscillator();
    var gain = _audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.04);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(_audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  function playCelebration() {
    if (_muted || !_audioCtx) return;
    var notes = [523, 659, 784, 1047];
    for (var i = 0; i < notes.length; i++) {
      (function (freq, idx) {
        var now = _audioCtx.currentTime + idx * 0.12;
        var osc = _audioCtx.createOscillator();
        var gain = _audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.35);
      })(notes[i], i);
    }
  }

  function toggleMute() {
    _muted = !_muted;
    localStorage.setItem('rubiks-muted', _muted ? 'true' : 'false');
    updateMuteButton();
  }

  function updateMuteButton() {
    var btn = document.querySelector('#mute');
    if (!btn) return;
    btn.textContent = _muted ? '🔇' : '🔊';
  }

  /* ---- Confetti ---- */
  var _confetti = [];
  var _confettiActive = false;

  var CONFETTI_COLORS = [
    '#d8292f', '#f97316', '#f7f8ee', '#ffd21f', '#1fb65e', '#2563eb',
    '#ff6b9d', '#c084fc', '#22d3ee', '#fbbf24'
  ];

  function spawnConfetti() {
    var scene = RC.scene;
    var geometry = new THREE.PlaneGeometry(0.08, 0.08);

    for (var i = 0; i < 150; i++) {
      var material = new THREE.MeshBasicMaterial({
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1
      });
      var mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(
        (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 0.5
      );
      mesh.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      scene.add(mesh);

      _confetti.push({
        mesh: mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          Math.random() * 4 + 2,
          (Math.random() - 0.5) * 6
        ),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        ),
        life: 0,
        maxLife: 2.0 + Math.random() * 0.5
      });
    }
    _confettiActive = true;
  }

  function updateConfetti(deltaSec) {
    if (!_confettiActive) return;
    var gravity = -9.8;
    var alive = [];

    for (var i = 0; i < _confetti.length; i++) {
      var p = _confetti[i];
      p.life += deltaSec;
      if (p.life >= p.maxLife) {
        RC.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        continue;
      }

      p.velocity.y += gravity * deltaSec;
      p.mesh.position.x += p.velocity.x * deltaSec;
      p.mesh.position.y += p.velocity.y * deltaSec;
      p.mesh.position.z += p.velocity.z * deltaSec;
      p.mesh.rotation.x += p.rotSpeed.x * deltaSec;
      p.mesh.rotation.y += p.rotSpeed.y * deltaSec;

      var fadeStart = p.maxLife * 0.6;
      if (p.life > fadeStart) {
        p.mesh.material.opacity = 1 - (p.life - fadeStart) / (p.maxLife - fadeStart);
      }
      alive.push(p);
    }

    _confetti = alive;
    if (_confetti.length === 0) _confettiActive = false;
  }

  /* ---- Idle auto-rotation ---- */
  var _idleTimer = null;
  var _lastTime = 0;

  function resetIdleTimer() {
    var controls = RC.controls;
    if (!controls) return;
    controls.autoRotate = false;
    if (_idleTimer) clearTimeout(_idleTimer);
    _idleTimer = setTimeout(function () {
      controls.autoRotate = true;
    }, 5000);
  }

  /* ---- Animation frame callback ---- */
  function onAnimate(time) {
    var deltaSec = _lastTime ? (time - _lastTime) / 1000 : 0;
    _lastTime = time;
    updateConfetti(deltaSec);
  }

  /* ---- Solve celebration ---- */
  function onSolve() {
    var statusEl = document.querySelector('#status');
    if (statusEl) statusEl.textContent = 'Solved!';
    spawnConfetti();
    playCelebration();
  }

  /* ---- Init ---- */
  function initEffects() {
    RC.addAnimationCallback(onAnimate);
    resetIdleTimer();

    var canvas = RC.renderer.domElement;
    canvas.addEventListener('pointerdown', function () {
      ensureAudio();
      resetIdleTimer();
    });
    canvas.addEventListener('pointerup', function () {
      resetIdleTimer();
    });

    var muteBtn = document.querySelector('#mute');
    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        ensureAudio();
        toggleMute();
      });
      updateMuteButton();
    }
  }

  /* ---- Exports ---- */
  RC.initEffects = initEffects;
  RC.playClick = playClick;
  RC.playCelebration = playCelebration;
  RC.resetIdleTimer = resetIdleTimer;
  RC.onSolve = onSolve;
})();
