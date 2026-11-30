// js/camera.js —— 环绕相机（球坐标）
// eye = target + dist · (cosP·sinYaw, sinP, cosP·cosYaw)
// 鼠标拖拽改变 yaw / pitch，滚轮改变 dist，三者互不干扰。

window.Camera = (function () {
  'use strict';

  var st = {
    yaw: 0, pitch: 0, dist: 10,
    target: [0, 0, 0],
    fov: 45, near: 0.1, far: 100,
    minDist: 4, maxDist: 26
  };

  function reset(cfg) {
    st.yaw = cfg.yaw;
    st.pitch = cfg.pitch;
    st.dist = cfg.dist;
    st.target = cfg.target.slice();
    st.fov = cfg.fov;
    st.near = cfg.near;
    st.far = cfg.far;
    st.minDist = cfg.minDist;
    st.maxDist = cfg.maxDist;
  }

  function eye() {
    var cp = Math.cos(radians(st.pitch));
    return [
      st.target[0] + st.dist * cp * Math.sin(radians(st.yaw)),
      st.target[1] + st.dist * Math.sin(radians(st.pitch)),
      st.target[2] + st.dist * cp * Math.cos(radians(st.yaw))
    ];
  }

  function view() {
    return lookAt(eye(), st.target, [0, 1, 0]);
  }

  function projection(aspect) {
    return perspective(st.fov, aspect, st.near, st.far);
  }

  function viewProj(aspect) {
    return mult(projection(aspect), view());
  }

  function orbit(dx, dy) {
    st.yaw += dx * 0.32;
    st.pitch = Math.max(-75, Math.min(82, st.pitch + dy * 0.28));
  }

  function zoom(wheelDelta) {
    st.dist = Math.max(st.minDist, Math.min(st.maxDist,
      st.dist * Math.exp(wheelDelta * 0.0011)));
  }

  return {
    state: st, reset: reset, eye: eye, view: view,
    projection: projection, viewProj: viewProj, orbit: orbit, zoom: zoom
  };
})();
