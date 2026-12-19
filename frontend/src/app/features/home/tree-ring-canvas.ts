import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';

const VERTEX_SHADER = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    vUv.y = 1.0 - vUv.y;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  uniform sampler2D uTex;
  uniform float uScroll;
  uniform float uTime;
  varying vec2 vUv;

  vec2 polarToUv(vec2 center, float r, float angle) {
    return center + vec2(cos(angle), sin(angle)) * r;
  }

  // Fine static lithograph paper-tooth hash so rings feel fuzzy and touchable
  float paperGrain(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  // Soft 9-tap tactile fuzz sampling kernel mimicking handmade rubbing / pressed ink
  vec4 sampleFuzzy(vec2 uv, float radius) {
    vec4 acc = texture2D(uTex, uv) * 0.24;
    vec2 o1 = vec2(radius, 0.0);
    vec2 o2 = vec2(0.0, radius);
    vec2 o3 = vec2(radius * 0.72, radius * 0.72);
    vec2 o4 = vec2(radius * 0.72, -radius * 0.72);
    acc += texture2D(uTex, uv + o1) * 0.11;
    acc += texture2D(uTex, uv - o1) * 0.11;
    acc += texture2D(uTex, uv + o2) * 0.11;
    acc += texture2D(uTex, uv - o2) * 0.11;
    acc += texture2D(uTex, uv + o3) * 0.08;
    acc += texture2D(uTex, uv - o3) * 0.08;
    acc += texture2D(uTex, uv + o4) * 0.08;
    acc += texture2D(uTex, uv - o4) * 0.08;
    return acc;
  }

  void main() {
    vec2 center = vec2(0.5, 0.5);
    vec2 rel = vUv - center;
    float r = length(rel);
    float angle = atan(rel.y, rel.x);

    // Subtle organic asymmetry matching the real spruce cross-section
    float wobble = 0.004 * sin(angle * 3.0 + 0.6) + 0.003 * cos(angle * 5.0 - 1.1);
    float rw = r + wobble;

    // Bounded sinusoidal breathing of the bark rim so infinite scroll never balloons off-screen
    float barkBreath = 1.0 + 0.028 * sin(uScroll * 0.85);
    float rBark = r / barkBreath;
    vec2 barkUv = polarToUv(center, rBark, angle);

    // Bark keeps crisper contour with gentle fiber bleed
    vec4 base = sampleFuzzy(barkUv, 0.00075);

    // Envelope strictly inside the wood disk (inside outer bark rim)
    float woodInner = smoothstep(0.022, 0.068, rw);
    float woodOuter = 1.0 - smoothstep(0.355, 0.415, rw / barkBreath);
    float woodEnv = woodInner * woodOuter;

    // Unbounded continuous ring-march wave (forward = outward one-by-one, backward = inward)
    float scrollActive = smoothstep(0.0, 0.08, abs(uScroll));
    float ringPhase = (rw / barkBreath) * 112.0 - uScroll * 10.5;
    float ringWave = sin(ringPhase);
    float radialShift = 0.0074 * ringWave * woodEnv * (0.2 + 0.8 * scrollActive);

    // Seamless infinite two-phase radial flow with raised-cosine crossfade
    float flow = uScroll * 0.34;
    float t0 = fract(flow);
    float t1 = fract(flow + 0.5);
    float w0 = 1.0 - abs(t0 * 2.0 - 1.0);
    float w1 = 1.0 - w0;

    float minR = 0.055;
    float maxR = 0.398;
    float normR = clamp((rBark - minR) / (maxR - minR), 0.0, 1.0);
    float rFlow0 = mix(minR, maxR, clamp(normR - (t0 - 0.5) * 0.22, 0.0, 1.0)) - radialShift;
    float rFlow1 = mix(minR, maxR, clamp(normR - (t1 - 0.5) * 0.22, 0.0, 1.0)) - radialShift;

    // Very subtle living rotational sway
    float twist = sin(uScroll * 0.65) * 0.026 * woodEnv;
    vec2 uvWave = polarToUv(center, max(0.0, rBark - radialShift), angle + twist * 0.32);
    vec2 uvF0 = polarToUv(center, rFlow0, angle + twist * (0.5 - t0));
    vec2 uvF1 = polarToUv(center, rFlow1, angle - twist * (0.5 - t1));

    // Slightly fuzzier wood blur (~0.00175 UV radius) for soft touchable paper-rubbing warmth
    float woodFuzz = 0.00175;
    vec4 waveCol = sampleFuzzy(uvWave, woodFuzz);
    vec4 flowCol = sampleFuzzy(uvF0, woodFuzz) * w0 + sampleFuzzy(uvF1, woodFuzz) * w1;

    float flowMix = woodEnv * scrollActive * 0.48;
    vec3 color = mix(waveCol.rgb, flowCol.rgb, flowMix);
    color = mix(base.rgb, color, woodEnv);

    // Soft sequential ring pulse highlight as rings expand outward/inward
    float lumPulse = max(0.0, ringWave) * woodEnv * scrollActive;
    color *= (1.0 - lumPulse * 0.075);

    // Subtle dark cyan-green archival tint in shadow & bark tones
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 cyanShadow = vec3(0.03, 0.145, 0.13);
    float shadowMask = (1.0 - smoothstep(0.08, 0.78, lum)) * 0.26;
    color = mix(color, cyanShadow, shadowMask);

    // Slightly soften wood ring contrast so it whispers gently like soft charcoal/graphite rubbing
    vec3 softWood = clamp((color - 0.5) * 0.88 + 0.555, 0.0, 1.0);
    vec3 crispBark = clamp((color - 0.5) * 1.04 + 0.52, 0.0, 1.0);
    color = mix(crispBark, softWood, woodEnv);

    // Tactile cotton-fiber micro-stipple over the rings
    float g = paperGrain(vUv * 520.0) - 0.5;
    float gSoft = paperGrain(vUv * 240.0 + 13.7) - 0.5;
    color += (g * 0.042 + gSoft * 0.025) * woodEnv;

    float inBounds = step(0.0, barkUv.x) * step(barkUv.x, 1.0) * step(0.0, barkUv.y) * step(barkUv.y, 1.0);
    float alpha = base.a * inBounds;
    float breath = 1.0 + 0.006 * sin(uTime * 0.85) * woodEnv;
    gl_FragColor = vec4(clamp(color * breath, 0.0, 1.0), alpha);
  }
`;

@Component({
  selector: 'app-tree-ring-canvas',
  standalone: true,
  template: `
    @if (useFallback) {
      <img
        class="ring-fallback"
        src="/assets/tree-ring.webp"
        alt=""
        aria-hidden="true"
        width="1200"
        height="1200"
        [style.transform]="'scale(' + fallbackScale + ')'"
      />
    }
    <canvas
      #glCanvas
      class="ring-canvas"
      [class.is-hidden]="useFallback"
      aria-hidden="true"
    ></canvas>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }

      .ring-canvas,
      .ring-fallback {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
        pointer-events: none;
        mix-blend-mode: multiply;
      }

      .ring-fallback {
        filter: blur(0.65px) brightness(1.09) contrast(0.92) saturate(0.86) hue-rotate(8deg);
        transition: transform 90ms linear;
      }

      .is-hidden {
        display: none;
      }
    `,
  ],
})
export class TreeRingCanvas implements AfterViewInit, OnChanges, OnDestroy {
  @Input() scrollProgress = 0;
  @ViewChild('glCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  useFallback = false;

  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uScrollLoc: WebGLUniformLocation | null = null;
  private uTimeLoc: WebGLUniformLocation | null = null;
  private textureReady = false;
  private destroyed = false;
  private rafId = 0;
  private smoothScroll = 0;
  private startTime = performance.now();

  get fallbackScale(): number {
    return 1 + 0.04 * Math.sin(this.scrollProgress * 0.85);
  }

  ngAfterViewInit(): void {
    this.initWebGL();
  }

  ngOnChanges(): void {
    if (!this.rafId && this.textureReady && !this.destroyed) {
      this.startLoop();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
    }
  }

  private initWebGL(): void {
    const canvas = this.canvasRef.nativeElement;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      this.useFallback = true;
      return;
    }

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      this.useFallback = true;
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      this.useFallback = true;
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      this.useFallback = true;
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);
    this.gl = gl;
    this.program = program;
    this.uScrollLoc = gl.getUniformLocation(program, 'uScroll');
    this.uTimeLoc = gl.getUniformLocation(program, 'uTime');

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (this.destroyed || !this.gl || !this.program) return;
      const tex = this.gl.createTexture();
      if (!tex) {
        this.useFallback = true;
        return;
      }
      this.gl.bindTexture(this.gl.TEXTURE_2D, tex);
      this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_WRAP_S, this.gl.CLAMP_TO_EDGE);
      this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_WRAP_T, this.gl.CLAMP_TO_EDGE);
      this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_MIN_FILTER, this.gl.LINEAR);
      this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_MAG_FILTER, this.gl.LINEAR);
      this.gl.texImage2D(
        this.gl.TEXTURE_2D,
        0,
        this.gl.RGBA,
        this.gl.RGBA,
        this.gl.UNSIGNED_BYTE,
        img,
      );
      this.texture = tex;
      this.textureReady = true;
      this.resizeCanvas();
      this.renderFrame();
      this.startLoop();
    };
    img.onerror = () => {
      this.useFallback = true;
    };
    img.src = '/assets/tree-ring.webp';
  }

  private compileShader(
    gl: WebGLRenderingContext,
    type: number,
    src: string,
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private resizeCanvas(): void {
    const canvas = this.canvasRef.nativeElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(256, Math.round((rect.width || 600) * dpr));
    const targetH = Math.max(256, Math.round((rect.height || 600) * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      this.gl?.viewport(0, 0, targetW, targetH);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.destroyed || !this.gl || !this.textureReady) {
        this.rafId = 0;
        return;
      }
      this.resizeCanvas();
      this.smoothScroll += (this.scrollProgress - this.smoothScroll) * 0.12;
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(): void {
    if (!this.gl || !this.program) return;
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.gl.useProgram(this.program);
    const elapsed = (performance.now() - this.startTime) / 1000;
    this.gl.uniform1f(this.uScrollLoc, this.smoothScroll);
    this.gl.uniform1f(this.uTimeLoc, elapsed);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 6);
  }
}
