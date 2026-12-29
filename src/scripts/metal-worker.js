// Paints the liquid metal off the main thread. One WebGL context draws every
// button in turn on one offscreen canvas and hands each frame back as a bitmap.

// Without a graphics chip the browser draws WebGL on the processor, which is far
// too slow to animate. Those devices keep the still CSS chrome instead.
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
// All wave speeds are tenths, so the pattern repeats exactly after 20 pi seconds.
// Wrapping keeps the value precise on phones with 16 bit shader floats.
const LOOP_SECONDS = 20 * Math.PI;

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAGMENT = `
precision mediump float;
uniform vec2 size;
uniform float time;
uniform float rim;
uniform float radius;
uniform float face;
uniform vec3 deep;
uniform vec3 bright;

void main() {
  vec2 half_size = size * .5;
  vec2 p = gl_FragCoord.xy - half_size;
  float r = min(radius, half_size.y);
  // Signed distance to the rounded outline, negative inside.
  vec2 q = abs(p) - half_size + r;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
  float inside = smoothstep(0., 1.2, -d);
  float inner = smoothstep(rim, rim + 1.2, -d);
  // With face = 0 only the rim is painted and the middle stays clear.
  float alpha = inside * (1. - inner * (1. - face));
  if (alpha <= 0.) discard;

  vec2 uv = p / size.y;
  float warp = sin(uv.x * 1.7 + time * .9) + sin(uv.y * 4.1 - time * 1.3) * .6;
  float flow = sin(uv.x * 3.2 + warp * 2.2 - time * 1.6) * .5 + .5;
  float tone = mix(.14, .9, smoothstep(.18, .82, flow));
  tone += pow(max(0., sin(uv.x * 7. - warp * 3. + time * 2.1)), 12.) * .5;
  // Darker lip on the inner edge gives the metal some depth.
  tone *= mix(1., .55, smoothstep(rim * .45, rim, -d));
  // A dark hairline keeps the bright parts visible on white pages.
  tone = mix(tone, .1, 1. - smoothstep(rim * .18, rim * .34, -d));

  // The face: slow chrome bands, kept light so a black label stays easy to read.
  float band = sin(uv.x * 2.3 + uv.y * 3.1 + warp * .9 - time * .7) * .5 + .5;
  float sheen = pow(max(0., sin(uv.x * 5. + uv.y * 2. - warp * 1.5 + time * 1.1)), 10.);
  float plate = clamp(mix(.72, .95, smoothstep(.1, .9, band)) + sheen * .1 + uv.y * .08, .7, .98);

  tone = mix(clamp(tone, 0., 1.), plate, inner);
  vec3 metal = mix(deep, bright, tone);
  gl_FragColor = vec4(metal * alpha, alpha);
}`;

let canvas;
let gl;
let uniforms;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function createProgram() {
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Makes the one context. False when WebGL is missing or would run on the processor. */
function setup(force) {
  canvas = new OffscreenCanvas(2, 2);
  gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const chip = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (!force && SOFTWARE.test(chip)) return false;
  const program = createProgram();
  if (!program) return false;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attribute = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(program, name);
  uniforms = { size: uniform("size"), time: uniform("time"), rim: uniform("rim"), radius: uniform("radius"), face: uniform("face"), deep: uniform("deep"), bright: uniform("bright") };
  canvas.addEventListener("webglcontextlost", () => postMessage({ lost: true }), { once: true });
  return true;
}

function paint(job) {
  if (canvas.width !== job.width || canvas.height !== job.height) {
    canvas.width = job.width;
    canvas.height = job.height;
  }
  gl.viewport(0, 0, job.width, job.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uniforms.size, job.width, job.height);
  gl.uniform1f(uniforms.time, job.time % LOOP_SECONDS);
  gl.uniform1f(uniforms.rim, job.rim);
  gl.uniform1f(uniforms.radius, job.radius);
  gl.uniform1f(uniforms.face, job.face);
  // Cast in the colour of the section, from a deep shade of it to nearly white, unless the button names its own metal.
  gl.uniform3fv(uniforms.deep, job.metal?.deep ?? job.tint.map((part) => part * 0.16));
  gl.uniform3fv(uniforms.bright, job.metal?.bright ?? job.tint.map((part) => part * 0.4 + 0.6));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return { id: job.id, bitmap: canvas.transferToImageBitmap() };
}

onmessage = ({ data }) => {
  if (data.setup) return postMessage({ ready: setup(data.force) });
  if (gl.isContextLost()) return postMessage({ frames: [] });
  const frames = data.jobs.map(paint);
  postMessage({ frames }, frames.map((frame) => frame.bitmap));
};
