type GL = WebGLRenderingContext | WebGL2RenderingContext;

interface Target {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export interface PostProcess {
  begin(width: number, height: number): boolean;
  finish(width: number, height: number): void;
}

const quadVertex = `
  attribute vec2 pos;
  varying vec2 uv;
  void main() {
    uv = pos * .5 + .5;
    gl_Position = vec4(pos, 0., 1.);
  }
`;

const thresholdFragment = `
  precision mediump float;
  uniform sampler2D source;
  uniform vec2 texel;
  varying vec2 uv;

  void main() {
    vec3 sum = (
      texture2D(source, uv + texel * vec2(-1., -1.)).rgb +
      texture2D(source, uv + texel * vec2( 1., -1.)).rgb +
      texture2D(source, uv + texel * vec2(-1.,  1.)).rgb +
      texture2D(source, uv + texel * vec2( 1.,  1.)).rgb
    ) * .25;
    float luma = max(sum.r, max(sum.g, sum.b));
    float soft = max(0., luma - .32);
    float gain = (soft * soft) / (soft + .45) / max(luma, 1e-4);
    gl_FragColor = vec4(sum * gain, 1.);
  }
`;

const blurFragment = `
  precision mediump float;
  uniform sampler2D source;
  uniform vec2 stepDir;
  varying vec2 uv;

  void main() {
    vec3 color = texture2D(source, uv).rgb * .227027;
    color += texture2D(source, uv + stepDir * 1.384615).rgb * .316216;
    color += texture2D(source, uv - stepDir * 1.384615).rgb * .316216;
    color += texture2D(source, uv + stepDir * 3.230769).rgb * .070270;
    color += texture2D(source, uv - stepDir * 3.230769).rgb * .070270;
    gl_FragColor = vec4(color, 1.);
  }
`;

const compositeFragment = `
  precision mediump float;
  uniform sampler2D scene;
  uniform sampler2D bloom;
  varying vec2 uv;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
  }

  float dither(vec2 p) {
    vec3 m = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    m += dot(m, m.yzx + 33.33);
    float n = fract((m.x + m.y) * m.z);
    return (n - .5) / 255.;
  }

  void main() {
    vec3 hdr = (texture2D(scene, uv).rgb + texture2D(bloom, uv).rgb * .42) * 1.12;
    vec3 mapped = aces(hdr);
    float alpha = max(mapped.r, max(mapped.g, mapped.b));
    if (alpha > .0015) {
      mapped = clamp(mapped + dither(gl_FragCoord.xy), 0., 1.);
      alpha = max(mapped.r, max(mapped.g, mapped.b));
    }
    gl_FragColor = vec4(mapped, alpha);
  }
`;

function compileProgram(gl: GL, fragmentSource: string) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, quadVertex], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, 'pos');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function resolveHalfFloat(gl: GL): { internalFormat: number; type: number } | null {
  if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      return null;
    }
    return { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT };
  }
  const halfFloat = gl.getExtension('OES_texture_half_float');
  const linear = gl.getExtension('OES_texture_half_float_linear');
  if (!halfFloat || !linear) return null;
  gl.getExtension('EXT_color_buffer_half_float');
  return { internalFormat: gl.RGBA, type: halfFloat.HALF_FLOAT_OES };
}

export function createPostProcess(gl: GL): PostProcess | null {
  const format = resolveHalfFloat(gl);
  if (!format) return null;

  const threshold = compileProgram(gl, thresholdFragment);
  const blur = compileProgram(gl, blurFragment);
  const composite = compileProgram(gl, compositeFragment);
  const quad = gl.createBuffer();
  if (!threshold || !blur || !composite || !quad) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const thresholdSource = gl.getUniformLocation(threshold, 'source');
  const thresholdTexel = gl.getUniformLocation(threshold, 'texel');
  const blurSource = gl.getUniformLocation(blur, 'source');
  const blurStep = gl.getUniformLocation(blur, 'stepDir');
  const compositeScene = gl.getUniformLocation(composite, 'scene');
  const compositeBloom = gl.getUniformLocation(composite, 'bloom');

  let sceneTarget: Target | null = null;
  let bloomA: Target | null = null;
  let bloomB: Target | null = null;
  let broken = false;

  function allocate(existing: Target | null, width: number, height: number): Target | null {
    if (existing && existing.width === width && existing.height === height) return existing;
    if (existing) {
      gl.deleteTexture(existing.texture);
      gl.deleteFramebuffer(existing.framebuffer);
    }
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format!.internalFormat, width, height, 0, gl.RGBA, format!.type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      return null;
    }
    return { framebuffer, texture, width, height };
  }

  function ensureTargets(width: number, height: number) {
    if (broken || width <= 0 || height <= 0) return false;
    const bloomWidth = Math.max(1, Math.round(width / 4));
    const bloomHeight = Math.max(1, Math.round(height / 4));
    sceneTarget = allocate(sceneTarget, width, height);
    bloomA = allocate(bloomA, bloomWidth, bloomHeight);
    bloomB = allocate(bloomB, bloomWidth, bloomHeight);
    if (!sceneTarget || !bloomA || !bloomB) {
      broken = true;
      return false;
    }
    return true;
  }

  function drawQuad() {
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function begin(width: number, height: number) {
    if (!ensureTargets(width, height)) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget!.framebuffer);
    return true;
  }

  function finish(width: number, height: number) {
    if (!sceneTarget || !bloomA || !bloomB) return;
    gl.disable(gl.BLEND);

    // Downsample and extract bright highlights into bloomA.
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.framebuffer);
    gl.viewport(0, 0, bloomA.width, bloomA.height);
    gl.useProgram(threshold);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTarget.texture);
    gl.uniform1i(thresholdSource, 0);
    gl.uniform2f(thresholdTexel, 1 / sceneTarget.width, 1 / sceneTarget.height);
    drawQuad();

    // Separable Gaussian blur: horizontal then vertical.
    gl.useProgram(blur);
    gl.uniform1i(blurSource, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.framebuffer);
    gl.bindTexture(gl.TEXTURE_2D, bloomA.texture);
    gl.uniform2f(blurStep, 1.35 / bloomA.width, 0);
    drawQuad();

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.framebuffer);
    gl.bindTexture(gl.TEXTURE_2D, bloomB.texture);
    gl.uniform2f(blurStep, 0, 1.35 / bloomA.height);
    drawQuad();

    // Tone-map, dither, and composite to the display buffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(composite);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTarget.texture);
    gl.uniform1i(compositeScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomA.texture);
    gl.uniform1i(compositeBloom, 1);
    drawQuad();
  }

  return { begin, finish };
}
