const vertex = `
  attribute vec4 star;
  attribute vec3 color;
  uniform vec4 view;
  uniform vec4 rotation;
  uniform float scale;
  uniform float camera;
  varying vec3 light;

  void main() {
    vec2 p = mat2(rotation.x, rotation.y, -rotation.y, rotation.x) * star.xy;
    vec2 yz = mat2(rotation.z, rotation.w, -rotation.w, rotation.z) * vec2(p.y, star.z);
    float depth = max(.35, camera - yz.y);
    float perspective = camera / depth;
    float near = smoothstep(.35, .62, depth);
    vec2 screen = mat2(.882, -.471, .471, .882) * vec2(p.x, yz.x);
    gl_Position = vec4(view.xy + screen * view.zw * perspective, 0., 1.);
    gl_PointSize = max(1., star.w * scale * perspective);
    light = color * perspective * 1.03 * near;
  }
`;

const fragment = `
  precision mediump float;
  varying vec3 light;
  void main() {
    vec2 offset = gl_PointCoord * 2. - 1.;
    float intensity = max(0., 1. - dot(offset, offset));
    gl_FragColor = vec4(light * intensity * intensity, max(max(light.r, light.g), light.b) * intensity * intensity);
  }
`;

type Renderer = (angle: number, tilt: number, x: number, y: number, radius: number, camera: number) => void;

export function createRenderer(canvas: HTMLCanvasElement, stars: Float32Array): Renderer {
  const gl = canvas.getContext('webgl', { antialias: false, depth: false });
  if (!gl) return softwareRenderer(canvas, stars);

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
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Shader link failed');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
  for (const [name, count, offset] of [['star', 4, 0], ['color', 3, 16]] as const) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, count, gl.FLOAT, false, 28, offset);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  const view = gl.getUniformLocation(program, 'view');
  const rotation = gl.getUniformLocation(program, 'rotation');
  const scale = gl.getUniformLocation(program, 'scale');
  const cameraLocation = gl.getUniformLocation(program, 'camera');
  return (angle, tilt, x, y, radius, camera) => {
    const { width, height } = canvas;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(view, 2 * x / width - 1, 1 - 2 * y / height, 2 * radius / width, -2 * radius / height);
    gl.uniform4f(rotation, Math.cos(angle), Math.sin(angle), Math.cos(tilt), Math.sin(tilt));
    gl.uniform1f(scale, radius / 580);
    gl.uniform1f(cameraLocation, camera);
    gl.drawArrays(gl.POINTS, 0, stars.length / 7);
  };
}

// Keep perspective and orbit interaction when hardware acceleration is unavailable.
function softwareRenderer(canvas: HTMLCanvasElement, stars: Float32Array): Renderer {
  const ctx = canvas.getContext('2d')!;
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
    for (let i = 0; i < stars.length; i += 14) {
      const u = stars[i] * c - stars[i + 1] * s;
      const v = stars[i] * s + stars[i + 1] * c;
      const z = stars[i + 2];
      const depth = Math.max(.35, camera - v * st - z * ct);
      const perspective = camera / depth;
      const t = Math.min(1, Math.max(0, (depth - .35) / .27));
      const near = t * t * (3 - 2 * t);
      const factor = radius * perspective;
      const size = Math.min(6, stars[i + 3]) * factor / 740;
      ctx.fillStyle = stars[i + 4] > stars[i + 6] ? '#ff8963' : '#baaeff';
      ctx.globalAlpha = Math.min(1, stars[i + 5] * perspective * 1.03 * near);
      ctx.fillRect(u * factor, (v * ct - z * st) * factor, size, size);
    }
    ctx.restore();
  };
}
