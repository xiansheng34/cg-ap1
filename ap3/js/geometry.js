// js/geometry.js —— 纯 CPU 几何生成
// 统一输出交错顶点数组 [px,py,pz, nx,ny,nz, u,v]（stride = 8 floats）+ 索引数组。
// 本模块不接触 WebGL，方便单独检查数据。

window.Geometry = (function () {
  'use strict';

  function empty() { return { positions: [], normals: [], uvs: [], indices: [] }; }

  // 把多个子网格拼成一个：顶点属性顺序拼接，索引整体偏移
  function merge(list) {
    var out = empty();
    list.forEach(function (g) {
      var base = out.positions.length / 3;
      out.positions = out.positions.concat(g.positions);
      out.normals = out.normals.concat(g.normals);
      out.uvs = out.uvs.concat(g.uvs);
      for (var i = 0; i < g.indices.length; i++) out.indices.push(g.indices[i] + base);
    });
    return out;
  }

  // 在 XY 平面、朝 +Z 的矩形（墙 / 地板共用，地板由模型矩阵绕 X 转 -90°）
  function plane(w, h) {
    var g = empty(), hw = w / 2, hh = h / 2;
    g.positions = [
      -hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0
    ];
    g.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    g.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    g.indices = [0, 1, 2, 0, 2, 3];
    return g;
  }

  // 立方体：6 个面各自独立顶点，保证法线与 UV 正确
  function box(w, h, d) {
    var hw = w / 2, hh = h / 2, hd = d / 2;
    var faces = [
      // 法线, 四个角（逆时针，从外部看）
      { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
      { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
      { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
      { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
      { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
      { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] }
    ];
    var g = empty();
    faces.forEach(function (f, fi) {
      var base = fi * 4;
      f.v.forEach(function (p) {
        g.positions.push(p[0], p[1], p[2]);
        g.normals.push(f.n[0], f.n[1], f.n[2]);
      });
      g.uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    return g;
  }

  // 经纬细分球（UV 球）
  function sphere(radius, segU, segV) {
    segU = segU || 48; segV = segV || 32;
    var g = empty();
    for (var j = 0; j <= segV; j++) {
      var v = j / segV, phi = v * Math.PI;          // 0 → 北极
      var sp = Math.sin(phi), cp = Math.cos(phi);
      for (var i = 0; i <= segU; i++) {
        var u = i / segU, theta = u * Math.PI * 2;
        var x = sp * Math.cos(theta), y = cp, z = sp * Math.sin(theta);
        g.positions.push(x * radius, y * radius, z * radius);
        g.normals.push(x, y, z);
        g.uvs.push(u, 1 - v);
      }
    }
    for (var jj = 0; jj < segV; jj++) {
      for (var ii = 0; ii < segU; ii++) {
        var a = jj * (segU + 1) + ii;
        var b = a + segU + 1;
        g.indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return g;
  }

  // 圆环：主半径 R、管半径 r，环面位于 XZ 平面（Y 为轴）
  function torus(R, r, segU, segV) {
    segU = segU || 64; segV = segV || 28;
    var g = empty();
    for (var j = 0; j <= segV; j++) {
      var v = j / segV, phi = v * Math.PI * 2;
      var cp = Math.cos(phi), sp = Math.sin(phi);
      for (var i = 0; i <= segU; i++) {
        var u = i / segU, theta = u * Math.PI * 2;
        var ct = Math.cos(theta), st = Math.sin(theta);
        var nx = cp * ct, ny = sp, nz = cp * st;
        g.positions.push((R + r * cp) * ct, r * sp, (R + r * cp) * st);
        g.normals.push(nx, ny, nz);
        g.uvs.push(u, v);
      }
    }
    for (var jj = 0; jj < segV; jj++) {
      for (var ii = 0; ii < segU; ii++) {
        var a = jj * (segU + 1) + ii;
        var b = a + segU + 1;
        // 与球体不同：环面参数化下 (a,b,a+1) 才是从外部看的逆时针
        g.indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return g;
  }

  // 圆柱：中心在原点、沿 Y 轴，高 h（含顶 / 底盖）
  function cylinder(r, h, seg) {
    seg = seg || 32;
    var g = empty(), hy = h / 2;
    // 侧面
    for (var i = 0; i <= seg; i++) {
      var u = i / seg, th = u * Math.PI * 2;
      var cx = Math.cos(th), sz = Math.sin(th);
      g.positions.push(cx * r, -hy, sz * r, cx * r, hy, sz * r);
      g.normals.push(cx, 0, sz, cx, 0, sz);
      g.uvs.push(u, 0, u, 1);
    }
    for (var ii = 0; ii < seg; ii++) {
      var a = ii * 2;
      g.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    // 顶 / 底盖（扇形）
    [1, -1].forEach(function (dir) {
      var base = g.positions.length / 3;
      g.positions.push(0, dir * hy, 0);
      g.normals.push(0, dir, 0);
      g.uvs.push(0.5, 0.5);
      for (var k = 0; k <= seg; k++) {
        var th = k / seg * Math.PI * 2;
        g.positions.push(Math.cos(th) * r, dir * hy, Math.sin(th) * r);
        g.normals.push(0, dir, 0);
        g.uvs.push(0.5 + Math.cos(th) * 0.5, 0.5 + Math.sin(th) * 0.5);
      }
      for (var kk = 0; kk < seg; kk++) {
        // 顶盖从 +Y 看、底盖从 -Y 看都应为逆时针（外向法线）
        if (dir > 0) g.indices.push(base, base + 2 + kk, base + 1 + kk);
        else g.indices.push(base, base + 1 + kk, base + 2 + kk);
      }
    });
    return g;
  }

  // 桌子：桌面 + 4 条腿（一次合并，拾取时作为一个整体）
  function table() {
    var parts = [];
    parts.push(offset(box(3.0, 0.16, 1.6), 0, 1.02, 0));
    [[-1.36, -0.66], [1.36, -0.66], [-1.36, 0.66], [1.36, 0.66]].forEach(function (p) {
      parts.push(offset(box(0.14, 0.94, 0.14), p[0], 0.47, p[1]));
    });
    return merge(parts);
  }

  // 落地灯：细杆 + 圆盘底座（灯泡是独立发光物体）
  function lamp() {
    return merge([
      offset(cylinder(0.055, 2.4, 20), 0, 1.2, 0),
      offset(cylinder(0.32, 0.06, 28), 0, 0.03, 0)
    ]);
  }

  function offset(g, x, y, z) {
    for (var i = 0; i < g.positions.length; i += 3) {
      g.positions[i] += x; g.positions[i + 1] += y; g.positions[i + 2] += z;
    }
    return g;
  }

  // 按 config 的 type 分派
  function build(type, opt) {
    switch (type) {
      case 'plane': return plane(opt.size[0], opt.size[1]);
      case 'box': return box(opt.size[0], opt.size[1], opt.size[2]);
      case 'sphere': return sphere(opt.radius);
      case 'torus': return torus(opt.radius, opt.tube);
      case 'table': return table();
      case 'lamp': return lamp();
      default: throw new Error('未知几何类型: ' + type);
    }
  }

  // 交错成 Float32Array：8 floats / 顶点
  function interleave(g) {
    var out = new Float32Array(g.positions.length / 3 * 8);
    for (var i = 0, o = 0; i < g.positions.length / 3; i++) {
      out[o++] = g.positions[i * 3];
      out[o++] = g.positions[i * 3 + 1];
      out[o++] = g.positions[i * 3 + 2];
      out[o++] = g.normals[i * 3];
      out[o++] = g.normals[i * 3 + 1];
      out[o++] = g.normals[i * 3 + 2];
      out[o++] = g.uvs[i * 2];
      out[o++] = g.uvs[i * 2 + 1];
    }
    return { vertices: out, indices: new Uint32Array(g.indices) };
  }

  return { build: build, interleave: interleave, merge: merge };
})();
