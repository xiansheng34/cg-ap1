// js/shadow.js —— 阴影贴图（两遍渲染的第一遍）
// 方向光：2D 深度纹理 + 正交光源相机（单张阴影图）
// 点光源：立方体深度纹理 + 6 个 90° 透视光源相机（六个面各渲染一次）
// 第二遍（主着色）在 shaders.js 的 main 程序里完成：把片元位置变换到光源裁剪空间，
// 与存下来的深度比较得到可见性，再乘到漫反射 / 镜面项上。

window.Shadow = (function () {
  'use strict';

  var gl = null;
  var depthProgram = null;
  var uni = {};

  var sun = { fbo: null, tex: null, size: 0, vp: mat4() };
  var point = { fbo: null, tex: null, size: 1024, vps: [], near: 0.05, far: 22 };

  function init(gl_, program) {
    gl = gl_;
    depthProgram = program;
    uni.model = gl.getUniformLocation(program, 'uModel');
    uni.lightVP = gl.getUniformLocation(program, 'uLightVP');
  }

  // ---------------- 方向光 ----------------
  function ensureSun(size) {
    if (sun.size === size) return;
    if (sun.fbo) { gl.deleteFramebuffer(sun.fbo); gl.deleteTexture(sun.tex); }
    sun.size = size;

    sun.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sun.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // 比较模式让 shader 里 texture(sampler2DShadow, ...) 直接返回 0/1
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    sun.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sun.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D, sun.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) console.error('方向光阴影 FBO 不完整');
  }

  function renderSun(objects, travelDir, extent, near, far) {
    var center = [0, 2.0, 0];
    var eye = [
      center[0] - travelDir[0] * 22,
      center[1] - travelDir[1] * 22,
      center[2] - travelDir[2] * 22
    ];
    var view = lookAt(eye, center, [0, 1, 0]);
    var proj = ortho(-extent, extent, -extent, extent, near, far);
    sun.vp = mult(proj, view);

    gl.bindFramebuffer(gl.FRAMEBUFFER, sun.fbo);
    gl.viewport(0, 0, sun.size, sun.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.8, 4.0);
    drawDepth(objects, sun.vp);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------------- 点光源 ----------------
  function ensurePoint(size) {
    if (point.fbo) return;
    point.size = size;
    point.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, point.tex);
    for (var i = 0; i < 6; i++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.DEPTH_COMPONENT24,
        size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    point.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, point.fbo);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_CUBE_MAP_POSITIVE_X, point.tex, 0);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) console.error('点光源阴影 FBO 不完整');
  }

  // 六个面的朝向与 up（WebGL 立方体贴图的规定顺序）
  var FACE_DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  var FACE_UP = [[0, -1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, -1, 0]];

  function renderPoint(objects, pos, near, far, size) {
    ensurePoint(size);
    point.near = near;
    point.far = far;
    point.vps = [];

    var proj = perspective(90, 1, near, far);
    gl.bindFramebuffer(gl.FRAMEBUFFER, point.fbo);
    gl.viewport(0, 0, point.size, point.size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.8, 4.0);

    for (var i = 0; i < 6; i++) {
      var at = [pos[0] + FACE_DIR[i][0], pos[1] + FACE_DIR[i][1], pos[2] + FACE_DIR[i][2]];
      var view = lookAt(pos, at, FACE_UP[i]);
      var vp = mult(proj, view);
      point.vps.push(vp);

      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
        gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, point.tex, 0);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      drawDepth(objects, vp);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function drawDepth(objects, lightVP) {
    gl.useProgram(depthProgram);
    gl.uniformMatrix4fv(uni.lightVP, false, flatten(lightVP));
    for (var i = 0; i < objects.length; i++) {
      var o = objects[i];
      if (!o.castShadow) continue;
      gl.uniformMatrix4fv(uni.model, false, flatten(o.model));
      gl.bindVertexArray(o.vao);
      gl.drawElements(gl.TRIANGLES, o.indexCount, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  return {
    init: init,
    ensureSun: ensureSun,
    ensurePoint: ensurePoint,
    renderSun: renderSun,
    renderPoint: renderPoint,
    sun: sun,
    point: point
  };
})();
