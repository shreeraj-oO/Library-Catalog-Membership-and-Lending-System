import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  input,
  signal,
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

// Optimized shader: 5-tap rubbing kernel + early alpha discard + conditional flow taps (~68% fewer fetches)
const FRAGMENT_SHADER = `
  precision mediump float;
  uniform sampler2D uTex;
  uniform float uScroll;
  varying vec2 vUv;

  vec2 polarToUv(vec2 center, float r, float angle) {
    return center + vec2(cos(angle), sin(angle)) * r;
  }

  float paperGrain(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  // Lightweight 5-tap cross kernel for soft tactile charcoal/lithograph fuzz
  vec4 sampleSoft(vec2 uv, float radius) {
    vec4 acc = texture2D(uTex, uv) * 0.44;
    acc += texture2D(uTex, uv + vec2(radius, 0.0)) * 0.14;
    acc += texture2D(uTex, uv - vec2(radius, 0.0)) * 0.14;
    acc += texture2D(uTex, uv + vec2(0.0, radius)) * 0.14;
    acc += texture2D(uTex, uv - vec2(0.0, radius)) * 0.14;
    return acc;
  }

  void main() {
    vec2 center = vec2(0.5, 0.5);
    vec2 rel = vUv - center;
    float r = length(rel);
    float angle = atan(rel.y, rel.x);

    float barkBreath = 1.0 + 0.028 * sin(uScroll * 0.85);
    float rBark = r / barkBreath;
    vec2 barkUv = polarToUv(center, rBark, angle);

    if (barkUv.x < 0.0 || barkUv.x > 1.0 || barkUv.y < 0.0 || barkUv.y > 1.0) {
      discard;
    }

    vec4 base = sampleSoft(barkUv, 0.00075);
    if (base.a < 0.01) {
      discard;
    }

    float wobble = 0.004 * sin(angle * 3.0 + 0.6) + 0.003 * cos(angle * 5.0 - 1.1);
    float rw = r + wobble;
    float woodInner = smoothstep(0.022, 0.068, rw);
    float woodOuter = 1.0 - smoothstep(0.355, 0.415, rw / barkBreath);
    float woodEnv = woodInner * woodOuter;

    vec3 color = base.rgb;

    if (woodEnv > 0.001) {
      float scrollActive = smoothstep(0.0, 0.08, abs(uScroll));
      float ringPhase = (rw / barkBreath) * 112.0 - uScroll * 10.5;
      float ringWave = sin(ringPhase);
      float radialShift = 0.0074 * ringWave * woodEnv * (0.2 + 0.8 * scrollActive);
      float twist = sin(uScroll * 0.65) * 0.026 * woodEnv;
      float woodFuzz = 0.00165;

      vec2 uvWave = polarToUv(center, max(0.0, rBark - radialShift), angle + twist * 0.32);
      vec3 woodCol = sampleSoft(uvWave, woodFuzz).rgb;

      // Skip dual-phase advection lookups when resting at scroll=0
      if (scrollActive > 0.001) {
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
        vec2 uvF0 = polarToUv(center, rFlow0, angle + twist * (0.5 - t0));
        vec2 uvF1 = polarToUv(center, rFlow1, angle - twist * (0.5 - t1));
        vec3 flowCol = sampleSoft(uvF0, woodFuzz).rgb * w0 + sampleSoft(uvF1, woodFuzz).rgb * w1;
        woodCol = mix(woodCol, flowCol, woodEnv * scrollActive * 0.48);
      }

      color = mix(base.rgb, woodCol, woodEnv);
      float lumPulse = max(0.0, ringWave) * woodEnv * scrollActive;
      color *= (1.0 - lumPulse * 0.075);
    }

    // Harmonize shadow/bark tone subtly with warm umber-olive & deep pine
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 barkTint = vec3(0.04, 0.13, 0.11);
    color = mix(color, barkTint, (1.0 - smoothstep(0.08, 0.78, lum)) * 0.22);

    vec3 softWood = clamp((color - 0.5) * 0.88 + 0.555, 0.0, 1.0);
    vec3 crispBark = clamp((color - 0.5) * 1.04 + 0.52, 0.0, 1.0);
    color = mix(crispBark, softWood, woodEnv);

    if (woodEnv > 0.001) {
      float g = paperGrain(vUv * 520.0) - 0.5;
      float gSoft = paperGrain(vUv * 240.0 + 13.7) - 0.5;
      color += (g * 0.042 + gSoft * 0.025) * woodEnv;
    }

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), base.a);
  }
`;

@Component({
  selector: 'app-tree-ring-canvas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (useFallback()) {
      <img
        class="ring-fallback"
        src="/assets/tree-ring.webp"
        alt=""
        aria-hidden="true"
        width="1200"
        height="1200"
        [style.transform]="'scale(' + fallbackScale() + ')'"
      />
    }
    <canvas
      #glCanvas
      class="ring-canvas"
      [class.is-hidden]="useFallback()"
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
        filter: blur(0.65px) brightness(1.09) contrast(0.92) saturate(0.86);
        transition: transform 90ms linear;
      }
      .is-hidden {
        display: none;
      }
    `,
  ],
})
export class TreeRingCanvas implements AfterViewInit, OnDestroy {
  readonly scrollProgress = input<number>(0);
  @ViewChild('glCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  readonly useFallback = signal(false);
  readonly fallbackScale = () => 1 + 0.03 * Math.sin(this.scrollProgress() * 0.85);

  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private vertexBuffer: WebGLBuffer | null = null;
  private uScrollLoc: WebGLUniformLocation | null = null;
  private textureReady = false;
  private destroyed = false;
  private rafId = 0;
  private smoothScroll = 0;
  private targetScroll = 0;
  private resizeObserver: ResizeObserver | null = null;
  private img: HTMLImageElement | null = null;

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.stopLoop();
    this.useFallback.set(true);
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.stopLoop();
    } else if (this.textureReady && Math.abs(this.targetScroll - this.smoothScroll) > 0.0005) {
      this.scheduleLoop();
    }
  };

  constructor() {
    effect(() => {
      this.targetScroll = this.scrollProgress();
      if (this.textureReady && !this.destroyed && !document.hidden) {
        this.scheduleLoop();
      }
    });
  }

  ngAfterViewInit(): void {
    this.initWebGL();
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopLoop();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.canvasRef?.nativeElement;
    canvas?.removeEventListener('webglcontextlost', this.onContextLost);

    if (this.img) {
      this.img.onload = null;
      this.img.onerror = null;
      this.img = null;
    }

    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.vertexBuffer) this.gl.deleteBuffer(this.vertexBuffer);
      if (this.program) this.gl.deleteProgram(this.program);
      this.texture = null;
      this.vertexBuffer = null;
      this.program = null;
      this.gl = null;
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
      this.useFallback.set(true);
      return;
    }

    canvas.addEventListener('webglcontextlost', this.onContextLost, { passive: false });

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      this.useFallback.set(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      this.useFallback.set(true);
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      this.useFallback.set(true);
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
    this.vertexBuffer = buffer;
    this.uScrollLoc = gl.getUniformLocation(program, 'uScroll');

    // Cache canvas size via ResizeObserver — zero getBoundingClientRect() layout thrashing per frame
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          this.applyCanvasSize(entry.contentRect.width, entry.contentRect.height);
          if (this.textureReady) this.renderFrame();
        }
      });
      this.resizeObserver.observe(canvas);
    }

    const img = new Image();
    this.img = img;
    img.decoding = 'async';
    img.onload = () => {
      if (this.destroyed || !this.gl || !this.program) return;
      const tex = this.gl.createTexture();
      if (!tex) {
        this.useFallback.set(true);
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
      const rect = canvas.getBoundingClientRect();
      this.applyCanvasSize(rect.width, rect.height);
      this.renderFrame();
      if (Math.abs(this.targetScroll - this.smoothScroll) > 0.0005) {
        this.scheduleLoop();
      }
    };
    img.onerror = () => {
      if (!this.destroyed) this.useFallback.set(true);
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

  private applyCanvasSize(width: number, height: number): void {
    const canvas = this.canvasRef.nativeElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(256, Math.round((width || 600) * dpr));
    const targetH = Math.max(256, Math.round((height || 600) * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      this.gl?.viewport(0, 0, targetW, targetH);
    }
  }

  private scheduleLoop(): void {
    if (this.rafId || this.destroyed || !this.gl || !this.textureReady) return;
    const tick = () => {
      this.rafId = 0;
      if (this.destroyed || !this.gl || !this.textureReady || document.hidden) return;
      const delta = this.targetScroll - this.smoothScroll;
      if (Math.abs(delta) <= 0.0005) {
        this.smoothScroll = this.targetScroll;
        this.renderFrame();
        return; // Demand-driven: stop GPU loop completely once settled!
      }
      this.smoothScroll += delta * 0.14;
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private renderFrame(): void {
    if (!this.gl || !this.program) return;
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.gl.useProgram(this.program);
    this.gl.uniform1f(this.uScrollLoc, this.smoothScroll);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 6);
  }
}
