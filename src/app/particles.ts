import { createPostProcess } from './postprocess';

const vertex = `
  attribute vec4 star;
  attribute vec4 color;
  uniform vec4 view;
  uniform vec4 rotation;
  uniform vec2 scales;
  uniform float camera;
  uniform float time;
  varying vec3 light;
  varying float kind;

  void main() {
    vec2 p = mat2(rotation.x, rotation.y, -rotation.y, rotation.x) * star.xy;
    vec2 yz = mat2(rotation.z, rotation.w, -rotation.w, rotation.z) * vec2(p.y, star.z);
    float depth = max(.35, camera - yz.y);
    float perspective = camera / depth;
    float near = smoothstep(.35, .62, depth);
    vec2 screen = mat2(.882, -.471, .471, .882) * vec2(p.x, yz.x);
    gl_Position = vec4(view.xy + screen * view.zw * perspective, 0., 1.);

    bool nebula = color.a < 0.;
    float pointScale = nebula ? scales.y : scales.x;
    float rawSize = star.w * pointScale * perspective;
    gl_PointSize = clamp(rawSize, 1., nebula ? 128. : 42.);

    float twinkle = 1.;
    if (!nebula) {
      float phase = fract(color.a) * 6.2831853;
      float rate = 1.1 + fract(color.a * 17.3) * 1.9;
      twinkle = .88 + .12 * sin(time * rate + phase);
    }

    // Preserve perceived brightness for sub-pixel stars when clamped to 1px.
    float coverage = nebula ? 1. : min(1., rawSize);
    light = color.rgb * perspective * 1.05 * near * twinkle * coverage;
    kind = nebula ? -1. : (color.a >= 1. ? 1. : 0.);
  }
`;

const fragment = `
  precision mediump float;
  varying vec3 light;
  varying float kind;

  void main() {
    vec2 offset = gl_PointCoord * 2. - 1.;
    float r2 = dot(offset, offset);
    if (r2 > 1.) discard;

    if (kind < 0.) {
      float cloud = pow(1. - r2, 2.6);
      vec3 rgb = light * cloud;
      gl_FragColor = vec4(rgb, max(max(rgb.r, rgb.g), rgb.b));
      return;
    }

    float edge = smoothstep(1., .28, r2);
    float core = exp(-r2 * 16.);
    float halo = .28 * exp(-r2 * 3.8) * edge;
    float spikes = 0.;
    if (kind > .5) {
      float h = exp(-abs(offset.y) * 14.) * exp(-abs(offset.x) * 3.2);
      float v = exp(-abs(offset.x) * 14.) * exp(-abs(offset.y) * 3.2);
      spikes = .14 * (h + v) * edge;
    }

    float peak = max(max(light.r, light.g), light.b);
    vec3 coreTint = mix(light, vec3(peak * 1.15 + .08), .52);
    vec3 rgb = coreTint * core + light * (halo + spikes);
    gl_FragColor = vec4(rgb, max(max(rgb.r, rgb.g), rgb.b));
  }
`;

type Renderer = (
  angle: number, tilt: number, x: number, y: number,
  radius: number, camera: number, ratio: number, time: number,
) => void;

export function createRenderer(canvas: HTMLCanvasElement, stars: Float32Array, primaryCount: number): Renderer {
  const options: WebGLContextAttributes = { antialias: false, depth: false };
  const gl: WebGL2RenderingContext | WebGLRenderingContext | null =
    canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options);
  if (!gl) return softwareRenderer(canvas, stars, primaryCount);

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Unable to create galaxy shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, 'star');
  gl.bindAttribLocation(program, 1, 'color');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Shader link failed');

  const starBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);

  const post = createPostProcess(gl);
  const view = gl.getUniformLocation(program, 'view');
  const rotation = gl.getUniformLocation(program, 'rotation');
  const scales = gl.getUniformLocation(program, 'scales');
  const cameraLocation = gl.getUniformLocation(program, 'camera');
  const timeLocation = gl.getUniformLocation(program, 'time');
  const count = stars.length / 8;

  return (angle, tilt, x, y, radius, camera, ratio, time) => {
    const { width, height } = canvas;
    const hdr = post ? post.begin(width, height) : false;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.uniform4f(view, 2 * x / width - 1, 1 - 2 * y / height, 2 * radius / width, -2 * radius / height);
    gl.uniform4f(rotation, Math.cos(angle), Math.sin(angle), Math.cos(tilt), Math.sin(tilt));
    const nebulaScale = radius / 580;
    const starScale = ratio * (.42 + .58 * Math.min(1.6, nebulaScale / Math.max(1, ratio)));
    gl.uniform2f(scales, starScale, nebulaScale);
    gl.uniform1f(cameraLocation, camera);
    gl.uniform1f(timeLocation, time);
    gl.drawArrays(gl.POINTS, 0, count);
    if (hdr && post) post.finish(width, height);
  };
}

// Keep perspective and orbit interaction when hardware acceleration is unavailable.
function softwareRenderer(canvas: HTMLCanvasElement, stars: Float32Array, primaryCount: number): Renderer {
  const ctx = canvas.getContext('2d')!;
  const limit = primaryCount * 8;
  return (angle, tilt, x, y, radius, camera) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.49);
    ctx.globalCompositeOperation = 'lighter';
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    for (let i = 0; i < limit; i += 16) {
      const u = stars[i] * c - stars[i + 1] * s;
      const v = stars[i] * s + stars[i + 1] * c;
      const z = stars[i + 2];
      const depth = Math.max(.35, camera - v * st - z * ct);
      const perspective = camera / depth;
      const t = Math.min(1, Math.max(0, (depth - .35) / .27));
      const near = t * t * (3 - 2 * t);
      const factor = radius * perspective;
      const size = Math.min(5, stars[i + 3]) * factor / 780;
      ctx.fillStyle = stars[i + 4] > stars[i + 6] ? '#ff8963' : '#baaeff';
      ctx.globalAlpha = Math.min(1, stars[i + 5] * perspective * 1.05 * near);
      ctx.fillRect(u * factor, (v * ct - z * st) * factor, size, size);
    }
    ctx.restore();
  };
}
