// A small WebGL shader that paints flowing chrome around the rim of the phone
// dock. The middle stays clear so the glass behind it shows through.

const RIM_CSS_PX = 3.5;
const FRAME_MS = 1000 / 30;
// All wave speeds are tenths, so the pattern repeats exactly after 20 pi seconds.
// Wrapping keeps the value precise on phones with 16 bit shader floats.
const LOOP_SECONDS = 20 * Math.PI;

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAGMENT = `
precision mediump float;
uniform vec2 size;
uniform float time;
uniform float rim;

void main() {
  vec2 half_size = size * .5;
  vec2 p = gl_FragCoord.xy - half_size;
  float radius = half_size.y;
  // Signed distance to the pill outline, negative inside.
  vec2 q = abs(p) - half_size + radius;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
  float alpha = smoothstep(0., 1.2, -d) * (1. - smoothstep(rim, rim + 1.2, -d));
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
  gl_FragColor = vec4(vec3(clamp(tone, 0., 1.)) * alpha, alpha);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function createProgram(gl) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export function initMetal(canvas) {
  const gl = canvas?.getContext("webgl", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  const program = gl && createProgram(gl);
  if (!program) return; // the CSS chrome rim stays in place

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attribute = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const uniforms = { size: uniform("size"), time: uniform("time"), rim: uniform("rim") };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let last = 0;
  let handle = 0;

  const draw = (now) => {
    gl.uniform1f(uniforms.time, (now / 1000) % LOOP_SECONDS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.size, canvas.width, canvas.height);
    gl.uniform1f(uniforms.rim, RIM_CSS_PX * ratio);
    draw(last);
  };
  const loop = (now) => {
    handle = requestAnimationFrame(loop);
    if (now - last < FRAME_MS) return;
    last = now;
    draw(now);
  };

  new ResizeObserver(resize).observe(canvas);
  resize();
  canvas.parentElement.classList.add("has-metal");
  canvas.addEventListener("webglcontextlost", () => {
    cancelAnimationFrame(handle);
    canvas.parentElement.classList.remove("has-metal");
    canvas.hidden = true;
  });
  if (!still) handle = requestAnimationFrame(loop);
}
