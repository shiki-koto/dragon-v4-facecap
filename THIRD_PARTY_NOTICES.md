# Third-Party Notices

This project bundles the following third-party components inside `web/vendor/` so the application can run completely offline without external package managers or network requests.

## three.js

- **Files**: `web/vendor/three.module.js`, `web/vendor/three.core.js`, `web/vendor/LICENSE`
- **Version**: r187
- **License**: MIT License
- **Source**: https://github.com/mrdoob/three.js
- **Copyright**: Copyright © 2010-2026 three.js authors

The full license text is included in `web/vendor/LICENSE`.

## MediaPipe Tasks Vision & Models

- **Files**:
  - `web/vendor/vision_bundle.mjs`
  - `web/vendor/wasm/vision_wasm_internal.js`
  - `web/vendor/wasm/vision_wasm_internal.wasm`
  - `web/vendor/wasm/vision_wasm_nosimd_internal.js`
  - `web/vendor/wasm/vision_wasm_nosimd_internal.wasm`
  - `web/vendor/face.task` (MediaPipe FaceLandmarker model)
  - `web/vendor/hand.task` (MediaPipe HandLandmarker model)
- **License**: Apache License 2.0 (see upstream repository for full license and model terms)
- **Source**: https://github.com/google-ai-edge/mediapipe
- **Copyright**: Copyright Google LLC / The MediaPipe Authors
