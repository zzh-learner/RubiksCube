# 🧊 3x3 魔方 (Rubik's Cube)

一个基于 [Three.js](https://threejs.org/) 的浏览器交互式 3x3 魔方模拟器。

**无构建系统、无打包工具、无依赖管理** —— 纯 HTML / CSS / JS,直接打开 `index.html` 即可运行。

🌐 **在线体验:** https://zzh-learner.github.io/RubiksCube

## ✨ 功能

- 🎲 **Scramble** — 随机打乱(24 步)
- 🔄 **Reset** — 复位到已解状态
- ↩️ **Undo** — 撤销上一步
- 🔊 音效开关
- ⏱️ 步数计数器 & 计时器
- 🖱️ 鼠标/触屏拖拽转动魔方面
- 📷 右键拖拽(或双指)旋转视角,滚轮缩放

## 🚀 本地运行

直接用浏览器打开 `index.html` 即可,无需服务器。

## 🛠️ 技术栈

| 库 | 用途 |
|---|---|
| [three.js](https://threejs.org/) | 3D 渲染 |
| [tween.js](https://github.com/tweenjs/tween.js/) | 转动动画缓动 |
| Three.js OrbitControls | 视角控制 |
| RoundedBoxGeometry | 圆角魔方块 |

## 📂 项目结构

```
.
├── index.html          # 入口
├── styles.css          # 样式
├── vendor/             # 第三方库(打包后的单文件)
│   ├── three.min.js
│   ├── tween.umd.js
│   ├── OrbitControls.js
│   └── RoundedBoxGeometry.js
└── src/                # 应用源码(自执行函数,共享 window.RubiksCube)
    ├── scene.js        # 场景/相机/渲染器/灯光/动画循环
    ├── cube.js         # 27 个 cubie 的生成与贴纸纹理
    ├── interaction.js  # 拖拽转面(raycast + 旋转轴投影)
    ├── controls.js     # 打乱/复位按钮
    ├── effects.js      # 视觉特效
    ├── keyboard.js     # 键盘快捷键
    ├── stats.js        # 步数 & 计时
    └── main.js         # 入口
```

## 📦 部署

本项目通过 [GitHub Pages](https://pages.github.com/) 部署,从 `main` 分支根目录提供服务。推送到 `main` 即自动更新线上版本。

## 📝 许可证

MIT
