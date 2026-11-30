// js/textures.js —— 位图纹理与立方体环境贴图加载
// 关键点：
//   1. 颜色贴图用 SRGB8_ALPHA8 上传，采样时硬件自动转到线性空间；
//   2. 法线贴图必须保持线性（RGBA8），不能用 sRGB；
//   3. 2D 贴图上传前 UNPACK_FLIP_Y_WEBGL = true，让 v=0 对齐图像最后一行；
//   4. 立方体贴图不做 Y 翻转（六面图已按 cube 布局导出）。

window.Textures = (function () {
  'use strict';

  var WHITE = [255, 255, 255, 255];
  var FLAT_NORMAL = [128, 128, 255, 255];

  function solid(gl, rgba) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(rgba));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片加载失败: ' + url)); };
      img.src = url;
    });
  }

  function upload2D(gl, tex, img, srgb) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0,
      srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8,
      gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    // 地面斜视时各向异性过滤能显著减轻远处纹理糊成一片
    var ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
      var max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
  }

  // 一个材质所用的 color + normal 两张图；先占位，加载完成后原地替换
  function makeMap(gl, base) {
    var map = {
      color: solid(gl, WHITE),
      normal: solid(gl, FLAT_NORMAL),
      colorReady: false,
      normalReady: false
    };
    loadImage(base + '_color.jpg').then(function (img) {
      upload2D(gl, map.color, img, true);
      map.colorReady = true;
    }).catch(function (e) { console.warn(e.message); });

    loadImage(base + '_normal.jpg').then(function (img) {
      upload2D(gl, map.normal, img, false);
      map.normalReady = true;
    }).catch(function (e) { console.warn(e.message); });

    return map;
  }

  var FACE_NAMES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  var FACE_TARGETS = [
    'TEXTURE_CUBE_MAP_POSITIVE_X', 'TEXTURE_CUBE_MAP_NEGATIVE_X',
    'TEXTURE_CUBE_MAP_POSITIVE_Y', 'TEXTURE_CUBE_MAP_NEGATIVE_Y',
    'TEXTURE_CUBE_MAP_POSITIVE_Z', 'TEXTURE_CUBE_MAP_NEGATIVE_Z'
  ];

  function loadCubemap(gl, base) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    // 先用 1×1 占位，六面尺寸一致后再逐面替换
    for (var i = 0; i < 6; i++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.SRGB8_ALPHA8,
        1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(WHITE));
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

    FACE_NAMES.forEach(function (name, idx) {
      loadImage(base + name + '.jpg').then(function (img) {
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl[FACE_TARGETS[idx]], 0, gl.SRGB8_ALPHA8,
          gl.RGBA, gl.UNSIGNED_BYTE, img);
      }).catch(function (e) { console.warn(e.message); });
    });
    return tex;
  }

  function init(gl) {
    return {
      wood: makeMap(gl, 'textures/wood'),
      brick: makeMap(gl, 'textures/brick'),
      env: loadCubemap(gl, 'textures/env_')
    };
  }

  return { init: init, solid: solid };
})();
