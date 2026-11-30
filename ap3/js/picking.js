// js/picking.js —— 颜色编码拾取（教材 3.9 的拾取思想）
// 点击时把每个可选物体用唯一颜色画进离屏 FBO（带深度），
// 再 readPixels 读回鼠标所在的那 1 个像素，颜色编号即物体编号。
// 优点：拾取结果与真实轮廓完全一致，不需要为每种几何写射线求交。

window.Picking = (function () {
  'use strict';

  var gl = null, program = null;
  var fbo = null, colorTex = null, depthRB = null;
  var width = 0, height = 0;
  var uni = {};
  var pixel = new Uint8Array(4);

  function init(gl_, prog) {
    gl = gl_;
    program = prog;
    uni.model = gl.getUniformLocation(program, 'uModel');
    uni.viewProj = gl.getUniformLocation(program, 'uViewProj');
    uni.color = gl.getUniformLocation(program, 'uColor');

    colorTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    depthRB = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 1, 1);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);

    fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    resize(1, 1);
  }

  function resize(w, h) {
    if (w === width && h === height) return;
    width = w; height = h;
    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) console.error('拾取 FBO 不完整');
  }

  // screenX / screenY：CSS 像素坐标（左上角为原点）
  function pick(objects, viewProj, screenX, screenY, cssWidth, cssHeight) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uni.viewProj, false, flatten(viewProj));

    for (var i = 0; i < objects.length; i++) {
      var o = objects[i];
      if (!o.pickable) continue;
      var id = o.pickId;                     // 1..N，0 留给背景
      gl.uniform3f(uni.color, (id & 255) / 255, ((id >> 8) & 255) / 255, 0);
      gl.uniformMatrix4fv(uni.model, false, flatten(o.model));
      gl.bindVertexArray(o.vao);
      gl.drawElements(gl.TRIANGLES, o.indexCount, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);

    var scaleX = width / cssWidth, scaleY = height / cssHeight;
    var px = Math.floor(screenX * scaleX);
    var py = Math.floor(height - screenY * scaleY);
    px = Math.max(0, Math.min(width - 1, px));
    py = Math.max(0, Math.min(height - 1, py));
    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0.045, 0.05, 0.065, 1);

    return pixel[0] + pixel[1] * 256;        // 0 表示没点到物体
  }

  return { init: init, resize: resize, pick: pick };
})();
