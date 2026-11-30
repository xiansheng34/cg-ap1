// js/ui.js —— 参数面板
// 面板只读写 CONFIG.params 与“当前选中物体”的 material，渲染循环每帧读取，
// 因此所有控件都是“下一帧即生效”，不需要额外的刷新钩子。

window.UI = (function () {
  'use strict';

  var app = null;
  var refreshers = [];

  function $(id) { return document.getElementById(id); }

  function range(id, valId, get, set, digits) {
    var el = $(id), out = $(valId);
    el.addEventListener('input', function () {
      var v = parseFloat(el.value);
      set(v);
      out.textContent = v.toFixed(digits);
    });
    refreshers.push(function () {
      var v = get();
      el.value = v;
      out.textContent = Number(v).toFixed(digits);
    });
  }

  function check(id, get, set) {
    var el = $(id);
    el.addEventListener('change', function () { set(el.checked); });
    refreshers.push(function () { el.checked = !!get(); });
  }

  function matVal(key, fallback) {
    var o = app.selected;
    if (!o) return fallback;
    var v = o.material[key];
    return v === undefined ? fallback : v;
  }

  function setMat(key, value) {
    if (app.selected) app.selected.material[key] = value;
  }

  function syncMaterialPanel() {
    var o = app.selected;
    var hasTex = !!(o && o.texMap);
    $('selName').textContent = o ? o.name : '（未选中）';
    $('matTexture').disabled = !hasTex;
    $('matNormal').disabled = !hasTex;
    $('matNormalStrength').disabled = !hasTex;
    $('matTexture').checked = hasTex && o.material.useTexture !== false;
    $('matNormal').checked = hasTex && o.material.useNormalMap !== false;
    $('matNormalStrength').value = matVal('normalStrength', 1);
    $('matNormalStrengthVal').textContent = Number(matVal('normalStrength', 1)).toFixed(2);
    $('matDiffuse').value = matVal('diffuseColor', '#ffffff');
  }

  function refresh() {
    refreshers.forEach(function (fn) { fn(); });
    syncMaterialPanel();
  }

  // 拾取后把材质分组滚进可视区，避免面板太长看不到联动结果
  function focusMaterial() {
    var el = $('matSection');
    var panel = $('panel');
    if (el && panel) panel.scrollTop = Math.max(0, el.offsetTop - 10);
  }

  function init(app_) {
    app = app_;
    var p = app.params;

    // ---------- 光照 ----------
    range('sunIntensity', 'sunIntensityVal',
      function () { return p.sunIntensity; },
      function (v) { p.sunIntensity = v; }, 2);
    range('sunAzimuth', 'sunAzimuthVal',
      function () { return p.sunAzimuth; },
      function (v) { p.sunAzimuth = v; }, 0);
    range('sunElevation', 'sunElevationVal',
      function () { return p.sunElevation; },
      function (v) { p.sunElevation = v; }, 0);
    range('pointIntensity', 'pointIntensityVal',
      function () { return p.pointIntensity; },
      function (v) { p.pointIntensity = v; }, 1);
    range('exposure', 'exposureVal',
      function () { return p.exposure; },
      function (v) { p.exposure = v; }, 2);

    // ---------- 阴影 ----------
    check('sunShadow', function () { return p.sunShadow; }, function (v) { p.sunShadow = v; });
    check('pointShadow', function () { return p.pointShadow; }, function (v) { p.pointShadow = v; });

    var res = $('shadowRes');
    res.addEventListener('change', function () { p.shadowRes = parseInt(res.value, 10); });
    refreshers.push(function () { res.value = String(p.shadowRes); });

    range('shadowBias', 'shadowBiasVal',
      function () { return p.shadowBias; },
      function (v) { p.shadowBias = v; }, 4);
    range('pcfRadius', 'pcfRadiusVal',
      function () { return p.pcfRadius; },
      function (v) { p.pcfRadius = v; }, 1);
    range('pointShadowBias', 'pointShadowBiasVal',
      function () { return p.pointShadowBias; },
      function (v) { p.pointShadowBias = v; }, 3);

    // ---------- 着色模型 ----------
    var models = document.querySelectorAll('input[name="shading"]');
    Array.prototype.forEach.call(models, function (el) {
      el.addEventListener('change', function () {
        if (el.checked) p.shadingModel = parseInt(el.value, 10);
      });
    });
    refreshers.push(function () {
      Array.prototype.forEach.call(models, function (el) {
        el.checked = parseInt(el.value, 10) === p.shadingModel;
      });
    });

    // ---------- 三分量开关 ----------
    check('showAmbient', function () { return p.showAmbient; }, function (v) { p.showAmbient = v; });
    check('showDiffuse', function () { return p.showDiffuse; }, function (v) { p.showDiffuse = v; });
    check('showSpecular', function () { return p.showSpecular; }, function (v) { p.showSpecular = v; });

    // ---------- 材质（选中物体）----------
    range('matAmbient', 'matAmbientVal',
      function () { return matVal('ambient', 0.15); },
      function (v) { setMat('ambient', v); }, 2);
    range('matSpecular', 'matSpecularVal',
      function () { return matVal('specular', 0.5); },
      function (v) { setMat('specular', v); }, 2);
    range('matShininess', 'matShininessVal',
      function () { return matVal('shininess', 64); },
      function (v) { setMat('shininess', v); }, 0);
    range('matReflectivity', 'matReflectivityVal',
      function () { return matVal('reflectivity', 0); },
      function (v) { setMat('reflectivity', v); }, 2);
    range('matNormalStrength', 'matNormalStrengthVal',
      function () { return matVal('normalStrength', 1); },
      function (v) { setMat('normalStrength', v); }, 2);

    var color = $('matDiffuse');
    color.addEventListener('input', function () { setMat('diffuseColor', color.value); });

    check('matTexture',
      function () { return app.selected ? app.selected.material.useTexture !== false : false; },
      function (v) { setMat('useTexture', v); });
    check('matNormal',
      function () { return app.selected ? app.selected.material.useNormalMap !== false : false; },
      function (v) { setMat('useNormalMap', v); });

    $('btnReset').addEventListener('click', function () { app.resetCamera(); });

    refresh();
  }

  return { init: init, refresh: refresh, focusMaterial: focusMaterial };
})();
