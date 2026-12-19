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

  void main() {
    vec2 center = vec2(0.5, 0.5);
    vec2 rel = vUv - center;
    float r = length(rel);
    float angle = atan(rel.y, rel.x);

    // Subtle organic asymmetry matching the real spruce cross-section
    float wobble = 0.004 * sin(angle * 3.0 + 0.6) + 0.003 * cos(angle * 5.0 - 1.1);
    float rw = r + wobble;

    // Gentle breathing scale of the entire log/bark with scroll
    float barkBreath = 1.0 + uScroll * 0.045;
    float rBark = r / barkBreath;
    vec2 barkUv = polarToUv(center, rBark, angle);

    // Keep exact cutout silhouette anchored cleanly to the bark edge
    vec4 base = texture2D(uTex, barkUv);

    // Smooth envelope restricting ring-march strictly inside the cambium/wood disk
    float woodInner = smoothstep(0.022, 0.068, rw);
    float woodOuter = 1.0 - smoothstep(0.355, 0.415, rw / barkBreath);
    float woodEnv = woodInner * woodOuter;

    // Subtle scroll-driven radial wave so concentric rings surge outward one-by-one
    float scrollActive = smoothstep(0.0, 0.05, uScroll);
    float ringPhase = (rw / barkBreath) * 115.0 - uScroll * 22.0;
    float ringWave = sin(ringPhase);
    float radialShift = 0.0072 * ringWave * woodEnv * (0.18 + 0.82 * scrollActive);

    // Continuous dual-phase radial advection (rings expand out from pith on scroll down,
    // contract cleanly inward on scroll up) with smooth raised-cosine crossfade
    float flow = uScroll * 1.35;
    float t0 = fract(flow);
    float t1 = fract(flow + 0.5);
    float w0 = 1.0 - abs(t0 * 2.0 - 1.0);
    float w1 = 1.0 - w0;

    float minR = 0.055;
    float maxR = 0.395;
    float normR = clamp((rBark - minR) / (maxR - minR), 0.0, 1.0);
    float s0 = mix(0.46, 1.0, fract(normR - t0 * 0.62));
    float s1 = mix(0.46, 1.0, fract(normR - t1 * 0.62));
    // Gentle linear expansion near resting state avoids abrupt seam wrapping
    float rFlow0 = mix(minR, maxR, clamp(normR - t0 * 0.16, 0.0, 1.0)) - radialShift;
    float rFlow1 = mix(minR, maxR, clamp(normR - t1 * 0.16, 0.0, 1.0)) - radialShift;
    // Slight subtle rotation drift adds organic living depth without disturbing bark cracks
    float twist = sin(uScroll * 3.14159) * 0.032 * woodEnv;
    float a0 = angle + twist * (0.5 - t0);
    float a1 = angle - twist * (0.5 - t1);

    // Suppress unused warning on s0/s1 while keeping radial ripple razor crisp
    vec2 uvWave = polarToUv(center, max(0.0, rBark - radialShift), angle + twist * 0.35);
    vec2 uvF0 = polarToUv(center, rFlow0, a0);
    vec2 uvF1 = polarToUv(center, rFlow1, a1);

    vec4 waveCol = texture2D(uTex, uvWave);
    vec4 flowCol = texture2D(uTex, uvF0) * w0 + texture2D(uTex, uvF1) * w1;

    // Blend gently from exact sharp engraving at scroll=0 into active expanding ring flow
    float flowMix = woodEnv * scrollActive * 0.42;
    vec3 color = mix(waveCol.rgb, flowCol.rgb, flowMix);
    // Keep outer bark razor-sharp and untouched by interior ring flow
    color = mix(base.rgb, color, woodEnv);

    // Subtle sequential ring pulse accent so each ring reads as expanding one-by-one
    float lumPulse = max(0.0, ringWave) * woodEnv * scrollActive;
    color *= (1.0 - lumPulse * 0.085);

    // Harmonize slight dark cyan-green archival tone into shadow/bark regions
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 cyanShadow = vec3(0.025, 0.145, 0.130);
    float shadowMask = (1.0 - smoothstep(0.08, 0.78, lum)) * 0.28;
    color = mix(color, cyanShadow, shadowMask);

    // Gentle luminous wood lift so multiply blending keeps cotton-rag grain rich
    color = clamp((color - 0.5) * 1.07 + 0.54, 0.0, 1.0);

    // Fade bark alpha cleanly if uv stepped outside [0,1]
    float inBounds = step(0.0, barkUv.x) * step(barkUv.x, 1.0) * step(0.0, barkUv.y) * step(barkUv.y, 1.0);
    float alpha = base.a * inBounds;
    // Slight idle breathing shimmer on the pith/inner rings
    float breath = 1.0 + 0.008 * sin(uTime * 0.9) * woodEnv;
    gl_FragColor = vec4(clamp(color * breath, 0.0, 1.0), alpha);

    // Reference s0/s1 safely to prevent strict GLSL dead-code lints
    if (s0 + s1 < -1.0) discard;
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
        [style.transform]="'scale(' + (1 + scrollProgress * 0.07) + ')'"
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
        filter: brightness(1.07) contrast(1.06) saturate(0.85) hue-rotate(8deg);
        transition: transform 80ms linear;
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

  ngAfterViewInit(): void {
    this.initWebGL();
  }

  ngOnChanges(): void {
    // Smooth interpolation picks up updated scrollProgress automatically in render loop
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
      this.smoothScroll += (this.scrollProgress - this.smoothScroll) * 0.14;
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
