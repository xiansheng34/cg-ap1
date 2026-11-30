// js/shaders.js —— 全部手写 GLSL ES 3.00 着色器
// main      : Phong / Blinn-Phong / Toon + 位图纹理 + 法线贴图 + 双阴影 + 环境反射 + 透明
// depth     : 阴影两遍渲染中的第一遍（只写深度）
// pick      : 颜色编码拾取
// highlight : 拾取后选中物体的菲涅耳边缘高亮

window.Shaders = (function () {
  'use strict';

  var MAIN_VS = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMatrix;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = uNormalMatrix * aNormal;
  vUv = aTexCoord;
  gl_Position = uViewProj * world;
}`;

  var MAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
precision highp samplerCubeShadow;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
out vec4 fragColor;

// ---------- 相机 / 材质 ----------
uniform vec3  uCameraPos;
uniform vec3  uDiffuseColor;
uniform vec3  uSpecularColor;
uniform vec3  uEmissive;
uniform vec2  uUvScale;
uniform float uAmbientStrength;
uniform float uDiffuseStrength;
uniform float uSpecularStrength;
uniform float uShininess;
uniform float uNormalStrength;
uniform float uReflectivity;
uniform float uTransparency;
uniform int   uFlags;          // bit0 环境 / bit1 漫反射 / bit2 镜面
uniform bool  uUseTexture;
uniform bool  uUseNormalMap;
uniform int   uShadingModel;   // 0 Phong / 1 Blinn-Phong / 2 Toon
uniform float uExposure;

// ---------- 光源 ----------
uniform vec3  uSunDir;         // 指向光源的单位向量
uniform vec3  uSunColor;
uniform float uSunIntensity;
uniform vec3  uPointPos;
uniform vec3  uPointColor;
uniform float uPointIntensity;
uniform vec3  uAttenuation;

// ---------- 贴图 ----------
uniform sampler2D       uTex;
uniform sampler2D       uNormalTex;
uniform samplerCube     uEnvMap;

// ---------- 阴影 ----------
uniform sampler2DShadow   uSunShadow;
uniform bool              uSunShadowOn;
uniform mat4              uLightVP;
uniform float             uShadowTexel;
uniform float             uShadowBias;
uniform float             uPcfRadius;

uniform samplerCubeShadow uPointShadow;
uniform bool              uPointShadowOn;
uniform float             uPointNear;
uniform float             uPointFar;
uniform float             uPointBias;

// 3×3 PCF
float sunVisibility(vec3 p, vec3 n) {
  if (!uSunShadowOn) return 1.0;
  vec4 lp = uLightVP * vec4(p + n * uShadowBias, 1.0);
  vec3 s = lp.xyz / lp.w * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 off = vec2(float(x), float(y)) * uShadowTexel * uPcfRadius;
      sum += texture(uSunShadow, vec3(s.xy + off, s.z));
    }
  }
  return sum / 9.0;
}

// 点光源阴影：把片元方向当作立方体贴图方向，参考深度按透视公式换算到 [0,1]
float pointVisibility(vec3 p, vec3 n) {
  if (!uPointShadowOn) return 1.0;
  vec3 shifted = p + n * uPointBias;
  vec3 d = shifted - uPointPos;
  float dist = length(d);
  if (dist > uPointFar) return 1.0;
  float ref = uPointFar / (uPointFar - uPointNear) * (1.0 - uPointNear / dist);
  return texture(uPointShadow, vec4(d / dist, ref));
}

// 用屏幕空间导数构造 TBN：无法线贴图切线属性时最省事且通用的做法
vec3 applyNormalMap(vec3 N, vec3 worldPos, vec2 uv) {
  vec3 dp1 = dFdx(worldPos);
  vec3 dp2 = dFdy(worldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  vec3 n = texture(uNormalTex, uv).xyz * 2.0 - 1.0;
  n.xy *= uNormalStrength;
  return normalize(TBN * n);
}

float toonRamp(float x) {
  if (x > 0.66) return 1.0;
  if (x > 0.33) return 0.55;
  if (x > 0.05) return 0.22;
  return 0.0;
}

// ACES 近似曲线：压缩高光、保留暗部层次，避免直接裁切成死白
vec3 acesToneMap(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float specularTerm(vec3 N, vec3 L, vec3 V) {
  if (uShadingModel == 0) {                    // 教材 Ch6 Phong：R·V
    return pow(max(dot(reflect(-L, N), V), 0.0), uShininess);
  }
  if (uShadingModel == 1) {                    // Blinn-Phong：N·H
    return pow(max(dot(N, normalize(L + V)), 0.0), uShininess);
  }
  float s = max(dot(N, normalize(L + V)), 0.0); // Toon：三档硬边高光
  return s > 0.95 ? 1.0 : (s > 0.89 ? 0.35 : 0.0);
}

void main() {
  vec2 uv = vUv * uUvScale;

  vec3 base = uDiffuseColor;
  if (uUseTexture) base *= texture(uTex, uv).rgb;

  vec3 N = normalize(vNormal);
  if (uUseNormalMap) N = applyNormalMap(N, vWorldPos, uv);

  vec3 V = normalize(uCameraPos - vWorldPos);

  float sunVis = sunVisibility(vWorldPos, N);
  float pointVis = pointVisibility(vWorldPos, N);

  vec3 Ls = normalize(uSunDir);
  vec3 Lp = normalize(uPointPos - vWorldPos);
  float d = length(uPointPos - vWorldPos);
  float att = 1.0 / (uAttenuation.x + uAttenuation.y * d + uAttenuation.z * d * d);

  vec3 diffuseSum = vec3(0.0);
  vec3 specSum = vec3(0.0);

  // ---- 方向光 ----
  float ndlS = max(dot(N, Ls), 0.0);
  if (uShadingModel == 2) ndlS = toonRamp(ndlS);
  diffuseSum += base * ndlS * uSunColor * uSunIntensity * sunVis;
  specSum += uSpecularColor * specularTerm(N, Ls, V) * uSunColor * uSunIntensity * sunVis;

  // ---- 点光源 ----
  float ndlP = max(dot(N, Lp), 0.0);
  if (uShadingModel == 2) ndlP = toonRamp(ndlP);
  diffuseSum += base * ndlP * uPointColor * uPointIntensity * att * pointVis;
  specSum += uSpecularColor * specularTerm(N, Lp, V) * uPointColor * uPointIntensity * att * pointVis;

  vec3 color = vec3(0.0);
  if ((uFlags & 1) != 0) color += uAmbientStrength * base;   // 环境项取 albedo
  if ((uFlags & 2) != 0) color += diffuseSum * uDiffuseStrength;
  if ((uFlags & 4) != 0) color += specSum * uSpecularStrength;
  color += uEmissive;

  // ---- 立方体环境贴图反射（归入“镜面”分量，便于三分量独立演示）----
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  if (uReflectivity > 0.0 && (uFlags & 4) != 0) {
    vec3 R = reflect(-V, N);
    vec3 env = texture(uEnvMap, R).rgb * 1.15;
    color = mix(color, env, clamp(uReflectivity * mix(0.65, 1.0, fres), 0.0, 1.0));
  }

  color = max(color, 0.0) * uExposure;
  color = acesToneMap(color);                   // 色调映射
  color = pow(color, vec3(1.0 / 2.2));          // 线性 → sRGB

  float alpha = uTransparency > 0.0
    ? clamp(uTransparency + 0.55 * fres, 0.0, 1.0)
    : 1.0;
  fragColor = vec4(color, alpha);
}`;

  var DEPTH_VS = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPosition, 1.0);
}`;

  var DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;

  var PICK_VS = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uViewProj;
void main() {
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}`;

  var PICK_FS = `#version 300 es
precision highp float;
uniform vec3 uColor;
out vec4 fragColor;
void main() { fragColor = vec4(uColor, 1.0); }`;

  var HIGHLIGHT_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
out vec4 fragColor;
uniform vec3 uCameraPos;
uniform vec3 uColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);
  float glow = 0.03 + 0.45 * rim;
  fragColor = vec4(uColor * glow, glow);
}`;

  function programs(gl) {
    return {
      main: initShaders(gl, MAIN_VS, MAIN_FS),
      depth: initShaders(gl, DEPTH_VS, DEPTH_FS),
      pick: initShaders(gl, PICK_VS, PICK_FS),
      highlight: initShaders(gl, MAIN_VS, HIGHLIGHT_FS)
    };
  }

  return { programs: programs };
})();
