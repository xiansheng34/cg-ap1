// js/renderer.js —— GL 资源装配与每帧绘制顺序
// 顺序：① 方向光阴影 → ② 点光源阴影 → ③ 不透明物体 → ④ 透明物体 → ⑤ 选中高亮
// 所有物体共用 main 程序，材质参数逐物体以 uniform 传入。

window.Renderer = (function () {
  'use strict';

  var gl = null;
  var textures = null;
  var programs = null;
  var U = {};                   // main 程序的 uniform 位置
  var HU = {};                  // highlight 程序的 uniform 位置
  var OU = {};                  // 描边（复用 pick 程序）的 uniform 位置
  var objects = [];
  var whiteTex = null, flatNormalTex = null;

  var U_NAMES = [
    'uModel', 'uViewProj', 'uNormalMatrix', 'uCameraPos',
    'uDiffuseColor', 'uSpecularColor', 'uEmissive', 'uUvScale',
    'uAmbientStrength', 'uDiffuseStrength', 'uSpecularStrength', 'uShininess',
    'uNormalStrength', 'uReflectivity', 'uTransparency',
    'uFlags', 'uUseTexture', 'uUseNormalMap', 'uShadingModel', 'uExposure',
    'uSunDir', 'uSunColor', 'uSunIntensity',
    'uPointPos', 'uPointColor', 'uPointIntensity', 'uAttenuation',
    'uTex', 'uNormalTex', 'uEnvMap',
    'uSunShadow', 'uSunShadowOn', 'uLightVP', 'uShadowTexel', 'uShadowBias', 'uPcfRadius',
    'uPointShadow', 'uPointShadowOn', 'uPointNear', 'uPointFar', 'uPointBias'
  ];

  function hexToLinear(hex) {
    if (!hex) return [0, 0, 0];
    var n = parseInt(hex.replace('#', ''), 16);
    return [
      Math.pow(((n >> 16) & 255) / 255, 2.2),
      Math.pow(((n >> 8) & 255) / 255, 2.2),
      Math.pow((n & 255) / 255, 2.2)
    ];
  }

  function materialDefaults(m) {
    return {
      ambient: m.ambient !== undefined ? m.ambient : 0.15,
      diffuse: m.diffuse !== undefined ? m.diffuse : 1.0,
      specular: m.specular !== undefined ? m.specular : 0.5,
      shininess: m.shininess !== undefined ? m.shininess : 64,
      normalStrength: m.normalStrength !== undefined ? m.normalStrength : 1.0,
      reflectivity: m.reflectivity || 0,
      transparency: m.transparency || 0
    };
  }

  function createObject(cfg) {
    var mesh = Geometry.build(cfg.type, cfg);
    var data = Geometry.interleave(mesh);

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);

    var ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

    var stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.bindVertexArray(null);

    var p = cfg.position || [0, 0, 0];
    var r = cfg.rotation || [0, 0, 0];
    var rot = mult(rotateY(r[1]), mult(rotateX(r[0]), rotateZ(r[2])));
    var model = mult(translate(p[0], p[1], p[2]), rot);

    return {
      cfg: cfg,
      id: cfg.id,
      name: cfg.name,
      vao: vao,
      indexCount: data.indices.length,
      model: model,
      normalMatrix: normalMatrix(model),
      pickable: !!cfg.pickable,
      pickId: 0,
      castShadow: cfg.castShadow !== false,
      material: cfg.material,
      defaults: materialDefaults(cfg.material),
      texMap: cfg.material.texture ? textures[cfg.material.texture] : null
    };
  }

  function init(gl_, tex) {
    gl = gl_;
    textures = tex;
    programs = Shaders.programs(gl);
    if (!programs.main || !programs.depth || !programs.pick || !programs.highlight) {
      throw new Error('着色器初始化失败，见控制台');
    }

    whiteTex = Textures.solid(gl, [255, 255, 255, 255]);
    flatNormalTex = Textures.solid(gl, [128, 128, 255, 255]);

    Shadow.init(gl, programs.depth);
    Picking.init(gl, programs.pick);

    gl.useProgram(programs.main);
    U_NAMES.forEach(function (n) {
      U[n] = gl.getUniformLocation(programs.main, n);
    });
    gl.uniform1i(U.uTex, 0);
    gl.uniform1i(U.uNormalTex, 1);
    gl.uniform1i(U.uEnvMap, 2);
    gl.uniform1i(U.uSunShadow, 3);
    gl.uniform1i(U.uPointShadow, 4);
    gl.uniform1f(U.uPointNear, 0.05);

    ['uModel', 'uViewProj', 'uNormalMatrix', 'uCameraPos', 'uColor'].forEach(function (n) {
      HU[n] = gl.getUniformLocation(programs.highlight, n);
    });
    ['uModel', 'uViewProj', 'uColor'].forEach(function (n) {
      OU[n] = gl.getUniformLocation(programs.pick, n);
    });

    objects = CONFIG.objects.map(createObject);
    var pickId = 1;
    objects.forEach(function (o) {
      if (o.pickable) o.pickId = pickId++;
    });

    Shadow.ensureSun(CONFIG.params.shadowRes);
    Shadow.ensurePoint(512);

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  // ---------------- 每帧 ----------------
  function sunDirection(params) {
    var az = radians(params.sunAzimuth);
    var el = radians(params.sunElevation);
    // 指向光源的单位向量
    return normalize([
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az)
    ]);
  }

  function bindGlobal(state, viewProj) {
    var p = state.params;
    var camPos = Camera.eye();
    var toLight = sunDirection(p);
    var lamp = CONFIG.lights.lamp;

    gl.uniformMatrix4fv(U.uViewProj, false, flatten(viewProj));
    gl.uniform3fv(U.uCameraPos, camPos);

    gl.uniform3fv(U.uSunDir, toLight);
    gl.uniform3fv(U.uSunColor, hexToLinear(CONFIG.lights.sun.color));
    gl.uniform1f(U.uSunIntensity, p.sunIntensity);

    gl.uniform3fv(U.uPointPos, lamp.position);
    gl.uniform3fv(U.uPointColor, hexToLinear(lamp.color));
    gl.uniform1f(U.uPointIntensity, p.pointIntensity);
    gl.uniform3fv(U.uAttenuation, lamp.attenuation);

    var flags = 0;
    if (p.showAmbient) flags |= 1;
    if (p.showDiffuse) flags |= 2;
    if (p.showSpecular) flags |= 4;
    gl.uniform1i(U.uFlags, flags);
    gl.uniform1i(U.uShadingModel, p.shadingModel);
    gl.uniform1f(U.uExposure, p.exposure);

    gl.uniform1i(U.uSunShadowOn, p.sunShadow ? 1 : 0);
    gl.uniformMatrix4fv(U.uLightVP, false, flatten(Shadow.sun.vp));
    gl.uniform1f(U.uShadowTexel, 1.0 / p.shadowRes);
    gl.uniform1f(U.uShadowBias, p.shadowBias);
    gl.uniform1f(U.uPcfRadius, p.pcfRadius);

    gl.uniform1i(U.uPointShadowOn, p.pointShadow ? 1 : 0);
    gl.uniform1f(U.uPointFar, lamp.far);
    gl.uniform1f(U.uPointBias, p.pointShadowBias);

    // 纹理单元（阴影贴图每帧可能换尺寸，因此每帧重新绑定）
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, textures.env);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, Shadow.sun.tex);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, Shadow.point.tex);
  }

  function drawObject(o) {
    var m = o.material;

    gl.uniformMatrix4fv(U.uModel, false, flatten(o.model));
    gl.uniformMatrix3fv(U.uNormalMatrix, false, o.normalMatrix);
    gl.uniform3fv(U.uDiffuseColor, hexToLinear(m.diffuseColor || '#ffffff'));
    gl.uniform3fv(U.uSpecularColor, hexToLinear(m.specularColor || '#ffffff'));
    var em = hexToLinear(m.emissive || '#000000');
    var ei = m.emissiveIntensity !== undefined ? m.emissiveIntensity : 1;
    gl.uniform3f(U.uEmissive, em[0] * ei, em[1] * ei, em[2] * ei);
    gl.uniform2fv(U.uUvScale, m.uvScale || [1, 1]);

    gl.uniform1f(U.uAmbientStrength, m.ambient !== undefined ? m.ambient : 0.15);
    gl.uniform1f(U.uDiffuseStrength, m.diffuse !== undefined ? m.diffuse : 1.0);
    gl.uniform1f(U.uSpecularStrength, m.specular !== undefined ? m.specular : 0.5);
    gl.uniform1f(U.uShininess, Math.max(1, m.shininess !== undefined ? m.shininess : 64));
    gl.uniform1f(U.uNormalStrength, m.normalStrength !== undefined ? m.normalStrength : 1.0);
    gl.uniform1f(U.uReflectivity, m.reflectivity || 0);
    gl.uniform1f(U.uTransparency, m.transparency || 0);

    var useTex = !!o.texMap && m.useTexture !== false;
    var useNormal = useTex && m.useNormalMap !== false;
    gl.uniform1i(U.uUseTexture, useTex ? 1 : 0);
    gl.uniform1i(U.uUseNormalMap, useNormal ? 1 : 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, useTex ? o.texMap.color : whiteTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, useNormal ? o.texMap.normal : flatNormalTex);

    gl.bindVertexArray(o.vao);
    gl.drawElements(gl.TRIANGLES, o.indexCount, gl.UNSIGNED_INT, 0);
  }

  function drawList(list) {
    for (var i = 0; i < list.length; i++) drawObject(list[i]);
    gl.bindVertexArray(null);
  }

  function drawHighlight(o) {
    var aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    var vp = Camera.viewProj(aspect);

    // 1) 描边：把物体放大 5% 后只画背面（正面剔除），在轮廓外形成一圈描边
    gl.useProgram(programs.pick);
    gl.uniformMatrix4fv(OU.uModel, false, flatten(mult(o.model, scale(1.05, 1.05, 1.05))));
    gl.uniformMatrix4fv(OU.uViewProj, false, flatten(vp));
    gl.uniform3fv(OU.uColor, [0.30, 0.72, 1.0]);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.depthMask(false);
    gl.bindVertexArray(o.vao);
    gl.drawElements(gl.TRIANGLES, o.indexCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);

    // 2) 菲涅耳边缘光：让选中物体整体带一点冷色高光
    gl.useProgram(programs.highlight);
    gl.uniformMatrix4fv(HU.uModel, false, flatten(o.model));
    gl.uniformMatrix4fv(HU.uViewProj, false, flatten(vp));
    gl.uniformMatrix3fv(HU.uNormalMatrix, false, o.normalMatrix);
    gl.uniform3fv(HU.uCameraPos, Camera.eye());
    gl.uniform3fv(HU.uColor, [0.30, 0.72, 1.0]);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(o.vao);
    gl.drawElements(gl.TRIANGLES, o.indexCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function render(state) {
    var p = state.params;
    var aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    var viewProj = Camera.viewProj(aspect);

    // ---------- 第一遍：阴影 ----------
    Shadow.ensureSun(p.shadowRes);
    var toLight = sunDirection(p);
    var travel = [-toLight[0], -toLight[1], -toLight[2]];
    if (p.sunShadow) {
      Shadow.renderSun(objects, travel,
        CONFIG.lights.sun.shadowExtent,
        CONFIG.lights.sun.shadowNear,
        CONFIG.lights.sun.shadowFar);
    }
    if (p.pointShadow) {
      Shadow.renderPoint(objects, CONFIG.lights.lamp.position, 0.05, CONFIG.lights.lamp.far, 512);
    }

    // ---------- 第二遍：正常着色 ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0.045, 0.05, 0.065, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.useProgram(programs.main);
    bindGlobal(state, viewProj);

    var opaque = [], transparent = [];
    objects.forEach(function (o) {
      ((o.material.transparency || 0) > 0 ? transparent : opaque).push(o);
    });

    drawList(opaque);

    // 透明物体从远到近
    transparent.sort(function (a, b) {
      return distanceToCamera(b) - distanceToCamera(a);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawList(transparent);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    if (state.selected && state.selected.pickable) drawHighlight(state.selected);
  }

  function distanceToCamera(o) {
    var c = Camera.eye();
    var t = [o.model[12], o.model[13], o.model[14]];
    var dx = t[0] - c[0], dy = t[1] - c[1], dz = t[2] - c[2];
    return dx * dx + dy * dy + dz * dz;
  }

  function objectsList() { return objects; }

  return {
    init: init,
    render: render,
    objects: objectsList,
    resize: function (w, h) { Picking.resize(w, h); }
  };
})();
