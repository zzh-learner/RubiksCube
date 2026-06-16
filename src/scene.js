(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;

  /* ---- DOM ---- */
  var app = document.querySelector('#app');

  /* ---- Scene ---- */
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11151a);

  /* ---- Camera ---- */
  var camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(4.8, 4.0, 5.8);

  /* ---- Renderer ---- */
  var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  app.appendChild(renderer.domElement);

  /* ---- Animation callbacks ---- */
  var _animCallbacks = [];

  function addAnimationCallback(fn) {
    _animCallbacks.push(fn);
  }

  /* ---- OrbitControls ---- */
  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 10;
  controls.target.set(0, 0, 0);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.mouseButtons = {
    LEFT: undefined,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.ROTATE
  };
  controls.touches = {
    ONE: undefined,
    TWO: THREE.TOUCH.DOLLY_ROTATE
  };

  /* ---- Lights ---- */
  scene.add(new THREE.AmbientLight(0xffffff, 1.05));

  var keyLight = new THREE.DirectionalLight(0xffffff, 3.4);
  keyLight.position.set(4.5, 7.5, 5.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.camera.left = -5;
  keyLight.shadow.camera.right = 5;
  keyLight.shadow.camera.top = 5;
  keyLight.shadow.camera.bottom = -5;
  scene.add(keyLight);

  var fillLight = new THREE.DirectionalLight(0x8fbaff, 0.68);
  fillLight.position.set(-5, 3.2, -4);
  scene.add(fillLight);

  /* ---- Floor ---- */
  var floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.ShadowMaterial({ color: 0x05070a, opacity: 0.34 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.15;
  floor.receiveShadow = true;
  scene.add(floor);

  /* ---- Resize ---- */
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ---- Animation loop ---- */
  function animate(time) {
    requestAnimationFrame(animate);
    TWEEN.update(time);
    for (var i = 0; i < _animCallbacks.length; i++) {
      _animCallbacks[i](time);
    }
    controls.update();
    renderer.render(scene, camera);
  }

  /* ---- Exports ---- */
  RC.scene = scene;
  RC.camera = camera;
  RC.renderer = renderer;
  RC.controls = controls;
  RC.animate = animate;
  RC.addAnimationCallback = addAnimationCallback;
})();
