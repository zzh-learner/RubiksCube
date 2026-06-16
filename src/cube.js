(function () {
  'use strict';

  window.RubiksCube = window.RubiksCube || {};

  var RC = window.RubiksCube;
  var scene = RC.scene;
  var renderer = RC.renderer;

  /* ---- Constants ---- */
  var CUBIE_SIZE = 0.92;
  var GRID_STEP = 1;
  var FACE_OFFSET = CUBIE_SIZE * 0.5 + 0.004;
  var AXIS_NAMES = ['x', 'y', 'z'];
  var AXES = {
    x: new THREE.Vector3(1, 0, 0),
    y: new THREE.Vector3(0, 1, 0),
    z: new THREE.Vector3(0, 0, 1)
  };

  var palette = {
    xPos: '#d8292f',
    xNeg: '#f97316',
    yPos: '#f7f8ee',
    yNeg: '#ffd21f',
    zPos: '#1fb65e',
    zNeg: '#2563eb'
  };

  /* ---- State ---- */
  var cubies = [];
  var interactiveMeshes = [];
  var stickerMaterials = new Map();

  /* ---- Helpers ---- */
  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function makeStickerMaterial(color) {
    if (stickerMaterials.has(color)) return stickerMaterials.get(color);

    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, 23, 23, 210, 210, 32);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    var base = new THREE.Color(color);
    var light = base.clone().lerp(new THREE.Color(0xffffff), 0.46);
    var dark = base.clone().lerp(new THREE.Color(0x101318), 0.23);
    var grad = ctx.createLinearGradient(38, 28, 218, 230);
    grad.addColorStop(0, '#' + light.getHexString());
    grad.addColorStop(0.48, color);
    grad.addColorStop(1, '#' + dark.getHexString());

    drawRoundedRect(ctx, 30, 30, 196, 196, 26);
    ctx.fillStyle = grad;
    ctx.fill();

    var shine = ctx.createLinearGradient(56, 42, 180, 128);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
    shine.addColorStop(0.42, 'rgba(255, 255, 255, 0.10)');
    shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    drawRoundedRect(ctx, 42, 40, 172, 82, 22);
    ctx.fillStyle = shine;
    ctx.fill();

    drawRoundedRect(ctx, 30, 30, 196, 196, 26);
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.stroke();

    drawRoundedRect(ctx, 24, 24, 208, 208, 32);
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(4, 5, 6, 0.88)';
    ctx.stroke();

    var texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.needsUpdate = true;

    var material = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      roughness: 0.5,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    stickerMaterials.set(color, material);
    return material;
  }

  function makeSticker(cubie, normal, color) {
    var sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(CUBIE_SIZE * 0.78, CUBIE_SIZE * 0.78),
      makeStickerMaterial(color)
    );
    sticker.position.copy(normal).multiplyScalar(FACE_OFFSET);
    sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    sticker.castShadow = false;
    sticker.receiveShadow = true;
    sticker.userData.cubie = cubie;
    sticker.userData.normalLocal = normal.clone();
    cubie.add(sticker);
    interactiveMeshes.push(sticker);
  }

  function createCubie(ix, iy, iz) {
    var cubie = new THREE.Group();
    cubie.position.set(ix * GRID_STEP, iy * GRID_STEP, iz * GRID_STEP);
    cubie.userData.initialPosition = cubie.position.clone();

    var body = new THREE.Mesh(
      new THREE.RoundedBoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE, 6, 0.075),
      new THREE.MeshStandardMaterial({
        color: 0x07090b,
        roughness: 0.64,
        metalness: 0.02
      })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.cubie = cubie;
    cubie.add(body);
    interactiveMeshes.push(body);

    if (ix === 1) makeSticker(cubie, AXES.x, palette.xPos);
    if (ix === -1) makeSticker(cubie, AXES.x.clone().negate(), palette.xNeg);
    if (iy === 1) makeSticker(cubie, AXES.y, palette.yPos);
    if (iy === -1) makeSticker(cubie, AXES.y.clone().negate(), palette.yNeg);
    if (iz === 1) makeSticker(cubie, AXES.z, palette.zPos);
    if (iz === -1) makeSticker(cubie, AXES.z.clone().negate(), palette.zNeg);

    scene.add(cubie);
    cubies.push(cubie);
  }

  function dominantSignedAxis(vector) {
    var abs = { x: Math.abs(vector.x), y: Math.abs(vector.y), z: Math.abs(vector.z) };
    var name = 'x';
    if (abs.y > abs.x && abs.y >= abs.z) name = 'y';
    if (abs.z > abs.x && abs.z > abs.y) name = 'z';
    var sign = vector[name] >= 0 ? 1 : -1;
    return { name: name, sign: sign };
  }

  function isSolved() {
    var faces = { 'x,1': [], 'x,-1': [], 'y,1': [], 'y,-1': [], 'z,1': [], 'z,-1': [] };
    var tempQuat = new THREE.Quaternion();

    for (var i = 0; i < cubies.length; i++) {
      var cubie = cubies[i];
      for (var j = 0; j < cubie.children.length; j++) {
        var child = cubie.children[j];
        if (!child.userData.normalLocal) continue;
        var worldNormal = child.userData.normalLocal.clone().applyQuaternion(cubie.getWorldQuaternion(tempQuat));
        var axis = dominantSignedAxis(worldNormal);
        var key = axis.name + ',' + axis.sign;
        if (!faces[key]) continue;
        faces[key].push(child.material);
      }
    }

    var keys = Object.keys(faces);
    for (var k = 0; k < keys.length; k++) {
      var group = faces[keys[k]];
      if (group.length !== 9) return false;
      var ref = group[0];
      for (var m = 1; m < group.length; m++) {
        if (group[m] !== ref) return false;
      }
    }
    return true;
  }

  /* ---- Initialize all 27 cubies ---- */
  for (var x = -1; x <= 1; x++) {
    for (var y = -1; y <= 1; y++) {
      for (var z = -1; z <= 1; z++) {
        createCubie(x, y, z);
      }
    }
  }

  /* ---- Exports ---- */
  RC.cubies = cubies;
  RC.interactiveMeshes = interactiveMeshes;
  RC.palette = palette;
  RC.AXES = AXES;
  RC.AXIS_NAMES = AXIS_NAMES;
  RC.CUBIE_SIZE = CUBIE_SIZE;
  RC.GRID_STEP = GRID_STEP;
  RC.FACE_OFFSET = FACE_OFFSET;
  RC.makeStickerMaterial = makeStickerMaterial;
  RC.createCubie = createCubie;
  RC.isSolved = isSolved;
})();
