// js/main.js —— 入口：初始化、尺寸自适应、截图预设、渲染循环

(function () {
  'use strict';

  var canvas = document.getElementById('glCanvas');
  var gl = initWebGL(canvas, { antialias: true });
  if (!gl) return;

  // 上下文丢失时避免页面静默卡死：记录日志，恢复后自动重载
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    console.warn('WebGL 上下文丢失，等待浏览器恢复…');
  });
  canvas.addEventListener('webglcontextrestored', function () {
    location.reload();
  });

  var textures = Textures.init(gl);
  Renderer.init(gl, textures);
  Camera.reset(CONFIG.camera);

  var app = {
    gl: gl,
    canvas: canvas,
    params: CONFIG.params,
    selected: null,
    resetCamera: function () { Camera.reset(CONFIG.camera); },
    applyShot: applyShot,
    findObject: function (id) {
      var found = null;
      Renderer.objects().forEach(function (o) { if (o.id === id) found = o; });
      return found;
    }
  };

  app.selected = null;               // 初始不选中，保持总览干净；单击后再高亮

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    var h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    Renderer.resize(w, h);
  }

  // ---------- 截图 / 演示预设（?shot=ambient 等）----------
  function applyShot(name) {
    var p = CONFIG.params;
    var badge = document.getElementById('badge');
    var cube = app.findObject('cube');
    var floor = app.findObject('floor');
    var labels = {
      ambient: '三分量：仅环境光',
      diffuse: '三分量：仅漫反射',
      specular: '三分量：仅镜面',
      all: '三分量：全部开启',
      phong: 'Phong',
      blinn: 'Blinn-Phong',
      toon: 'Toon 卡通着色',
      normal_on: '法线贴图：开',
      normal_off: '法线贴图：关',
      glass: '透明混合（玻璃球）',
      shadow_on: '阴影：开',
      shadow_off: '阴影：关',
      point_shadow: '点光源立方体阴影',
      default: ''
    };
    if (!(name in labels)) return;

    document.body.classList.add('shot');
    if (badge) {
      badge.textContent = labels[name];
      badge.style.display = labels[name] ? 'block' : 'none';
    }

    p.showAmbient = true;
    p.showDiffuse = true;
    p.showSpecular = true;
    p.shadingModel = 0;
    p.sunShadow = true;
    p.pointShadow = true;
    app.selected = null;               // 对比截图不要描边干扰

    if (name === 'ambient') {
      p.showDiffuse = false; p.showSpecular = false;
    } else if (name === 'diffuse') {
      p.showAmbient = false; p.showSpecular = false;
    } else if (name === 'specular') {
      p.showAmbient = false; p.showDiffuse = false;
    } else if (name === 'all') {
      // 全部开启
    } else if (name === 'phong' || name === 'blinn' || name === 'toon') {
      p.shadingModel = name === 'phong' ? 0 : (name === 'blinn' ? 1 : 2);
      Camera.state.target = [0.55, 0.85, 1.75];
      Camera.state.yaw = 18;
      Camera.state.pitch = 12;
      Camera.state.dist = 3.4;
    } else if (name === 'normal_on' || name === 'normal_off') {
      var on = name === 'normal_on';
      [floor, cube, app.findObject('wallBack'), app.findObject('wallLeft')]
        .forEach(function (o) { if (o) o.material.useNormalMap = on; });
      // 贴墙近景 + 低角度掠射光，让法线贴图的凹凸最明显
      p.sunAzimuth = 72;
      p.sunElevation = 20;
      Camera.state.target = [-0.2, 2.2, -3.4];
      Camera.state.yaw = 12;
      Camera.state.pitch = 4;
      Camera.state.dist = 6.8;
    } else if (name === 'glass') {
      Camera.state.target = [0.2, 1.0, 1.4];
      Camera.state.yaw = 22;
      Camera.state.pitch = 10;
      Camera.state.dist = 6.2;
    } else if (name === 'point_shadow') {
      // 关掉方向光，只留点光源，让立方体阴影成为画面唯一的光照来源
      p.sunIntensity = 0.0;
      p.sunShadow = false;
      p.pointIntensity = 5.0;
      p.pointShadow = true;
      Camera.state.target = [1.4, 0.9, 0.3];
      Camera.state.yaw = 22;
      Camera.state.pitch = 18;
      Camera.state.dist = 7.4;
    } else if (name === 'shadow_on') {
      // 阴影开启（与 05-all 同机位，便于对比）
    } else if (name === 'shadow_off') {
      p.sunShadow = false;
      p.pointShadow = false;
    }

    if (window.UI) UI.refresh();
  }

  UI.init(app);
  Input.init(app);

  window.addEventListener('resize', resize);
  resize();

  var shot = new URLSearchParams(location.search).get('shot');
  if (shot) applyShot(shot);

  window.APP = app;

  (function frame() {
    Renderer.render(app);
    requestAnimationFrame(frame);
  })();
})();
