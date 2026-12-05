import { h } from './dom.js';

/** Heat a digit gets each time it changes; a digit changing every frame stays at full. */
const KINDLE = 0.6;
/** How fast heat fades, per second. */
const COOL = 1.4;
const COLD = 0.02;
/** Must match the array sizes in the shader. */
const MAX_DIGITS = 12;
/** Fire is soft, so it needs no more than this many pixels per CSS pixel. */
const MAX_DPR = 1.5;

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

// Each hot digit gets a flame: a tapered column whose edges and tip are torn by noise that scrolls upward.
const FRAGMENT = `
precision mediump float;
uniform vec2 u_res;
uniform float u_dpr;
uniform float u_time;
uniform vec4 u_rect[${MAX_DIGITS}];
uniform float u_heat[${MAX_DIGITS}];
uniform int u_n;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), s.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), s.x), s.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_dpr;
  float f = 0.0;
  for (int i = 0; i < ${MAX_DIGITS}; i++) {
    if (i >= u_n) { break; }
    vec4 r = u_rect[i];
    float heat = u_heat[i];
    float H = r.w;
    float u = (p.x - (r.x + r.z * 0.5)) / H;
    float v = (r.y + 0.2 * H - p.y) / H;
    if (abs(u) > 0.9 || v < -0.9 || v > 1.8) { continue; }
    float seed = float(i) * 7.31;
    float n = fbm(vec2(u * 2.6 + seed, v * 1.8 - u_time * 2.2));
    float n2 = fbm(vec2(u * 6.0 - seed, v * 4.0 - u_time * 3.8));
    float reach = (0.25 + 0.75 * heat) * (0.7 + 0.6 * noise(vec2(seed, u_time * 0.9)));
    float y = clamp((v + 0.6) / (reach + 0.6), 0.0, 1.0);
    float wu = u + (n - 0.5) * 0.9 * y + sin(u_time * 3.1 + seed) * 0.05 * y;
    float hw = (r.z / H * 0.75 + 0.08) * (1.0 - y * 0.8) * (0.75 + 0.6 * n);
    float body = 1.0 - smoothstep(hw * 0.2, hw, abs(wu));
    float g = body * (1.0 - y) * 1.6 - n2 * 0.9 * y;
    g *= smoothstep(-0.8, -0.5, v);
    f = max(f, clamp(g, 0.0, 1.0) * heat);
  }
  vec3 c = mix(vec3(0.55, 0.04, 0.0), vec3(1.0, 0.36, 0.04), smoothstep(0.08, 0.4, f));
  c = mix(c, vec3(1.0, 0.72, 0.25), smoothstep(0.4, 0.7, f));
  c = mix(c, vec3(1.0, 0.97, 0.85), smoothstep(0.75, 1.0, f));
  float a = smoothstep(0.02, 0.3, f);
  gl_FragColor = vec4(c * a, a);
}
`;

const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) ?? 'Shader did not compile');
  }
  return s;
}

function program(gl) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) ?? 'Shader did not link');
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const at = (name) => gl.getUniformLocation(prog, name);
  return { res: at('u_res'), dpr: at('u_dpr'), time: at('u_time'), rect: at('u_rect'), heat: at('u_heat'), n: at('u_n') };
}

/** Flames over the digits of `host` that changed lately. Call ignite(digit) on each change. */
export function burner(host) {
  const canvas = h('canvas', { class: 'fire', 'aria-hidden': 'true' });
  host.append(canvas);
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  let u = null;
  try {
    u = gl && program(gl);
  } catch (e) {
    console.warn(e);
  }

  const hot = new Map();
  const rects = new Float32Array(MAX_DIGITS * 4);
  const heats = new Float32Array(MAX_DIGITS);
  const start = performance.now();
  let running = false;
  let last = 0;

  function draw(now, box, dpr) {
    let n = 0;
    for (const [el, heat] of hot) {
      if (n === MAX_DIGITS) {
        break;
      }
      const r = el.getBoundingClientRect();
      rects.set([r.left - box.left, r.top - box.top, r.width, r.height], n * 4);
      heats[n] = heat;
      n += 1;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.dpr, dpr);
    gl.uniform1f(u.time, ((now - start) / 1000) % 1000);
    gl.uniform4fv(u.rect, rects);
    gl.uniform1fv(u.heat, heats);
    gl.uniform1i(u.n, n);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    if (!canvas.isConnected) {
      running = false;
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    for (const [el, heat] of hot) {
      const next = heat * Math.exp(-COOL * dt);
      if (!el.isConnected || next < COLD) {
        el.style.removeProperty('--heat');
        hot.delete(el);
        continue;
      }
      hot.set(el, next);
      el.style.setProperty('--heat', next.toFixed(3));
    }

    if (u) {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
      const w = Math.round(box.width * dpr);
      const hgt = Math.round(box.height * dpr);
      if (canvas.width !== w || canvas.height !== hgt) {
        canvas.width = w;
        canvas.height = hgt;
      }
      draw(now, box, dpr);
    }

    if (hot.size) {
      requestAnimationFrame(frame);
      return;
    }
    running = false;
  }

  return {
    ignite(el) {
      if (motionQuery.matches) {
        return;
      }
      hot.set(el, Math.min(1, (hot.get(el) ?? 0) + KINDLE));
      if (running) {
        return;
      }
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    },
  };
}
