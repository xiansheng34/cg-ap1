# AP3 · 光照与纹理场景

一个手写 WebGL 2.0 的室内场景：砖墙 + 木地板 + 7 件可拾取物体，包含方向光与点光源、Phong / Blinn-Phong / Toon 三种着色模型、位图纹理与法线贴图、立方体环境贴图反射、方向光阴影贴图、点光源立方体阴影、透明混合，以及颜色编码拾取与描边高亮。

- **在线运行**：<https://xiansheng34.github.io/cg-ap1/ap3/>
- **技术栈**：原生 WebGL 2.0 + GLSL ES 3.00 + 课程 `Common/` 工具库（`MV.js` / `initShaders.js` / `webgl-utils.js`），无构建步骤
- **源码**：`ap3/` 目录（`index.html` + `js/` + `textures/`）

---

## 1. 运行方式

```bash
# 在仓库根目录（含 ap3/ 的目录）启动任意静态服务器
python -m http.server 8010
# 浏览器打开 http://localhost:8010/ap3/
```

> 必须通过 HTTP 访问，不能直接双击 `index.html`：纹理与立方体贴图受浏览器跨域策略限制，`file://` 下会加载失败。

无需安装依赖、无需打包。推荐 Chrome / Edge（需支持 WebGL 2.0 与 `sampler2DShadow` / `samplerCubeShadow`）。

---

## 2. 目录结构

```
ap3/
├── index.html            页面、参数面板、样式
├── Common/               课程工具库（MV.js 的 normalMatrix 已修正，见 §7.2）
│   ├── webgl-utils.js
│   ├── MV.js
│   └── initShaders.js
├── js/
│   ├── config.js         场景唯一数据源：房间尺寸、相机、灯光、物体与材质
│   ├── geometry.js       纯 CPU 几何生成（plane / box / sphere / torus / cylinder / 桌子 / 落地灯）
│   ├── textures.js       位图纹理与 cubemap 加载（sRGB / 线性 / flipY）
│   ├── shaders.js        全部 GLSL：main / depth / pick / highlight
│   ├── shadow.js         方向光 2D 阴影图 + 点光源 6 面立方体阴影
│   ├── picking.js        颜色编码拾取（离屏 FBO + readPixels）
│   ├── camera.js         球坐标环绕相机
│   ├── renderer.js       资源装配、每帧绘制顺序、材质 uniform
│   ├── ui.js             参数面板与选中物体材质联动
│   ├── input.js          鼠标 / 键盘
│   └── main.js           入口、尺寸自适应、截图预设
├── textures/             木地板、砖墙的 Color / NormalGL，以及天空盒 6 面
├── screenshots/          README 截图与 UV 展开示意图
└── README.md
```

---

## 3. 场景与交互

### 场景内容

| 物体 | 几何 | 材质要点 |
|---|---|---|
| 木地板 | 平面 | 木纹位图 + 法线贴图，接收阴影 |
| 砖墙（后 / 左） | 平面 | 砖纹理 + 法线贴图 |
| 木桌 | 桌面 + 4 腿合并 | 木纹，法线贴图 |
| 镜面球 | 球 | 反射率 0.92，立方体环境贴图反射 |
| 陶环 | 圆环 | 青绿色高光塑料，立放在桌面上 |
| 木箱 | 立方体 | 木纹 + 法线贴图，UV 展开示意的对象 |
| 玻璃球 | 球 | 透明度 0.42，`SRC_ALPHA, ONE_MINUS_SRC_ALPHA` 混合 |
| 陶球 | 球 | 红色陶瓷，用于对比三种着色模型 |
| 落地灯 | 细杆 + 底座 | 点光源位置与灯泡重合；灯泡为自发光球 |

- **光源 1**：方向光（暖白色，方位角 / 仰角可调，投射 2D 阴影贴图）
- **光源 2**：点光源（暖橙色，位于灯头，使用衰减 `1/(a0+a1·d+a2·d²)`，投射立方体阴影）
- **接收阴影**：地板、墙面、桌面、全部物体

### 操作说明

| 操作 | 效果 |
|---|---|
| 鼠标左键拖动 | 环绕旋转视角 |
| 滚轮 | 缩放（4–26 米） |
| 单击物体 | 颜色编码拾取；选中物体描边高亮，右侧面板滚动到该物体的材质参数 |
| 单击空白处 / `Esc` | 取消选中，隐藏描边 |
| `1` / `2` / `3` | 切换 Phong / Blinn-Phong / Toon |
| `R` | 重置相机 |

参数面板包含：方向光强度 / 方位角 / 仰角、点光源强度、曝光、两种阴影开关、阴影图分辨率、深度偏移、PCF 半径、点光阴影偏移、着色模型、环境 / 漫反射 / 镜面三个分量开关，以及当前选中物体的环境强度、漫反射颜色、镜面强度、高光指数、反射率、纹理 / 法线开关与法线强度。

### 复现截图

URL 加 `?shot=` 可进入固定机位、隐藏面板的演示模式，方便复现 README 中的对比图：

```
?shot=ambient|diffuse|specular|all
?shot=phong|blinn|toon
?shot=normal_on|normal_off
?shot=glass|shadow_off|point_shadow
```

![总览](screenshots/01-overview.png)

---

## 4. 必做内容逐项说明

### 4.1 场景搭建（≥5 个物体、≥2 种光源、地面接收阴影）

场景共 7 个可拾取物体 + 房间壳体 + 发光灯泡，两个光源的强度、方向 / 位置、阴影参数均可在面板实时调整。所有物体参数集中在 [`js/config.js`](js/config.js)，修改半径、距离、颜色不需要动渲染代码。

### 4.2 手写 Phong 着色器与三分量开关

片元着色器 [`js/shaders.js`](js/shaders.js) 中 `MAIN_FS` 完整实现：

```
环境项   = uAmbientStrength · base
漫反射项 = Σ  光色·强度·衰减 · max(N·L, 0) · base
镜面项   = Σ  光色·强度·衰减 · pow(max(R·V, 0), uShininess) · uSpecularColor
```

- Phong：`R = reflect(-L, N)`，`spec = pow(max(R·V,0), shininess)`
- Blinn-Phong：`H = normalize(L+V)`，`spec = pow(max(N·H,0), shininess)`
- Toon：把 `N·L` 量化为三档，高光按 `N·H` 阈值切成硬边色块

环境光强度、漫反射颜色、镜面强度、高光指数全部以 uniform 暴露，面板实时调节；`uFlags` 的 bit0/1/2 分别控制环境 / 漫反射 / 镜面是否参与最终颜色。四种组合截图：

| 仅环境光 | 仅漫反射 |
|---|---|
| ![仅环境](screenshots/02-ambient.png) | ![仅漫反射](screenshots/03-diffuse.png) |

| 仅镜面 | 全部开启 |
|---|---|
| ![仅镜面](screenshots/04-specular.png) | ![全部开启](screenshots/05-all.png) |

> 说明：环境贴图反射归入“镜面”分量，因此「仅环境」「仅漫反射」时镜面球与玻璃球不再显示反射，「仅镜面」与「全部开启」时才出现——这样四张对比图的分量归属更干净。

### 4.3 普通位图纹理与 UV 数据流

木地板、砖墙、木桌、木箱使用 `gl.texImage2D` 上传的位图（Color + NormalGL 各一张），顶点属性 `aTexCoord` 经 `uvScale` 平铺后采样。

![UV 展开与数据流](screenshots/uv-unwrap.svg)

数据流：`顶点 UV (u,v)` → `texture(uTex, uv × uvScale)` → `texel.rgb × uDiffuseColor` → Phong 累加 → gamma 输出。

纹理管线中的三个关键点（[`js/textures.js`](js/textures.js)）：

1. **颜色贴图用 `SRGB8_ALPHA8` 上传**，采样时硬件自动解码到线性空间，光照计算在线性空间完成；
2. **法线贴图必须用 `RGBA8`（线性）**，不能做 sRGB 解码；
3. 2D 贴图上传前 `UNPACK_FLIP_Y_WEBGL = true`，让 UV 的 `v=0` 对齐图像最后一行（OpenGL 纹理原点在左下）；立方体贴图不做翻转。

### 4.4 立方体环境贴图反射

镜面球使用 6 张 JPG 组成的 `TEXTURE_CUBE_MAP`，片元中：

```glsl
vec3 R = reflect(-V, N);
vec3 env = texture(uEnvMap, R).rgb * 1.15;
float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
if (uReflectivity > 0.0 && (uFlags & 4) != 0)   // 归入镜面分量
  color = mix(color, env, uReflectivity * mix(0.65, 1.0, fres));
```

反射率以 `uReflectivity` 暴露，面板可调；镜面球取 0.92，玻璃球取 0.32 并叠加透明度。

### 4.5 阴影贴图（两遍渲染）

**第一遍**（[`js/shadow.js`](js/shadow.js)）：从光源视角渲染纯深度。

- 方向光：正交光源相机 `ortho(-9.5, 9.5, -9.5, 9.5, 1, 45)`，深度写入 `DEPTH_COMPONENT24` 的 2D 纹理（默认 2048²，可切 1024/2048/4096）；
- 点光源：透视相机 + 90° FOV，沿 6 个立方体面各渲染一次，写入立方体深度纹理（512²/面），六个面的朝向按 WebGL cubemap 规定（+X 的 up 为 -Y 等）。

**第二遍**（`MAIN_FS`）：把片元位置变换到光源裁剪空间，取阴影图深度比较：

```glsl
// 方向光：3×3 PCF + 沿法线的世界空间偏移
vec4 lp = uLightVP * vec4(p + n * uShadowBias, 1.0);
vec3 s = lp.xyz / lp.w * 0.5 + 0.5;
sum += texture(uSunShadow, vec3(s.xy + offset, s.z));

// 点光源：方向即 cubemap 采样方向，透视深度换算到 [0,1]
float ref = uPointFar / (uPointFar - uPointNear) * (1.0 - uPointNear / dist);
float vis = texture(uPointShadow, vec4(dir, ref));
```

深度纹理开启 `COMPARE_REF_TO_TEXTURE` + `LEQUAL`，GLSL 中直接用 `sampler2DShadow` / `samplerCubeShadow` 采样，返回 0/1 可见性，再乘到漫反射与镜面项上。

阴影相机参数可调：分辨率、深度偏移、PCF 半径、点光偏移、两种阴影独立开关。关闭阴影的对比：

![关闭阴影](screenshots/12-shadow-off.png)

### 4.6 拾取调参

[`js/picking.js`](js/picking.js) 使用**颜色编码拾取**（教材 3.9 思想）：

1. 点击时把每个可选物体用唯一 RGB 画进离屏 FBO（带深度，保证被遮挡物体不会被选中）；
2. `gl.readPixels` 读取鼠标所在 1 个像素，颜色编号 → 物体编号；
3. 选中后：
   - **描边**：把物体放大 5% 后只渲染其背面（正面剔除，`cullFace(FRONT)`），在轮廓外形成一圈蓝色描边；
   - **菲涅耳边缘光**：叠加 `pow(1 - N·V, 2.2)` 的冷色高光；
   - 右侧面板自动滚动到「材质」分组，所有滑条切换为该物体的材质参数。

![拾取与面板联动](screenshots/13-picking.png)

颜色编码拾取的优点是结果与真实轮廓完全一致，不需要为球、圆环、合并的桌子分别写射线求交。

---

## 5. 选做扩展

### E1 · 法线 / 凹凸贴图对比

- 木地板、砖墙、木桌、木箱均使用 ambientCG 的 NormalGL 法线贴图；
- 片元中用**屏幕空间导数**构造 TBN（不依赖切线顶点属性）：

```glsl
vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
mat3 TBN = mat3(normalize(T), normalize(B), N);
N = normalize(TBN * (texture(uNormalTex, uv).xyz * 2.0 - 1.0));
```

- 面板提供「使用法线贴图」开关与 0–3 的强度滑条，可实时观察砖墙与地板的凹凸变化。

| 法线贴图开 | 法线贴图关 |
|---|---|
| ![法线开](screenshots/06-normal-on.png) | ![法线关](screenshots/07-normal-off.png) |

### E2 · 点光源阴影 + 透明物体

- 点光源使用**立方体深度贴图**（6 面各一次深度 pass），与方向光阴影共用同一套 depth 着色器与深度比较逻辑；
- 场景中的玻璃球开启 `transparency = 0.42`，使用 `SRC_ALPHA, ONE_MINUS_SRC_ALPHA` 混合，并在片元中按菲涅耳提高边缘不透明度，形成玻璃质感；
- 透明物体在渲染顺序中排在不透明物体之后、从远到近绘制。

点光源阴影证据：关闭方向光、只留点光源后，桌面、木箱与球体在地面投下清晰的放射状阴影：

![点光源立方体阴影](screenshots/14-point-shadow.png)

![透明玻璃球](screenshots/11-glass.png)

### E3 · Blinn-Phong / Toon 对比

同一场景、同一机位切换三种模型（`1/2/3` 或面板单选）：

| Phong | Blinn-Phong | Toon |
|---|---|---|
| ![Phong](screenshots/08-phong.png) | ![Blinn](screenshots/09-blinn.png) | ![Toon](screenshots/10-toon.png) |

Phong 与 Blinn 的高光形状差异在球面上最直观；Toon 将 `N·L` 量化为三档、`N·H` 切成硬边色块，形成卡通分色。

---

## 6. 渲染顺序

```
① 方向光阴影 pass（深度 FBO）
② 点光源阴影 pass（6 面立方体深度）
③ 清屏，绘制不透明物体
④ 绘制透明物体（深度写入关闭，从远到近）
⑤ 选中物体：描边 pass + 菲涅耳边缘光
```

---

## 7. 关键实现与踩坑记录

### 7.1 坐标系与法线

- 使用 `MV.js` 的 `mat4` / `mat3` 构造模型矩阵：`T · Ry · Rx · Rz`；
- 法线用 `uNormalMatrix` 变换，再 `normalize`，避免非均匀缩放导致法线偏斜；
- 球、圆环、圆柱侧面与顶/底盖、立方体、平面全部统一为**从外部看的逆时针（CCW）绕序**；主渲染关闭背面剔除以简化透明物体，描边 pass 则用 `cullFace(FRONT)` 只画放大外壳的背面，因此轮廓只出现在物体外缘。

### 7.2 修正 `MV.normalMatrix` 的列主序索引

课程库 `MV.js` 的 `normalMatrix()` 原先按行主序写入代数余子式矩阵，而 GLSL 的 `mat3` 按列主序解释数组，两者叠加后对旋转矩阵得到的并不是逆转置：旋转过的平面（左墙）法线反向、完全不受方向光照射，立方体的法线 x 分量符号也反了。现在改为先求 3×3 的逆 `inv`，再按行主序依次写入数组（GLSL 读到的即 `inv` 的转置），并用数值用例验证：左墙 `+z → +x`、地板 `+z → +y`、旋转 18° 的立方体 `+z → (0.309, 0, 0.951)`。该修改已在本项目 `Common/MV.js` 中注释说明。

### 7.3 阴影偏移

- 阴影图分辨率 2048、正交范围 19 米时，一个 texel 约 0.009 米；在 40° 入射角下深度斜率约 0.03 米，因此深度偏移默认取 0.03（可调），并叠加法线方向偏移与 `polygonOffset(1.8, 4.0)`；
- 点光阴影使用世界空间法线偏移 0.05，避免立方体面接缝处出现漏光。

### 7.4 纹理与颜色空间

- 颜色贴图 `SRGB8_ALPHA8`，法线贴图 `RGBA8`；
- 材质颜色在 JS 中由 sRGB 十六进制转到线性（`pow(c/255, 2.2)`），最终片元做一次 `pow(1/2.2)` 输出；
- 立方体贴图按 6 个面分别上传，`CLAMP_TO_EDGE` + `LINEAR`，方向使用 `reflect(-V, N)`。

### 7.5 性能

- 场景是静态的，阴影图**只在光源方位角 / 仰角 / 阴影分辨率或开关变化时重算**，相机环绕与材质调参不会触发阴影 pass；因此默认帧率下几乎没有额外的阴影开销；
- 拾取只在点击时渲染一次离屏 FBO，`readPixels` 会产生一次 GPU stall，这是颜色编码拾取的固有代价。

---

## 8. 素材来源

| 素材 | 来源 | 许可 |
|---|---|---|
| 木地板 `WoodFloor051`（Color / NormalGL） | <https://ambientcg.com/view?id=WoodFloor051> | CC0 |
| 砖墙 `Bricks075A`（Color / NormalGL） | <https://ambientcg.com/view?id=Bricks075A> | CC0 |
| 天空盒 6 面（right/left/top/bottom/front/back） | [LearnOpenGL](https://learnopengl.com/Advanced-OpenGL/Cubemaps) 配套资源 `resources/textures/skybox/` | 教学用途，来源已注明 |

所有几何、着色器、交互、UI 均为本项目自行实现；未使用 Three.js 或其它引擎。

---

## 9. 自检对照（评分量规）

| 维度 | 对应实现 | 证据 |
|---|---|---|
| 光照正确性 3 | 手写 Phong 三分量、参数面板实时调节、三分量独立开关 | 图 02–05 |
| 纹理与环境贴图 2 | 位图纹理 + 法线贴图、UV 展开图、立方体环境贴图反射 | uv-unwrap.svg、06/07 |
| 阴影 2 | 方向光 2D 阴影 + 点光立方体阴影、参数可调、两遍原理 | 图 05 / 12 / 14、§4.5 |
| 拾取交互 1 | 颜色编码拾取 + 描边 + 面板联动 | 13-picking |
| 代码与文档 1 | 分文件模块、集中配置、README | 目录结构、§2 |
| 选做 +2 | E1 法线贴图、E2 点光阴影 + 透明、E3 Blinn/Toon | 图 06–11、14 |

---

## 10. 可能的抽问点（自测）

1. **为什么阴影要渲染两遍？** 第一遍只记录“从光源看最近的深度”，第二遍从相机看时比较同一光线的深度，判断片元是否被遮挡；深度图比在片元里做光线求交便宜得多。
2. **点光源为什么用立方体贴图？** 点光源向所有方向发光，需要 6 个 90° 透视相机覆盖整个球面；立方体贴图正好按方向索引。
3. **法线贴图为什么需要 TBN？** 贴图存的是切线空间法线，必须用切线、副切线、法线构成的基变换到世界空间；本实现用屏幕空间导数构造 TBN，省去切线顶点属性。
4. **颜色贴图为什么用 sRGB，法线贴图不用？** sRGB 只对“颜色”有意义；法线是方向向量，做 sRGB 解码会破坏其几何含义。
5. **为什么透明物体最后画、且关闭深度写入？** 混合需要先有背景颜色；关闭深度写入避免透明物体遮挡它后面的透明物体，并按从远到近排序。
6. **拾取为什么不用射线求交？** 颜色编码拾取对任意三角网格都精确到像素，且实现只需一个离屏 FBO；代价是一次 `readPixels` 同步。
