precision highp float;
varying vec2 coord;
uniform sampler2D pic, zbuf, bloomTex;
uniform vec2 stepPx, outSize;
uniform float unit, warmth, preset, retro, uTime, hasBg;

// --- Authentic PS2 Graphics Synthesizer & Analog CRT Primitives ---

float hash(vec2 v) {
 vec3 q = fract(v.xyx * vec3(0.1031, 0.1030, 0.0973));
 q += dot(q, q.yzx + 33.33);
 return fract((q.x + q.y) * q.z);
}

float vnoise(vec2 p) {
 vec2 i = floor(p), f = fract(p);
 f = f * f * (3.0 - 2.0 * f);
 return mix(
  mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
  mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
  f.y
 );
}

// Exact PS2 Graphics Synthesizer 4x4 ordered Bayer / DIMX dither in [-0.46875, +0.46875]
float bayer4(vec2 px) {
 vec2 c = mod(floor(px), 4.0);
 vec2 b0 = mod(c, 2.0);
 vec2 b1 = floor(c * 0.5);
 float xor0 = abs(b0.x - b0.y);
 float xor1 = abs(b1.x - b1.y);
 float m = 8.0 * xor0 + 4.0 * b0.y + 2.0 * xor1 + b1.y;
 return (m + 0.5) / 16.0 - 0.5;
}

// NTSC YIQ color space (S-Video / Composite analog chroma bandwidth simulation)
vec3 rgb2yiq(vec3 c) {
 return vec3(
  dot(c, vec3( 0.2990,  0.5870,  0.1140)),
  dot(c, vec3( 0.5959, -0.2746, -0.3213)),
  dot(c, vec3( 0.2115, -0.5227,  0.3112))
 );
}

vec3 yiq2rgb(vec3 y) {
 return vec3(
  y.x + 0.9563 * y.y + 0.6210 * y.z,
  y.x - 0.2721 * y.y - 0.6474 * y.z,
  y.x - 1.1070 * y.y + 1.7046 * y.z
 );
}

vec3 safeSample(vec2 uv, vec3 fallback) {
 vec4 s = texture2D(pic, clamp(uv, vec2(0.001), vec2(0.999)));
 return s.a > 0.22 ? (s.rgb / s.a) : fallback;
}

// Horizontal YIQ chroma bleed (melts CG edges & fuses character silhouette with cabin seamlessly)
vec3 chromaBleedYIQ(vec2 uv, vec3 centerRgb, float spreadPx, float lumaSoft) {
 vec3 yiqC = rgb2yiq(centerRgb);
 vec2 iqAcc = yiqC.yz * 0.28;
 float wAcc = 0.28;
 float yAcc = yiqC.x * 0.58;
 float wyAcc = 0.58;
 for (int i = -2; i <= 2; i++) {
  if (i == 0) continue;
  float fi = float(i);
  vec2 ofs = vec2(fi * spreadPx * stepPx.x, 0.0);
  vec4 s = texture2D(pic, clamp(uv + ofs, vec2(0.001), vec2(0.999)));
  float w = (abs(fi) < 1.5 ? 0.24 : 0.12) * smoothstep(0.18, 0.78, s.a);
  if (w > 0.001) {
   vec3 syiq = rgb2yiq(s.rgb / max(s.a, 0.001));
   iqAcc += syiq.yz * w;
   wAcc += w;
   if (abs(fi) < 1.5) {
    yAcc += syiq.x * w * lumaSoft;
    wyAcc += w * lumaSoft;
   }
  }
 }
 return clamp(yiq2rgb(vec3(yAcc / wyAcc, iqAcc / wAcc)), 0.0, 1.35);
}

// CRT RGB electron-beam misconvergence (stronger gently toward outer CRT glass edges)
vec3 crtConvergence(vec2 uv, vec3 baseRgb, float baseShiftPx, float edgeBoost) {
 float edgeDist = length((uv - 0.5) * vec2(1.15, 1.0));
 float shift = baseShiftPx * (1.0 + edgeBoost * edgeDist * edgeDist);
 vec2 dx = vec2(shift * stepPx.x, 0.0);
 vec2 dy = vec2(0.0, shift * 0.22 * stepPx.y);
 vec3 rTap = safeSample(uv + dx + dy, baseRgb);
 vec3 bTap = safeSample(uv - dx - dy, baseRgb);
 return vec3(
  mix(baseRgb.r, rTap.r, 0.68),
  baseRgb.g,
  mix(baseRgb.b, bTap.b, 0.68)
 );
}

// Filmic phosphor shoulder compression (keeps neon/fire highlights rich instead of clipped white)
vec3 softShoulder(vec3 c, float knee) {
 return c / (1.0 + knee * max(vec3(0.0), c - 0.64));
}

// 3-band split toning (shadows, midtones, highlights)
vec3 splitTone(vec3 c, vec3 shTint, vec3 midTint, vec3 hiTint) {
 float lum = clamp(dot(c, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
 float shW = pow(1.0 - lum, 2.05);
 float hiW = pow(lum, 1.85);
 float midW = clamp(1.0 - shW - hiW, 0.0, 1.0);
 return c * (shTint * shW + midTint * midW + hiTint * hiW);
}

// Authentic PS2 4x4 DIMX ordered dither
vec3 ps2Dither(vec3 c, vec2 gridPx, float levels, float strength) {
 float d = bayer4(gridPx);
 vec3 q = floor(c * levels + 0.5 + d) / levels;
 return mix(c, q, strength);
}

// Smooth S-curve contrast around pivot
vec3 sCurve(vec3 c, float amount, float pivot) {
 vec3 x = clamp(c, 0.0, 1.0);
 vec3 curved = x * x * (3.0 - 2.0 * x);
 vec3 shifted = clamp((x - pivot) * (1.0 + amount * 0.42) + pivot, 0.0, 1.0);
 return mix(x, mix(shifted, curved, 0.36), amount);
}

// Subtle Vaporwave hue-aware color harmonization (pulls blue window to electric cyan-indigo,
// warm fire/wood toward sunset coral-peach, shadows toward twilight violet, while protecting skin!)
vec3 vaporwaveHarmonize(vec3 c, float violetAmt, float cyanAmt, float coralAmt) {
 float luma = dot(c, vec3(0.299, 0.587, 0.114));
 // Detect cool-blue regions (snowy pine window, indigo horns, cool shadows)
 float blueDom = clamp((c.b - max(c.r, c.g * 0.92)) * 2.6, 0.0, 1.0);
 // Detect warm fire/amber regions (fireplace flames, candles, oil lamp, warm timber)
 float warmDom = clamp((c.r - c.b) * 1.45 - abs(c.g - c.r * 0.62) * 0.5, 0.0, 1.0);
 // Detect pale skin / neutral midtones to protect natural porcelain facial readability
 float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
 float skinGuard = smoothstep(0.28, 0.62, luma) * (1.0 - smoothstep(0.20, 0.48, sat));
 // Shift blues softly toward vaporwave electric cyan-indigo (makes snowy window glow!)
 c += blueDom * cyanAmt * vec3(-0.06, 0.16, 0.16);
 // Shift warm embers softly toward rose-coral / sunset magenta-amber
 c += warmDom * coralAmt * (1.0 - skinGuard * 0.86) * vec3(0.08, -0.028, 0.085);
 // Infuse shadow/midtone twilight violet-plum sheen (strongest in dark wood/stone/hair, gentle on skin)
 float darkMask = pow(1.0 - clamp(luma, 0.0, 1.0), 1.65) * (1.0 - skinGuard * 0.78);
 c += darkMask * violetAmt * vec3(0.085, -0.020, 0.145);
 return max(vec3(0.0), c);
}

// Anti-aliased 480i CRT scanlines + Sony Trinitron Aperture Grille
vec3 applyTrinitronCRT(vec3 c, vec2 uv, float scanDepthDark, float scanDepthBright, float grilleStrength, float shimmerAmt) {
 float scanCount = min(228.0, outSize.y * 0.34);
 float scanWave = 0.5 + 0.5 * cos(uv.y * scanCount * 6.2831853);
 float luma = clamp(dot(c, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
 // Real CRT electron beams widen on bright phosphor, softening scanlines over highlights
 float scanDepth = mix(scanDepthDark, scanDepthBright, smoothstep(0.16, 0.86, luma));
 c *= 1.0 - scanDepth * (1.0 - scanWave);

 // Subtle Sony Trinitron Aperture Grille vertical RGB phosphor triad
 float sub = mod(floor(uv.x * min(outSize.x, 960.0)), 3.0);
 vec3 grille = sub < 0.5 ? vec3(1.034, 0.980, 0.986)
             : sub < 1.5 ? vec3(0.982, 1.034, 0.982)
             : vec3(0.986, 0.980, 1.034);
 c *= mix(vec3(1.0), grille, grilleStrength);

 // Optional ultra-calm VHS/CRT tracking luminance sheen (only when shimmerAmt > 0, livestream-safe)
 if (shimmerAmt > 0.001) {
  float barY = fract(uv.y - uTime * 0.09);
  float rollBand = exp(-pow((barY - 0.5) * 9.5, 2.0));
  c *= 1.0 + rollBand * shimmerAmt * 0.055;
  c += vec3(0.014, 0.004, 0.024) * rollBand * shimmerAmt;
 }
 return c;
}

void main() {
 vec4 a = texture2D(pic, coord);
 vec4 diffuse = vec4(0.0);
 float z = texture2D(zbuf, coord).x;
 vec4 nearpix = vec4(0.0);
 float occ = 0.0;
 bool isChar = z < 0.995;

 for (int i = 0; i < 8; i++) {
  float t = (float(i) + 0.5) * 0.7853982;
  vec2 v = vec2(sin(t), cos(t)) * stepPx;
  nearpix += texture2D(pic, coord + v * 1.28);
  diffuse += texture2D(pic, coord + v * 2.95);
  if (isChar) {
   for (int j = 0; j < 2; j++) {
    float rad = j == 0 ? 1.22 : 4.35;
    float dz = (z - texture2D(zbuf, coord + v * max(1.0, rad / unit)).x) * 1199.0;
    occ += smoothstep(rad * 0.27, rad * 1.75, dz) * (1.0 - smoothstep(17.0, 48.0, dz));
   }
  }
 }

 // --- Mode 0: Original V4.2 Baseline ---
 int mode = int(preset + 0.5);
 vec4 origA = mix(a, nearpix * 0.125, 0.22 + 0.13 * warmth);
 if (origA.a > 0.96) origA.rgb = mix(origA.rgb, diffuse.rgb / max(1.0, diffuse.a) * origA.a, 0.064 * warmth);

 vec3 origC = vec3(0.0);
 if (origA.a >= 0.01) {
  origC = origA.rgb / origA.a;
  if (isChar) {
   origC *= 1.0 - occ * 0.021;
   origC = mix(origC, vec3(dot(origC, vec3(0.27, 0.6, 0.13))), 0.085);
   vec3 lit = origC * vec3(0.98, 0.874, 0.77);
   lit = pow(max(vec3(0.001), lit), vec3(1.075, 1.135, 1.16));
   lit += vec3(0.028, 0.014, 0.012) + 0.052 * max(vec3(0.0), diffuse.rgb * 0.125 - 0.5);
   origC = mix(origC, lit, 0.84 * warmth);
   origC = floor(origC * 80.0 + hash(floor(coord / stepPx))) / 80.0;
   origC += vec3(0.012, 0.01, 0.016) + 0.009 * (hash(floor(coord / stepPx)) - 0.5);
  }
 }

 if (mode == 0) {
  if (origA.a < 0.01) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = vec4(origC * origA.a, origA.a);
  return;
 }

 // --- Unified PS2 Trinitron CRT x Vaporwave Pipeline ---
 vec4 bSample = texture2D(bloomTex, coord);
 vec3 bloom = bSample.rgb;

 float preSoft = (mode == 3) ? 0.28 : (mode == 2) ? 0.24 : 0.22;
 vec4 softA = mix(a, nearpix * 0.125, mix(0.16, preSoft, retro));
 float alpha = softA.a;

 if (alpha < 0.01) {
  gl_FragColor = vec4(0.0);
  return;
 }

 vec3 c = softA.rgb / alpha;

 // Character pixels receive depth SSAO & warmth alignment so character sits inside the cabin luminance
 if (isChar) {
  c *= 1.0 - occ * 0.023;
  vec3 warmLit = c * vec3(0.98, 0.885, 0.785);
  warmLit = pow(max(vec3(0.001), warmLit), vec3(1.06, 1.11, 1.14));
  c = mix(c, warmLit, 0.68 * warmth);
  // When composited inside the dimly lit cabin, ground character exposure slightly so it melds physically
  if (hasBg > 0.5) {
   c *= mix(1.0, 0.91, retro);
  }
 }

 vec2 rtPx = floor(coord / stepPx);
 vec3 styled = c;

 // ============================================================================
 // MODE 1: C0 · 经典特丽珑 480i (Pure PS2 Hardware -> Sony Trinitron CRT)
 // Authentic reference anchor: S-Video chroma bleed, 16-bit DIMX dither, clean CRT
 // ============================================================================
 if (mode == 1) {
  styled = crtConvergence(coord, styled, 1.05, 0.35);
  styled = chromaBleedYIQ(coord, styled, 2.75, 0.32);

  // Classic S-Video subtle horizontal edge ringing
  vec3 leftY = safeSample(coord - vec2(1.45 * stepPx.x, 0.0), styled);
  vec3 rightY = safeSample(coord + vec2(1.45 * stepPx.x, 0.0), styled);
  styled += (styled - 0.5 * (leftY + rightY)) * 0.12;

  // Clean CRT phosphor halation (lights up hearth fire, candles, oil lamp, speculars)
  styled += bloom * vec3(1.02, 0.96, 0.92) * (hasBg > 0.5 ? 0.34 : 0.28) * (1.0 - styled * 0.48);

  styled = pow(max(vec3(0.001), styled), vec3(1.09, 1.10, 1.06)) * 0.97;
  styled = splitTone(
   styled,
   vec3(0.92, 0.92, 1.05),
   vec3(1.01, 0.98, 0.96),
   vec3(1.04, 1.00, 0.95)
  );
  styled = softShoulder(styled, 0.22);
  styled = styled * 0.975 + vec3(0.015, 0.013, 0.022);

  styled = ps2Dither(styled, rtPx * 0.80, 28.0, 0.84);
  styled = applyTrinitronCRT(styled, coord, 0.145, 0.038, 0.76, 0.0);
 }

 // ============================================================================
 // MODE 2: C1 · 霓虹夜影 (特丽珑 480i × 克制蒸汽波 · 推荐主推)
 // Twilight violet CRT shadows, coral-rose hearth bloom, electric cyan snow glow
 // ============================================================================
 else if (mode == 2) {
  // 1) Expressive Trinitron RGB beam convergence (delicate magenta/cyan prism edges)
  styled = crtConvergence(coord, styled, 1.38, 0.55);
  styled = chromaBleedYIQ(coord, styled, 3.05, 0.34);

  // 2) Crisp-retro S-Video luma accent
  vec3 leftY = safeSample(coord - vec2(1.45 * stepPx.x, 0.0), styled);
  vec3 rightY = safeSample(coord + vec2(1.45 * stepPx.x, 0.0), styled);
  styled += (styled - 0.5 * (leftY + rightY)) * 0.11;

  // 3) Vaporwave dual-spectrum CRT phosphor halation
  // Warm lights bloom sunset coral-rose; cool highlights bloom dreamy lavender-cyan
  float bWarm = clamp((bloom.r - bloom.b) * 1.8, 0.0, 1.0);
  vec3 bloomTint = mix(vec3(0.84, 0.94, 1.24), vec3(1.18, 0.82, 0.94), bWarm);
  styled += bloom * bloomTint * (hasBg > 0.5 ? 0.44 : 0.34) * (1.0 - styled * 0.46);

  // 4) Vaporwave CRT color harmony (electric cyan snow window + coral fire + violet darks, clean skin!)
  styled = pow(max(vec3(0.001), styled), vec3(1.08, 1.10, 1.03)) * 0.96;
  styled = vaporwaveHarmonize(styled, 0.34, 0.56, 0.30);
  styled = splitTone(
   styled,
   vec3(0.95, 0.85, 1.16),  // twilight synth-violet CRT shadows
   vec3(1.00, 0.985, 1.005), // porcelain-clean balanced midtones
   vec3(1.05, 0.98, 1.00)   // soft rose-ivory phosphor highlights
  );
  styled = softShoulder(styled, 0.24);

  // 5) Lifted midnight-violet Trinitron phosphor black floor
  styled = styled * 0.955 + vec3(0.026, 0.014, 0.042);

  // 6) Authentic PS2 16-bit DIMX dither + Trinitron 480i scanlines + gentle CRT sheen
  styled = ps2Dither(styled, rtPx * 0.80, 28.0, 0.84);
  styled = applyTrinitronCRT(styled, coord, 0.155, 0.040, 0.82, 0.35);
 }

 // ============================================================================
 // MODE 3: C2 · 午夜幻梦 (浓郁蒸汽波 × VHS/CRT 梦核)
 // Lush synth-magenta / electric-cyan dreamcore, wider NTSC chroma smear & glow
 // ============================================================================
 else if (mode == 3) {
  // 1) Stronger VHS/CRT RGB convergence prism + wide Composite NTSC chroma bleed
  styled = crtConvergence(coord, styled, 1.85, 0.72);
  styled = chromaBleedYIQ(coord, styled, 3.65, 0.40);

  // 2) Subtle analog tape horizontal sharpening halo
  vec3 leftY = safeSample(coord - vec2(1.6 * stepPx.x, 0.0), styled);
  vec3 rightY = safeSample(coord + vec2(1.6 * stepPx.x, 0.0), styled);
  styled += (styled - 0.5 * (leftY + rightY)) * 0.10;

  // 3) Lush Vaporwave neon-rose & electric-cyan dreamy CRT bloom
  float bWarm = clamp((bloom.r - bloom.b) * 1.6, 0.0, 1.0);
  vec3 bloomTint = mix(vec3(0.72, 1.02, 1.32), vec3(1.26, 0.74, 1.08), bWarm);
  styled += bloom * bloomTint * (hasBg > 0.5 ? 0.54 : 0.42) * (1.0 - styled * 0.44);

  // 4) Expressive midnight dreamcore Vaporwave grade (Lain / Persona 3 / VHS vibe)
  styled = pow(max(vec3(0.001), styled), vec3(1.07, 1.13, 1.00)) * 0.95;
  styled = sCurve(styled, 0.22, 0.42);
  styled = vaporwaveHarmonize(styled, 0.56, 0.58, 0.52);
  styled = splitTone(
   styled,
   vec3(0.98, 0.78, 1.26),  // deep neon-violet / magenta-indigo shadows
   vec3(1.02, 0.94, 1.06),  // nostalgic lilac-tinted midtones
   vec3(1.08, 0.94, 1.08)   // rose-lavender phosphor highlights
  );
  styled = softShoulder(styled, 0.26);

  // 5) Velvet synth-purple CRT floor + faint VHS tape emulsion texture (10fps stream-safe)
  styled = styled * 0.94 + vec3(0.042, 0.016, 0.066);
  float tTick = floor(uTime * 10.0);
  float vhsGrain = vnoise(coord * outSize * vec2(0.28, 0.55) + vec2(fract(tTick * 0.41) * 83.0, fract(tTick * 0.67) * 97.0)) - 0.5;
  styled += vec3(vhsGrain * 0.026, vhsGrain * 0.018, vhsGrain * 0.032);

  // 6) Tactile 24-level PS2 DIMX dither + punchy 480i CRT scanlines + calm roll sheen
  styled = ps2Dither(styled, rtPx * 0.76, 24.0, 0.86);
  styled = applyTrinitronCRT(styled, coord, 0.175, 0.045, 0.88, 0.75);
 }

 // ============================================================================
 // MODE 4: C3 · 樱紫暖炉 (暖调特丽珑 × 轻熏衣草 Lo-Fi 蒸汽波)
 // Cozy golden hearth warmth + pastel lavender-pink & icy cyan window CRT shimmer
 // ============================================================================
 else if (mode == 4) {
  // 1) Clean Trinitron RGB micro-convergence + warm S-Video chroma bleed
  styled = crtConvergence(coord, styled, 1.15, 0.42);
  styled = chromaBleedYIQ(coord, styled, 2.75, 0.34);

  vec3 leftY = safeSample(coord - vec2(1.4 * stepPx.x, 0.0), styled);
  vec3 rightY = safeSample(coord + vec2(1.4 * stepPx.x, 0.0), styled);
  styled += (styled - 0.5 * (leftY + rightY)) * 0.11;

  // 2) Pastel peach-pink hearth & icy mint-cyan window phosphor bloom
  float bWarm = clamp((bloom.r - bloom.b) * 1.8, 0.0, 1.0);
  vec3 bloomTint = mix(vec3(0.84, 1.02, 1.18), vec3(1.18, 0.88, 0.82), bWarm);
  styled += bloom * bloomTint * (hasBg > 0.5 ? 0.42 : 0.32) * (1.0 - styled * 0.48);

  // 3) Cozy Lo-Fi pastel vaporwave warmth (long-stream eye-friendly!)
  styled = pow(max(vec3(0.001), styled), vec3(1.07, 1.10, 1.06)) * 0.96;
  styled = vaporwaveHarmonize(styled, 0.22, 0.28, 0.24);
  styled = splitTone(
   styled,
   vec3(0.98, 0.86, 1.10),  // soft pastel lavender-plum shadows
   vec3(1.02, 0.97, 0.96),  // warm nostalgic wood & skin midtones
   vec3(1.07, 0.97, 0.92)   // warm peach-cream highlights
  );
  styled = softShoulder(styled, 0.24);

  // 4) Soft sakura-plum CRT shadow floor
  styled = styled * 0.96 + vec3(0.026, 0.015, 0.034);

  // 5) 30-level PS2 DIMX dither + smooth Trinitron 480i scanlines
  styled = ps2Dither(styled, rtPx * 0.80, 30.0, 0.82);
  styled = applyTrinitronCRT(styled, coord, 0.130, 0.034, 0.72, 0.18);
 }

 // Subtle CRT glass tube edge vignette ONLY when rendering full cabin scene (NEVER on transparent /obs!)
 if (hasBg > 0.5) {
  vec2 d = (coord - 0.5) * vec2(1.08, 1.04);
  float vig = 1.0 - smoothstep(0.36, 0.82, dot(d, d)) * (mode == 3 ? 0.28 : 0.20);
  styled *= vig;
 }

 vec3 finalRgb = clamp(mix(origC, styled, retro), 0.0, 1.0);
 float finalAlpha = clamp(mix(origA.a, alpha, retro), 0.0, 1.0);
 gl_FragColor = vec4(finalRgb * finalAlpha, finalAlpha);
}
