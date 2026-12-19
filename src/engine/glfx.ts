// GPU effects pass: crop, colour grading, blur, video effects, AI background removal and chroma key in one WebGL shader.
import type { Chroma, Crop, Effects, Filters } from '../core/types';
import { hexToRgb } from '../core/utils';

const VERT = `
attribute vec2 p;
varying vec2 v;
void main(){ v = p * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
varying vec2 v;
uniform sampler2D tex;
uniform sampler2D maskTex;
uniform vec2 texel;
uniform vec4 crop;          // x0, y0, x1, y1 in source uv
uniform float bright, contrast, sat, hue, temp, blur, gray, sepia, vign;
uniform float keyOn, keySim, keySmooth;
uniform vec3 keyColor;
uniform float maskOn;
uniform float time, rgbSplit, glitch, grain, pixelate, invertAmt, sharpen;

vec3 hueShift(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec2 uv(vec3 c){
  return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b);
}
float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 src(vec2 q){ return mix(crop.xy, crop.zw, q); }

void main(){
  vec2 q = v;
  if (pixelate > 0.0) {
    float cells = mix(220.0, 18.0, pixelate);
    vec2 aspect = vec2(1.0, texel.x / texel.y);
    q = (floor(q * cells * aspect) + 0.5) / (cells * aspect);
  }
  if (glitch > 0.0) {
    float band = floor(q.y * 24.0);
    float t = floor(time * 12.0);
    float r = rand(vec2(band, t));
    if (r > 1.0 - glitch * 0.45) q.x += (rand(vec2(t, band)) - 0.5) * 0.18 * glitch;
  }
  vec4 c;
  if (blur > 0.0) {
    vec4 acc = vec4(0.0);
    for (int i = -3; i <= 3; i++) {
      for (int j = -3; j <= 3; j++) {
        acc += texture2D(tex, src(q + vec2(float(i), float(j)) * texel * blur));
      }
    }
    c = acc / 49.0;
  } else {
    c = texture2D(tex, src(q));
  }
  float split = rgbSplit * 0.012 + glitch * 0.006 * step(0.7, rand(vec2(floor(time * 10.0), 3.0)));
  if (split > 0.0) {
    c.r = texture2D(tex, src(q + vec2(split, 0.0))).r;
    c.b = texture2D(tex, src(q - vec2(split, 0.0))).b;
  }
  if (sharpen > 0.0) {
    vec4 n = texture2D(tex, src(q + vec2(texel.x, 0.0))) + texture2D(tex, src(q - vec2(texel.x, 0.0)))
           + texture2D(tex, src(q + vec2(0.0, texel.y))) + texture2D(tex, src(q - vec2(0.0, texel.y)));
    c.rgb = c.rgb + (c.rgb * 4.0 - n.rgb) * sharpen * 0.6;
  }
  vec3 col = c.rgb;
  float a = c.a;
  if (keyOn > 0.5) {
    float d = distance(uv(col), uv(keyColor));
    a *= smoothstep(keySim, keySim + keySmooth, d);
    float spill = smoothstep(keySim, keySim + keySmooth * 4.0, d);
    float l0 = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l0), col, spill);
  }
  if (maskOn > 0.5) {
    a *= smoothstep(0.35, 0.65, texture2D(maskTex, src(q)).a);
  }
  col += bright;
  col = (col - 0.5) * contrast + 0.5;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, sat);
  col = hueShift(col, hue);
  col.r += temp * 0.12;
  col.b -= temp * 0.12;
  vec3 sp = vec3(dot(col, vec3(.393, .769, .189)), dot(col, vec3(.349, .686, .168)), dot(col, vec3(.272, .534, .131)));
  col = mix(col, sp, sepia);
  float g = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(g), gray);
  col = mix(col, 1.0 - col, invertAmt);
  if (grain > 0.0) col += (rand(q * 512.0 + fract(time * 7.13)) - 0.5) * grain * 0.35;
  float dd = distance(v, vec2(0.5));
  col *= 1.0 - vign * smoothstep(0.25, 0.8, dd);
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col * a, a);
}`;

const NAMES = [
  'tex', 'maskTex', 'texel', 'crop', 'bright', 'contrast', 'sat', 'hue', 'temp', 'blur', 'gray', 'sepia', 'vign',
  'keyOn', 'keySim', 'keySmooth', 'keyColor', 'maskOn', 'time', 'rgbSplit', 'glitch', 'grain', 'pixelate', 'invertAmt', 'sharpen',
];

export interface FxParams {
  filters: Filters;
  chroma: Chroma;
  effects: Effects;
  crop: Crop;
  extraBlur: number;
  time: number;
  mask?: TexImageSource | null;
}

export class GLFX {
  canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null;
  private tex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  ok = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (this.gl) this.init(this.gl);
  }

  private makeTex(gl: WebGLRenderingContext) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  private init(gl: WebGLRenderingContext) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    this.tex = this.makeTex(gl);
    this.maskTex = this.makeTex(gl);
    for (const n of NAMES) this.loc[n] = gl.getUniformLocation(prog, n);
    this.ok = true;
  }

  static neutral(f: Filters, chroma: Chroma, e: Effects, crop: Crop, mask: boolean) {
    return (
      !chroma.enabled &&
      !mask &&
      f.brightness === 0 &&
      f.contrast === 1 &&
      f.saturation === 1 &&
      f.hue === 0 &&
      f.temperature === 0 &&
      f.blur === 0 &&
      f.grayscale === 0 &&
      f.sepia === 0 &&
      f.vignette === 0 &&
      !e.rgbSplit &&
      !e.glitch &&
      !e.grain &&
      !e.pixelate &&
      !e.invert &&
      !e.sharpen &&
      !crop.l &&
      !crop.t &&
      !crop.r &&
      !crop.b
    );
  }

  apply(src: TexImageSource, w: number, h: number, o: FxParams): HTMLCanvasElement | null {
    const gl = this.gl;
    if (!gl || !this.ok) return null;
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    if (o.mask) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.mask);
      } catch {
        o.mask = null;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    } catch {
      return null;
    }
    const L = this.loc;
    const f = o.filters;
    const e = o.effects;
    const k = o.crop;
    gl.uniform1i(L.tex, 0);
    gl.uniform1i(L.maskTex, 1);
    gl.uniform2f(L.texel, 1 / w, 1 / h);
    gl.uniform4f(L.crop, k.l, k.t, 1 - k.r, 1 - k.b);
    gl.uniform1f(L.bright, f.brightness * 0.5);
    gl.uniform1f(L.contrast, f.contrast);
    gl.uniform1f(L.sat, f.saturation);
    gl.uniform1f(L.hue, (f.hue * Math.PI) / 180);
    gl.uniform1f(L.temp, f.temperature);
    gl.uniform1f(L.blur, f.blur + o.extraBlur);
    gl.uniform1f(L.gray, f.grayscale);
    gl.uniform1f(L.sepia, f.sepia);
    gl.uniform1f(L.vign, f.vignette);
    gl.uniform1f(L.keyOn, o.chroma.enabled ? 1 : 0);
    gl.uniform1f(L.keySim, o.chroma.similarity * 0.5);
    gl.uniform1f(L.keySmooth, Math.max(0.001, o.chroma.smoothness * 0.5));
    gl.uniform3fv(L.keyColor, hexToRgb(o.chroma.color));
    gl.uniform1f(L.maskOn, o.mask ? 1 : 0);
    gl.uniform1f(L.time, o.time);
    gl.uniform1f(L.rgbSplit, e.rgbSplit);
    gl.uniform1f(L.glitch, e.glitch);
    gl.uniform1f(L.grain, e.grain);
    gl.uniform1f(L.pixelate, e.pixelate);
    gl.uniform1f(L.invertAmt, e.invert);
    gl.uniform1f(L.sharpen, e.sharpen);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }
}
