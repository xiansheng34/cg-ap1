// js/input.js —— 鼠标 / 键盘交互
// 左键拖动：环绕视角；滚轮：缩放；原地单击：颜色编码拾取
// 键盘：1/2/3 切换 Phong / Blinn-Phong / Toon，R 重置视角

window.Input = (function () {
  'use strict';

  function init(app) {
    var canvas = app.canvas;
    var dragging = false;
    var moved = 0;
    var lastX = 0, lastY = 0;

    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      Camera.orbit(-dx, dy);
    });

    canvas.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      canvas.style.cursor = 'grab';
      canvas.releasePointerCapture(e.pointerId);
      if (moved < 5) pickAt(app, e.clientX, e.clientY);
    });

    canvas.addEventListener('pointercancel', function () {
      dragging = false;
      canvas.style.cursor = 'grab';
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      Camera.zoom(e.deltaY);
    }, { passive: false });

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      if (k === 'r') {
        app.resetCamera();
      } else if (k === 'escape') {
        clearSelection(app);
      } else if (k === '1' || k === '2' || k === '3') {
        app.params.shadingModel = parseInt(k, 10) - 1;
        UI.refresh();
      }
    });
  }

  function clearSelection(app) {
    if (!app.selected) return;
    app.selected = null;
    UI.refresh();
  }

  function pickAt(app, clientX, clientY) {
    var rect = app.canvas.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    var aspect = app.gl.drawingBufferWidth / app.gl.drawingBufferHeight;
    var id = Picking.pick(Renderer.objects(), Camera.viewProj(aspect),
      x, y, rect.width, rect.height);
    if (id <= 0) {                 // 点到空白处：取消选中
      clearSelection(app);
      return;
    }
    var found = null;
    Renderer.objects().forEach(function (o) {
      if (o.pickId === id) found = o;
    });
    if (found) {
      app.selected = found;
      UI.refresh();
      UI.focusMaterial();
    }
  }

  return { init: init };
})();
