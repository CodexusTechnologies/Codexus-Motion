// GPU effects pass: colour grading, blur, vignette and chroma key in one WebGL shader.
import type { Chroma, Filters } from '../core/types';
import { hexToRgb } from '../core/utils';

const VERT = `
attribute vec2 p;
varying vec2 v;
void main(){ v = p * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
varying vec2 v;
uniform sampler2D tex;
uniform vec2 texel;
uniform float bright, contrast, sat, hue, temp, blur, gray, sepia, vign;
uniform float keyOn, keySim, keySmooth;
uniform vec3 keyColor;

vec3 hueShift(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec2 uv(vec3 c){
  return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b);
}
void main(){
  vec4 c;
  if (blur > 0.0) {
    vec4 acc = vec4(0.0);
    for (int i = -3; i <= 3; i++) {
      for (int j = -3; j <= 3; j++) {
        acc += texture2D(tex, v + vec2(float(i), float(j)) * texel * blur);
      }
    }
    c = acc / 49.0;
  } else {
    c = texture2D(tex, v);
  }
  vec3 col = c.rgb;
  float a = c.a;
  if (keyOn > 0.5) {
    float d = distance(uv(col), uv(keyColor));
    a *= smoothstep(keySim, keySim + keySmooth, d);
    // spill suppression
    float spill = smoothstep(keySim, keySim + keySmooth * 4.0, d);
    float l0 = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l0), col, spill);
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
  float dd = distance(v, vec2(0.5));
  col *= 1.0 - vign * smoothstep(0.25, 0.8, dd);
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col * a, a);
}`;

export class GLFX {
  canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null;
  private prog: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  ok = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (this.gl) this.init(this.gl);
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
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const n of ['tex', 'texel', 'bright', 'contrast', 'sat', 'hue', 'temp', 'blur', 'gray', 'sepia', 'vign', 'keyOn', 'keySim', 'keySmooth', 'keyColor'])
      this.loc[n] = gl.getUniformLocation(prog, n);
    this.prog = prog;
    this.ok = true;
  }

  static neutral(f: Filters, chroma: Chroma) {
    return (
      !chroma.enabled &&
      f.brightness === 0 &&
      f.contrast === 1 &&
      f.saturation === 1 &&
      f.hue === 0 &&
      f.temperature === 0 &&
      f.blur === 0 &&
      f.grayscale === 0 &&
      f.sepia === 0 &&
      f.vignette === 0
    );
  }

  apply(src: TexImageSource, w: number, h: number, f: Filters, chroma: Chroma, extraBlur = 0): HTMLCanvasElement | null {
    const gl = this.gl;
    if (!gl || !this.ok) return null;
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    } catch {
      return null;
    }
    const L = this.loc;
    gl.uniform1i(L.tex, 0);
    gl.uniform2f(L.texel, 1 / w, 1 / h);
    gl.uniform1f(L.bright, f.brightness * 0.5);
    gl.uniform1f(L.contrast, f.contrast);
    gl.uniform1f(L.sat, f.saturation);
    gl.uniform1f(L.hue, (f.hue * Math.PI) / 180);
    gl.uniform1f(L.temp, f.temperature);
    gl.uniform1f(L.blur, f.blur + extraBlur);
    gl.uniform1f(L.gray, f.grayscale);
    gl.uniform1f(L.sepia, f.sepia);
    gl.uniform1f(L.vign, f.vignette);
    gl.uniform1f(L.keyOn, chroma.enabled ? 1 : 0);
    gl.uniform1f(L.keySim, chroma.similarity * 0.5);
    gl.uniform1f(L.keySmooth, Math.max(0.001, chroma.smoothness * 0.5));
    gl.uniform3fv(L.keyColor, hexToRgb(chroma.color));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }
}
