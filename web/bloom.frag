precision highp float;
varying vec2 coord;
uniform sampler2D src;
uniform vec2 dir;
uniform float extract, thresh, knee;

vec4 readTap(vec2 uv) {
 vec4 s = texture2D(src, clamp(uv, vec2(0.001), vec2(0.999)));
 if (extract < 0.5) return s;
 if (s.a < 0.004) return vec4(0.0);
 vec3 rgb = s.rgb / s.a;
 float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
 // Also catch saturated emissive highlights (warm hearth fire / neon cyan snow glow)
 float maxC = max(rgb.r, max(rgb.g, rgb.b));
 float energy = mix(lum, maxC, 0.38);
 float soft = smoothstep(thresh, thresh + max(0.06, knee), energy);
 float weight = soft * (0.42 + 0.58 * soft);
 return vec4(rgb * weight * s.a, weight * s.a);
}

void main() {
 vec4 acc = readTap(coord) * 0.1633;
 acc += (readTap(coord + dir * 1.0) + readTap(coord - dir * 1.0)) * 0.1531;
 acc += (readTap(coord + dir * 2.0) + readTap(coord - dir * 2.0)) * 0.12245;
 acc += (readTap(coord + dir * 3.0) + readTap(coord - dir * 3.0)) * 0.0918;
 acc += (readTap(coord + dir * 4.0) + readTap(coord - dir * 4.0)) * 0.051;
 gl_FragColor = acc;
}
