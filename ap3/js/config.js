// js/config.js —— 场景参数的唯一数据源
// 位置单位：米（视觉尺度），角度单位：度。
// 修改这里的尺寸 / 材质 / 灯光即可调整整个场景，其他模块只负责解释这些数据。

window.CONFIG = {
  room: { width: 12, depth: 12, height: 8 },   // x∈[-6,6]，y∈[0,8]，z∈[-6,6]

  camera: {
    target: [0, 2.0, 0.2],
    yaw: 24,          // 绕 Y 轴方位角
    pitch: 14,        // 仰角
    dist: 13.2,
    fov: 45,
    near: 0.1,
    far: 90,
    minDist: 4,
    maxDist: 26
  },

  lights: {
    // 方向光：由方位角 / 仰角描述“光源所在方向”，渲染时取反得到光线传播方向
    sun: {
      azimuth: 40,
      elevation: 40,
      color: '#fff8f0',
      intensity: 1.7,
      shadowExtent: 9.5,   // 正交阴影相机的半宽（覆盖整个房间）
      shadowNear: 1.0,
      shadowFar: 45
    },
    // 点光源：与落地灯灯泡重合
    lamp: {
      position: [3.6, 2.52, -3.4],
      color: '#ffc98f',
      intensity: 2.4,
      far: 22,             // 点阴影立方体贴图的远平面
      attenuation: [1.0, 0.14, 0.045]   // 1 / (a0 + a1·d + a2·d²)
    }
  },

  // 运行时默认参数（UI 直接读写这个对象）
  params: {
    sunIntensity: 1.7,
    sunAzimuth: 40,
    sunElevation: 40,
    pointIntensity: 2.4,
    showAmbient: true,
    showDiffuse: true,
    showSpecular: true,
    shadingModel: 0,        // 0 Phong / 1 Blinn-Phong / 2 Toon
    sunShadow: true,
    pointShadow: true,
    shadowRes: 2048,
    shadowBias: 0.03,
    pcfRadius: 1.0,
    pointShadowBias: 0.05,
    exposure: 0.95
  },

  // 每个物体：transform + material。
  // pickable=false 的物体（墙 / 地板 / 灯泡）不参与拾取。
  objects: [
    {
      id: 'floor', name: '木地板', type: 'plane', size: [20, 20],
      position: [0, 0, 2], rotation: [-90, 0, 0],
      pickable: false, castShadow: false,
      material: {
        texture: 'wood', uvScale: [6, 6],
        ambient: 0.13, diffuse: 0.95, specular: 0.16, shininess: 28,
        useTexture: true, useNormalMap: true, normalStrength: 2.5,
        reflectivity: 0.0, transparency: 0.0
      }
    },
    {
      id: 'wallBack', name: '砖墙（后）', type: 'plane', size: [20, 14],
      position: [0, 7, -6], rotation: [0, 0, 0],
      pickable: false, castShadow: true,
      material: {
        texture: 'brick', uvScale: [5, 3.5],
        ambient: 0.22, diffuse: 0.82, specular: 0.02, shininess: 8,
        useTexture: true, useNormalMap: true, normalStrength: 2.5
      }
    },
    {
      id: 'wallLeft', name: '砖墙（左）', type: 'plane', size: [24, 14],
      position: [-6, 7, 0], rotation: [0, 90, 0],
      pickable: false, castShadow: true,
      material: {
        texture: 'brick', uvScale: [6, 3.5],
        ambient: 0.22, diffuse: 0.82, specular: 0.02, shininess: 8,
        useTexture: true, useNormalMap: true, normalStrength: 2.5
      }
    },
    {
      id: 'table', name: '木桌', type: 'table',
      position: [-1.8, 0, -2.0], rotation: [0, 0, 0],
      pickable: true, castShadow: true,
      material: {
        texture: 'wood', uvScale: [1.4, 1.4],
        ambient: 0.18, diffuse: 0.9, specular: 0.35, shininess: 48,
        useTexture: true, useNormalMap: true, normalStrength: 2.5
      }
    },
    {
      id: 'chrome', name: '镜面球', type: 'sphere', radius: 0.62,
      position: [-2.55, 1.72, -2.0], rotation: [0, 0, 0],
      pickable: true, castShadow: true,
      material: {
        diffuseColor: '#3a3f4a', specularColor: '#ffffff',
        ambient: 0.08, diffuse: 0.16, specular: 1.2, shininess: 280,
        useTexture: false, useNormalMap: false,
        reflectivity: 0.92
      }
    },
    {
      id: 'torus', name: '陶环', type: 'torus', radius: 0.38, tube: 0.13,
      position: [-1.05, 1.63, -2.0], rotation: [78, 0, 0],
      pickable: true, castShadow: true,
      material: {
        diffuseColor: '#2f9a94', specularColor: '#d8fffb',
        ambient: 0.16, diffuse: 0.85, specular: 0.95, shininess: 110,
        useTexture: false, useNormalMap: false
      }
    },
    {
      id: 'cube', name: '木箱', type: 'box', size: [1.25, 1.25, 1.25],
      position: [1.75, 0.625, 0.9], rotation: [0, 18, 0],
      pickable: true, castShadow: true,
      material: {
        texture: 'wood', uvScale: [2, 2],
        diffuseColor: '#dcbf94',
        ambient: 0.15, diffuse: 0.82, specular: 0.25, shininess: 60,
        useTexture: true, useNormalMap: true, normalStrength: 2.5
      }
    },
    {
      id: 'glass', name: '玻璃球', type: 'sphere', radius: 0.5,
      position: [-0.15, 0.5, 2.4], rotation: [0, 0, 0],
      pickable: true, castShadow: true,
      material: {
        diffuseColor: '#d6ecff', specularColor: '#ffffff',
        ambient: 0.10, diffuse: 0.28, specular: 1.4, shininess: 360,
        useTexture: false, useNormalMap: false,
        reflectivity: 0.32, transparency: 0.42
      }
    },
    {
      id: 'ceramic', name: '陶球', type: 'sphere', radius: 0.45,
      position: [1.15, 0.45, 2.35], rotation: [0, 0, 0],
      pickable: true, castShadow: true,
      material: {
        diffuseColor: '#b4483a', specularColor: '#fff2e8',
        ambient: 0.15, diffuse: 0.9, specular: 1.1, shininess: 120,
        useTexture: false, useNormalMap: false
      }
    },
    {
      id: 'lamp', name: '落地灯', type: 'lamp',
      position: [3.6, 0, -3.4], rotation: [0, 0, 0],
      pickable: true, castShadow: true,
      material: {
        diffuseColor: '#6d7280', specularColor: '#d8def0',
        ambient: 0.12, diffuse: 0.55, specular: 0.65, shininess: 70,
        useTexture: false, useNormalMap: false,
        reflectivity: 0.18
      }
    },
    {
      id: 'bulb', name: '灯泡', type: 'sphere', radius: 0.2,
      position: [3.6, 2.52, -3.4], rotation: [0, 0, 0],
      pickable: false, castShadow: false,
      material: {
        diffuseColor: '#2a2116', specularColor: '#000000',
        ambient: 0.0, diffuse: 0.0, specular: 0.0, shininess: 1,
        emissive: '#ffca8a', emissiveIntensity: 2.6,
        useTexture: false, useNormalMap: false
      }
    }
  ]
};






