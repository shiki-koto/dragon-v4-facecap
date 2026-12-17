# 龙角少年 V4.4 · 3D 面部捕捉

本地离线运行的 PS2 风格 3D 角色实时面部与手部捕捉控制台。内置 WebGL 2 渲染器、MediaPipe 面部/手部捕捉组件、实时发丝物理、PS2/CRT 风格滤镜以及可编辑的 Blender 模型源文件。

- **零额外依赖**：仅需 Python 3.10+ 标准库与支持 WebGL 2 的现代浏览器，无需 `pip` / `npm` 安装。
- **完全离线与本地处理**：Three.js、MediaPipe WASM 与 `.task` 模型均已随仓库内置；服务仅监听 `127.0.0.1`，摄像头画面仅在浏览器本地处理，不采集音频、不上传数据。
- **制作说明**：本项目的建模与面捕由 GPT 6.3 Astra 与 Gemini Neon 完成。

> [!IMPORTANT]
> **模型使用限制（除作者本人 `shiki-koto` 外）**
> - **禁止商用**：严禁用于任何直接或间接商业/盈利用途。
> - **禁止公开平台出现**：严禁将本模型及其任何画面（直播、录屏、视频、截图、渲染图、头像、二改衍生形象等）发布、上传或展示至任何公开社交平台、视频/直播平台或公开网站。
> - **仅限个人本机私下非公开学习与测试**，禁止二次分发。完整条款见 [LICENSE](LICENSE)。

## 效果预览

![控制台预览](docs/preview-console.jpg)

![表情与手势近景预览](docs/preview-closeup.jpg)

> 注：预览图中的木屋背景（及第一张图顶部的试作调试栏）仅为拍摄时的环境画面，本仓库打包版为纯净面捕控制台，默认提供灰紫、暖黑、绿幕与透明网格背景。

## 功能特性

- **实时面部捕捉**：基于 MediaPipe FaceLandmarker 驱动左右眨眼、睁大、视线、抬眉（震惊）、聚眉（困惑）、单眉上挑、微笑、张嘴、口型收圆、嘟嘴与倒 U 嘴；头颈采用三段双四元数混合，并支持上身轻微前倾/后仰跟随。支持自动与手动正脸校准、镜像开关和独立手动嘟嘴开关。
- **可选手部跟随**：通过独立 Web Worker 运行 MediaPipe HandLandmarker（默认关闭），驱动双手五指关节、小臂翻转、手腕弯曲、双指比心及点脸接触对齐。
- **头发物理**：175 束发丝实时二级物理模拟，支持摆动幅度、重力与阻尼独立调节与一键重置。
- **灵敏度调节与持久化**：提供 30 项动作灵敏度与 3 项头发物理滑块（双击单项恢复默认），点击「保存参数」将配置写入本地 `data/tracking_params.json`，下次启动自动恢复。
- **模型控制与 PS2/CRT 滤镜**：
  - 「无高光眼睛」开关：隐藏双眼反光白点与虹膜下缘柔光，同时保留瞳色、眨眼与视线跟随。
  - 4 档构图：特写、胸像、半身、全身，并支持上下位置微调。
  - 4 种预览背景：灰紫、暖黑、绿幕、透明网格。
  - 5 档着色滤镜：原版、C0 经典 480i、C1 霓虹夜影、C2 午夜幻梦、C3 樱紫暖炉，可调滤镜强度与复古暖光。

## 快速开始

### 环境要求

- Python 3.10 或更高版本
- 已开启硬件加速与 WebGL 2 的 Chrome 或 Edge 浏览器
- 摄像头（可选；无摄像头时可使用「动作演示」模式）

### 启动方式

- **Windows**：双击 `start.cmd`，或在终端运行：
  ```powershell
  py -3 server.py
  ```
- **macOS / Linux**：
  ```bash
  python3 server.py
  ```

启动后会自动打开 `http://127.0.0.1:17763/`。按 `Ctrl+C` 或直接关闭终端窗口即可退出。

### 命令行参数

| 参数 / 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `--port` / `FACECAP_PORT` | `17763` | 本地监听端口（如端口被占用可指定其他端口） |
| `--host` | `127.0.0.1` | 监听地址（仅接受 `127.0.0.1`、`localhost`、`[::1]` 访问） |
| `--no-open` | 关闭 | 启动后不自动打开浏览器 |

示例：

```bash
python3 server.py --port 17764 --no-open
```

## 使用说明

1. **动作演示**：点击「动作演示」即可在无摄像头情况下预览预设转头、眨眼、说话与头发摆动。
2. **开启摄像头与校准**：点击「开启摄像头」并授权，平视镜头、自然睁眼并放松闭嘴约 1 秒即可自动校准；如中性表情仍有偏移，可点击「校准正脸」重新取样。
3. **手部跟随**：在「面部捕捉」区打开「手部跟随」开关，让脸部与手腕同时入镜，手指间稍留空隙即可。关闭开关会自动释放识别 Worker。单目摄像头对深度与遮挡存在局限，双手交叉或过近时可能出现抖动。
4. **参数保存**：「全部重置」会还原全部 33 项滑块为默认值，「重置头发」仅还原 3 项头发参数；修改后需点击「保存参数」写入 `data/tracking_params.json`。

## 模型文件说明

- `web/actor.bin` 与 `web/actor.json`：运行时使用的 3D 网格、顶点色、法线与形态键数据。运行面捕无需安装或打开 Blender；直接修改 `.blend` 不会自动更新浏览器端模型。
- `model/dragon-boy.blend`：可编辑的 Blender 源文件（含全身网格、分层发束、骨骼与正交检查相机，需使用较新版 Blender 打开）。
  - 选中 `LiveRig`，可在物体属性「自定义属性」中调节 `blinkL`、`blinkR`、`jaw`、`smile`、`round`、`frown`、`brow`、`gazeX`、`gazeY`、`tilt`、`nod`、`turn`（弧度）以及 `noEyeHighlights`。
  - 姿态模式下可旋转 `Forearm.Roll.L/R`（局部 Y 轴）、`Wrist.L/R`（局部 X/Z 轴）及 `Thumb.CMC` / `Thumb.MCP` / `Thumb.IP`（`.L`/`.R`）检查手臂与拇指。
  - 左右手「手掌与五指」网格包含 `thumbWeb` 形态键，用于控制拇指张开时的虎口弧线。

## 目录结构

```text
dragon-v4-facecap/
├── LICENSE                 # 模型与代码使用许可（禁商用、仅作者可公开展示）
├── THIRD_PARTY_NOTICES.md  # 第三方依赖许可说明
├── server.py               # 本地静态资源与参数持久化服务（Python 标准库）
├── start.cmd               # Windows 一键启动脚本
├── docs/
│   ├── preview-console.jpg # 控制台效果预览图
│   └── preview-closeup.jpg # 近景表情与手势预览图
├── model/
│   └── dragon-boy.blend    # Blender 模型源文件
├── web/
│   ├── index.html          # 面捕控制台页面
│   ├── style.css           # 界面样式
│   ├── main.js             # 主循环与界面交互
│   ├── stage.js            # Three.js WebGL 2 渲染管线与后处理
│   ├── camera.js           # 摄像头采集、MediaPipe 面捕与自动校准
│   ├── expression.js       # 表情、眉眼与口型解算
│   ├── motion.js           # 灵敏度滑块、实时仪表盘与手动嘟嘴
│   ├── hair.js             # 175 束发丝物理模拟
│   ├── hands.js            # 手部捕捉调度与平滑
│   ├── hand-worker.js      # 手部识别 Web Worker
│   ├── hand-rig.js         # 手臂、前臂翻转与手指着色器绑定
│   ├── hand-contact.js     # 手指接触（比心 / 点脸）对齐解算
│   ├── fingers.js          # 手指关节定义与运动学
│   ├── draw.vert           # 顶点着色器（双四元数颈部、形态键与手部）
│   ├── draw.frag           # 角色着色、阴影采样与眼神光开关
│   ├── bloom.frag          # 辉光提取与分离模糊
│   ├── analog.frag         # PS2 抖动与 CRT / 蒸汽波后处理着色器
│   ├── actor.json          # 导出模型元数据
│   ├── actor.bin           # 导出模型二进制数据
│   └── vendor/             # 内置离线依赖（Three.js、MediaPipe WASM 与模型）
└── tests/
    ├── test_server.py      # 服务端路由、安全头与参数持久化测试
    ├── hair_physics.mjs    # 头发物理单元测试
    └── hand_contacts.mjs   # 手部 IK 与接触解算单元测试
```

## 运行测试

```bash
python3 -m unittest discover -s tests
node tests/hair_physics.mjs
node tests/hand_contacts.mjs
```

## 第三方组件与许可

- **本仓库模型与代码**：**禁止商用**；除作者本人（式 / `shiki-koto`）外，**禁止本模型及其任何画面出现在任何公开社交平台或公开渠道**，禁止未经授权二次分发。详见 [LICENSE](LICENSE)。
- **内置第三方组件**：Three.js（MIT）、MediaPipe Tasks Vision 及对应模型文件（Apache-2.0）的版权与许可信息见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
