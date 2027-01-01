/**
 * lib/genie/genie-engine.ts
 *
 * Authentic GPU-accelerated macOS Genie Effect implemented with WebGL + GLSL
 * vertex/fragment shaders over a densely subdivided (48×48) deformable mesh.
 *
 * Key properties:
 * - Nonlinear, asymmetric vertex deformation along dynamic pull directions
 *   (bottom, top, left, right, and all 4 corners).
 * - Independent concave & convex S-curved lateral edges (cosine Hermite funnel)
 *   so the closest edge moves first while the opposite edge lags behind.
 * - Progressive longitudinal material creasing & folding with subtle 3D
 *   specular/ambient shading in the fragment shader as the sheet compresses.
 * - Exact origin/destination rectangle storage per window ID, plus seamless
 *   mid-flight interruption & reversal on rapid open/close interactions.
 * - Shared reusable WebGL context, mesh buffers, and fullscreen Top-Layer
 *   overlay canvas (`popover="manual"` + max z-index fallback) running at 60fps.
 */

export interface GenieRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type GenieDirection = "minimize" | "restore";

export interface GenieAnimationOptions {
  /** Unique identifier for this window/modal so multiple windows track state independently */
  windowId: string;
  /** Captured high-DPI snapshot of the modal content */
  snapshot: HTMLCanvasElement;
  /** Exact screen-space bounding rectangle of the open modal */
  windowRect: GenieRect;
  /** Exact screen-space bounding rectangle of the trigger element */
  triggerRect: GenieRect;
  /** "minimize" pulls window -> trigger; "restore" unfolds trigger -> window */
  direction: GenieDirection;
  /** Animation duration in milliseconds (default 520ms, macOS sweet spot 450-650ms) */
  durationMs?: number;
  /** Optional backdrop darkness (0..1) synchronized with the Genie animation */
  backdropAlpha?: number;
  /** Invoked when the animation completes (not called if interrupted/replaced) */
  onComplete?: () => void;
}

export interface StoredWindowCoordinates {
  windowRect: GenieRect;
  triggerRect: GenieRect;
  triggerElement: HTMLElement | null;
}

const MESH_COLS = 48;
const MESH_ROWS = 48;
const DEFAULT_DURATION_MS = 520;

const VERTEX_SHADER_SOURCE = `
  precision highp float;

  attribute vec2 aUv;

  uniform vec2 uViewport;
  uniform vec4 uWinRect;    // x, y, w, h in CSS px (top-left origin)
  uniform vec4 uTrigRect;   // x, y, w, h in CSS px (top-left origin)
  uniform float uProgress;  // 0.0 = fully open window, 1.0 = sucked into trigger
  uniform float uPullAxis;  // 0.0 = vertical (Y), 1.0 = horizontal (X)
  uniform float uPullSign;  // +1.0 = down/right, -1.0 = up/left

  varying vec2 vUv;
  varying float vCrease;
  varying float vCompression;
  varying float vEdgeFade;

  const float PI = 3.14159265359;

  // Smooth cosine S-curve (0 -> 1) used by native macOS Genie funnel edges
  float cosineS(float x) {
    float c = clamp(x, 0.0, 1.0);
    return 0.5 - 0.5 * cos(c * PI);
  }

  // Smooth quintic ease for natural physical inertia
  float quinticInOut(float x) {
    float c = clamp(x, 0.0, 1.0);
    return c < 0.5
      ? 16.0 * c * c * c * c * c
      : 1.0 - pow(-2.0 * c + 2.0, 5.0) * 0.5;
  }

  // Ease-in-out cubic
  float cubicInOut(float x) {
    float c = clamp(x, 0.0, 1.0);
    return c < 0.5
      ? 4.0 * c * c * c
      : 1.0 - pow(-2.0 * c + 2.0, 3.0) * 0.5;
  }

  void main() {
    vUv = aUv;

    float t = clamp(uProgress, 0.0, 1.0);

    // Express window & trigger in (primary, cross) axes so all 4 directions + corners
    // share one exact, unified mathematical formulation.
    float winP0, winP1, winC0, winC1;
    float trigP0, trigP1, trigC0, trigC1;
    float s; // 0 = far (trailing) edge, 1 = near (leading) edge toward trigger
    float c; // 0..1 across the perpendicular width

    if (uPullAxis < 0.5) {
      // Vertical pull (bottom or top)
      winC0 = uWinRect.x;
      winC1 = uWinRect.x + uWinRect.z;
      trigC0 = uTrigRect.x;
      trigC1 = uTrigRect.x + uTrigRect.z;
      c = aUv.x;

      if (uPullSign > 0.0) {
        // Pulling DOWNWARD toward bottom trigger
        winP0 = uWinRect.y;
        winP1 = uWinRect.y + uWinRect.w;
        trigP0 = uTrigRect.y;
        trigP1 = uTrigRect.y + uTrigRect.w;
        s = aUv.y;
      } else {
        // Pulling UPWARD toward top trigger
        winP0 = uWinRect.y + uWinRect.w;
        winP1 = uWinRect.y;
        trigP0 = uTrigRect.y + uTrigRect.w;
        trigP1 = uTrigRect.y;
        s = 1.0 - aUv.y;
      }
    } else {
      // Horizontal pull (right or left)
      winC0 = uWinRect.y;
      winC1 = uWinRect.y + uWinRect.w;
      trigC0 = uTrigRect.y;
      trigC1 = uTrigRect.y + uTrigRect.w;
      c = aUv.y;

      if (uPullSign > 0.0) {
        // Pulling RIGHTWARD
        winP0 = uWinRect.x;
        winP1 = uWinRect.x + uWinRect.z;
        trigP0 = uTrigRect.x;
        trigP1 = uTrigRect.x + uTrigRect.z;
        s = aUv.x;
      } else {
        // Pulling LEFTWARD
        winP0 = uWinRect.x + uWinRect.z;
        winP1 = uWinRect.x;
        trigP0 = uTrigRect.x + uTrigRect.z;
        trigP1 = uTrigRect.x;
        s = 1.0 - aUv.x;
      }
    }

    // ── 1. Staggered regional slide along the pull axis ──────────────────────
    // Leading edge (s = 1) starts moving immediately; trailing edge (s = 0) lags
    // behind so the sheet stretches first, then accelerates into the narrow slot.
    float lagSpan = 0.34;
    float rowDelay = (1.0 - s) * lagSpan;
    float rowLocalT = clamp((t - rowDelay) / (1.0 - lagSpan), 0.0, 1.0);
    float slideT = cubicInOut(rowLocalT);

    // Subtle lateral suction lag: center of the sheet gets sucked in slightly faster
    // than the outer corners, creating authentic concave/convex bowing along the leading
    // and trailing horizontal edges!
    float centerFactor = sin(c * PI); // 0 at corners, 1 at center
    float edgeBow = centerFactor * sin(t * PI) * 0.085 * (0.4 + 0.6 * s);

    float origP = mix(winP0, winP1, s);
    float destP = mix(trigP0, trigP1, s);
    float primaryPos = mix(origP, destP, clamp(slideT + edgeBow, 0.0, 1.0));

    // ── 2. Independent Concave & Convex Curved Funnel Edges ──────────────────
    // Compute normalized position along the funnel path from window far edge -> trigger
    float funnelSpan = trigP1 - winP0;
    float safeSpan = abs(funnelSpan) < 1.0 ? (funnelSpan >= 0.0 ? 1.0 : -1.0) : funnelSpan;
    float funnelPos = clamp((primaryPos - winP0) / safeSpan, 0.0, 1.0);

    // Ramp the funnel pinch in smoothly during the first 44% of t
    float pinchRamp = smoothstep(0.0, 0.44, t);

    // Compute lateral offset of trigger center relative to window center to drive
    // asymmetric corner bending (concave on one edge, convex on the opposite edge).
    float winCrossSpan = max(abs(winC1 - winC0), 1.0);
    float lateralOffset = ((trigC0 + trigC1) * 0.5 - (winC0 + winC1) * 0.5) / winCrossSpan;

    // Independent S-curve exponents for the two side edges so left & right (or top & bottom)
    // bend along distinct nonlinear trajectories when targeting off-center or corner triggers.
    float expA = clamp(1.0 - lateralOffset * 0.42, 0.62, 1.55);
    float expB = clamp(1.0 + lateralOffset * 0.42, 0.62, 1.55);

    float curveA = cosineS(pow(funnelPos, expA));
    float curveB = cosineS(pow(funnelPos, expB));

    // Extra neck pinch near the mouth of the trigger (characteristic genie waist)
    float waist = sin(funnelPos * PI) * pinchRamp * 0.06;
    float boundA = mix(winC0, trigC0, curveA * pinchRamp) + winCrossSpan * waist * 0.25;
    float boundB = mix(winC1, trigC1, curveB * pinchRamp) - winCrossSpan * waist * 0.25;

    // Prevent inversion if trigger is very narrow
    float midBound = (boundA + boundB) * 0.5;
    if (boundB < boundA) {
      boundA = midBound;
      boundB = midBound;
    }

    // ── 3. Progressive Material Creasing & Folding ───────────────────────────
    float curCrossSpan = max(boundB - boundA, 0.0);
    float compression = clamp(1.0 - curCrossSpan / winCrossSpan, 0.0, 1.0);

    // Progressive multi-wave sheet folding as lateral compression increases
    float foldEnvelope = sin(t * PI) * compression * sin(funnelPos * PI);
    float foldWave =
      sin(c * PI * 3.0 + funnelPos * 2.2) * 0.65 +
      sin(c * PI * 5.0 - funnelPos * 3.0) * 0.35;

    // Subtle non-uniform spacing across compressed folds
    float warpedC = clamp(c + foldWave * foldEnvelope * 0.022, 0.0, 1.0);
    float crossPos = mix(boundA, boundB, warpedC);

    // Slight longitudinal ripple along the folds
    primaryPos += foldWave * foldEnvelope * (winP1 - winP0) * 0.012;

    // Reconstruct screen-space (px, py)
    vec2 screenPos = uPullAxis < 0.5
      ? vec2(crossPos, primaryPos)
      : vec2(primaryPos, crossPos);

    // Convert screen-space CSS px -> WebGL clip-space [-1, 1]
    vec2 ndc = (screenPos / uViewport) * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);

    // Pass crease normal & compression for physical sheet shading in fragment shader
    vCrease = foldWave * foldEnvelope;
    vCompression = compression * sin(t * PI);
    // Gentle dissolve only in the final 10% as the last sliver enters the trigger slot
    vEdgeFade = 1.0 - smoothstep(0.90, 1.0, t);
  }
`;

const FRAGMENT_SHADER_SOURCE = `
  precision highp float;

  uniform sampler2D uTexture;

  varying vec2 vUv;
  varying float vCrease;
  varying float vCompression;
  varying float vEdgeFade;

  void main() {
    vec4 texel = texture2D(uTexture, vUv);

    // Subtle physical sheet shading along concave/convex folds:
    // +5% specular crest on convex ridges, -9% ambient occlusion in concave troughs.
    // Zero when t = 0 so the open frame matches the DOM pixel-for-pixel.
    float shade = 1.0 + vCrease * 0.095 - vCompression * 0.045;
    vec3 lit = clamp(texel.rgb * shade, 0.0, 1.0);

    gl_FragColor = vec4(lit, texel.a * vEdgeFade);
  }
`;

interface ActiveGenieJob {
  windowId: string;
  texture: WebGLTexture;
  windowRect: GenieRect;
  triggerRect: GenieRect;
  direction: GenieDirection;
  durationMs: number;
  startTime: number;
  startProgress: number;
  currentProgress: number;
  backdropAlpha: number;
  pullAxis: number;
  pullSign: number;
  onComplete?: () => void;
}

class GenieWebGLEngine {
  private canvas: HTMLCanvasElement | null = null;
  private backdropEl: HTMLDivElement | null = null;
  private overlayRoot: HTMLDivElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private uvBuffer: WebGLBuffer | null = null;
  private indexBuffer: WebGLBuffer | null = null;
  private indexCount = 0;

  // Cached uniform & attribute locations
  private aUvLoc = -1;
  private uViewportLoc: WebGLUniformLocation | null = null;
  private uWinRectLoc: WebGLUniformLocation | null = null;
  private uTrigRectLoc: WebGLUniformLocation | null = null;
  private uProgressLoc: WebGLUniformLocation | null = null;
  private uPullAxisLoc: WebGLUniformLocation | null = null;
  private uPullSignLoc: WebGLUniformLocation | null = null;
  private uTextureLoc: WebGLUniformLocation | null = null;

  private jobs = new Map<string, ActiveGenieJob>();
  private storedCoords = new Map<string, StoredWindowCoordinates>();
  private rafId: number | null = null;
  private resizeListenerBound = false;

  /** Stores independent origin/destination rectangles per window ID */
  setWindowCoordinates(windowId: string, coords: StoredWindowCoordinates): void {
    this.storedCoords.set(windowId, coords);
  }

  getWindowCoordinates(windowId: string): StoredWindowCoordinates | undefined {
    return this.storedCoords.get(windowId);
  }

  clearWindowCoordinates(windowId: string): void {
    this.storedCoords.delete(windowId);
  }

  isAnimating(windowId: string): boolean {
    return this.jobs.has(windowId);
  }

  private ensureContext(): boolean {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return false;
    }

    if (this.gl && !this.gl.isContextLost() && this.program && this.canvas) {
      return true;
    }

    // Create fullscreen Top-Layer container so the WebGL mesh renders ABOVE
    // native `dialog:modal` elements and their `::backdrop`.
    if (!this.overlayRoot) {
      const root = document.createElement("div");
      root.setAttribute("data-genie-overlay", "true");
      root.setAttribute("aria-hidden", "true");
      root.setAttribute("popover", "manual");
      Object.assign(root.style, {
        position: "fixed",
        inset: "0",
        width: "100vw",
        height: "100vh",
        margin: "0",
        padding: "0",
        border: "0",
        background: "transparent",
        pointerEvents: "none",
        overflow: "hidden",
        zIndex: "2147483647",
      });

      const backdrop = document.createElement("div");
      Object.assign(backdrop.style, {
        position: "absolute",
        inset: "0",
        backgroundColor: "rgba(15, 23, 42, 0)",
        pointerEvents: "none",
      });

      const canvas = document.createElement("canvas");
      Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        display: "block",
        pointerEvents: "none",
      });

      root.appendChild(backdrop);
      root.appendChild(canvas);
      document.body.appendChild(root);

      this.overlayRoot = root;
      this.backdropEl = backdrop;
      this.canvas = canvas;
    }

    const gl =
      this.canvas!.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
      }) ??
      (this.canvas!.getContext("experimental-webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
      }) as WebGLRenderingContext | null);

    if (!gl) return false;
    this.gl = gl;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vs || !fs) return false;

    const program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return false;
    }

    this.program = program;
    this.aUvLoc = gl.getAttribLocation(program, "aUv");
    this.uViewportLoc = gl.getUniformLocation(program, "uViewport");
    this.uWinRectLoc = gl.getUniformLocation(program, "uWinRect");
    this.uTrigRectLoc = gl.getUniformLocation(program, "uTrigRect");
    this.uProgressLoc = gl.getUniformLocation(program, "uProgress");
    this.uPullAxisLoc = gl.getUniformLocation(program, "uPullAxis");
    this.uPullSignLoc = gl.getUniformLocation(program, "uPullSign");
    this.uTextureLoc = gl.getUniformLocation(program, "uTexture");

    // Pre-allocate subdivided 48×48 grid mesh once on the GPU
    const vertsPerRow = MESH_COLS + 1;
    const vertsPerCol = MESH_ROWS + 1;
    const uvs = new Float32Array(vertsPerRow * vertsPerCol * 2);
    let ptr = 0;
    for (let r = 0; r <= MESH_ROWS; r++) {
      const v = r / MESH_ROWS;
      for (let c = 0; c <= MESH_COLS; c++) {
        const u = c / MESH_COLS;
        uvs[ptr++] = u;
        uvs[ptr++] = v;
      }
    }

    const indices = new Uint16Array(MESH_COLS * MESH_ROWS * 6);
    let idx = 0;
    for (let r = 0; r < MESH_ROWS; r++) {
      for (let c = 0; c < MESH_COLS; c++) {
        const i0 = r * vertsPerRow + c;
        const i1 = i0 + 1;
        const i2 = i0 + vertsPerRow;
        const i3 = i2 + 1;
        indices[idx++] = i0;
        indices[idx++] = i2;
        indices[idx++] = i1;
        indices[idx++] = i1;
        indices[idx++] = i2;
        indices[idx++] = i3;
      }
    }
    this.indexCount = indices.length;

    this.uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    this.indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    this.syncViewportSize();
    if (!this.resizeListenerBound) {
      window.addEventListener("resize", this.handleResize, { passive: true });
      this.resizeListenerBound = true;
    }

    return true;
  }

  private compileShader(
    gl: WebGLRenderingContext,
    type: number,
    source: string
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private handleResize = () => {
    this.syncViewportSize();
  };

  private syncViewportSize(): void {
    if (!this.canvas || !this.gl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(window.innerWidth * dpr));
    const h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  private showOverlay(): void {
    if (!this.overlayRoot) return;
    if (!this.overlayRoot.isConnected) {
      document.body.appendChild(this.overlayRoot);
    }
    const pop = this.overlayRoot as HTMLDivElement & {
      showPopover?: () => void;
    };
    if (typeof pop.showPopover === "function") {
      try {
        if (!pop.matches(":popover-open")) {
          pop.showPopover();
        }
      } catch {
        // Fallback to fixed z-index positioning
      }
    }
    this.overlayRoot.style.display = "block";
  }

  private hideOverlay(): void {
    if (!this.overlayRoot) return;
    const pop = this.overlayRoot as HTMLDivElement & {
      hidePopover?: () => void;
    };
    if (typeof pop.hidePopover === "function") {
      try {
        if (pop.matches(":popover-open")) {
          pop.hidePopover();
        }
      } catch {
        // Ignore
      }
    }
    this.overlayRoot.style.display = "none";
    if (this.backdropEl) {
      this.backdropEl.style.backgroundColor = "rgba(15, 23, 42, 0)";
    }
  }

  private computePullVector(win: GenieRect, trig: GenieRect): { axis: number; sign: number } {
    const winCx = win.left + win.width / 2;
    const winCy = win.top + win.height / 2;
    const trigCx = trig.left + trig.width / 2;
    const trigCy = trig.top + trig.height / 2;

    const dx = trigCx - winCx;
    const dy = trigCy - winCy;

    // Choose dominant pull axis; bias slightly toward vertical for near-diagonal triggers
    // (matching macOS Dock feel), while genuine left/right triggers pull horizontally.
    if (Math.abs(dx) > Math.abs(dy) * 1.15) {
      return { axis: 1, sign: dx >= 0 ? 1 : -1 };
    }
    return { axis: 0, sign: dy >= 0 ? 1 : -1 };
  }

  /**
   * Starts (or seamlessly reverses in-flight) a WebGL Genie animation.
   * Returns `false` if WebGL is unavailable so callers can fall back immediately.
   */
  play(options: GenieAnimationOptions): boolean {
    if (!this.ensureContext() || !this.gl) return false;
    const gl = this.gl;

    const existing = this.jobs.get(options.windowId);
    const initialProgress = existing
      ? existing.currentProgress
      : options.direction === "minimize"
        ? 0
        : 1;

    if (existing) {
      gl.deleteTexture(existing.texture);
      this.jobs.delete(options.windowId);
    }

    const texture = gl.createTexture();
    if (!texture) return false;

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    try {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        options.snapshot
      );
    } catch {
      gl.deleteTexture(texture);
      return false;
    }

    const { axis, sign } = this.computePullVector(
      options.windowRect,
      options.triggerRect
    );

    const baseDuration = options.durationMs ?? DEFAULT_DURATION_MS;
    const remainingRatio =
      options.direction === "minimize"
        ? Math.max(0.15, 1 - initialProgress)
        : Math.max(0.15, initialProgress);

    const job: ActiveGenieJob = {
      windowId: options.windowId,
      texture,
      windowRect: options.windowRect,
      triggerRect: options.triggerRect,
      direction: options.direction,
      durationMs: Math.round(baseDuration * remainingRatio),
      startTime: performance.now(),
      startProgress: initialProgress,
      currentProgress: initialProgress,
      backdropAlpha: options.backdropAlpha ?? 0.35,
      pullAxis: axis,
      pullSign: sign,
      onComplete: options.onComplete,
    };

    this.jobs.set(options.windowId, job);
    this.syncViewportSize();
    this.showOverlay();

    // Render frame 0 immediately so there is zero 1-frame flash
    this.renderFrame(performance.now());
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.tick);
    }

    return true;
  }

  cancel(windowId: string): void {
    const job = this.jobs.get(windowId);
    if (!job) return;
    if (this.gl) {
      this.gl.deleteTexture(job.texture);
    }
    this.jobs.delete(windowId);
    if (this.jobs.size === 0) {
      this.stopLoop();
    }
  }

  private tick = (now: number) => {
    this.rafId = null;
    this.renderFrame(now);
    if (this.jobs.size > 0) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.stopLoop();
    }
  };

  private renderFrame(now: number): void {
    if (!this.gl || !this.program) return;
    const gl = this.gl;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
    gl.enableVertexAttribArray(this.aUvLoc);
    gl.vertexAttribPointer(this.aUvLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);

    gl.uniform2f(this.uViewportLoc, window.innerWidth, window.innerHeight);
    gl.uniform1i(this.uTextureLoc, 0);

    const completed: ActiveGenieJob[] = [];
    let maxBackdrop = 0;

    this.jobs.forEach((job) => {
      const elapsed = Math.max(0, now - job.startTime);
      const rawFrac = Math.min(1, elapsed / Math.max(1, job.durationMs));
      const target = job.direction === "minimize" ? 1 : 0;
      const progress = job.startProgress + (target - job.startProgress) * rawFrac;
      job.currentProgress = progress;

      maxBackdrop = Math.max(maxBackdrop, job.backdropAlpha * (1 - progress));

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, job.texture);

      gl.uniform4f(
        this.uWinRectLoc,
        job.windowRect.left,
        job.windowRect.top,
        job.windowRect.width,
        job.windowRect.height
      );
      gl.uniform4f(
        this.uTrigRectLoc,
        job.triggerRect.left,
        job.triggerRect.top,
        job.triggerRect.width,
        job.triggerRect.height
      );
      gl.uniform1f(this.uProgressLoc, progress);
      gl.uniform1f(this.uPullAxisLoc, job.pullAxis);
      gl.uniform1f(this.uPullSignLoc, job.pullSign);

      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

      if (rawFrac >= 1) {
        completed.push(job);
      }
    });

    if (this.backdropEl) {
      this.backdropEl.style.backgroundColor = `rgba(15, 23, 42, ${maxBackdrop.toFixed(3)})`;
    }

    for (const job of completed) {
      gl.deleteTexture(job.texture);
      this.jobs.delete(job.windowId);
      job.onComplete?.();
    }
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.hideOverlay();
  }

  dispose(): void {
    this.stopLoop();
    if (this.gl) {
      this.jobs.forEach((job) => this.gl?.deleteTexture(job.texture));
      this.jobs.clear();
      if (this.uvBuffer) this.gl.deleteBuffer(this.uvBuffer);
      if (this.indexBuffer) this.gl.deleteBuffer(this.indexBuffer);
      if (this.program) this.gl.deleteProgram(this.program);
    }
    this.uvBuffer = null;
    this.indexBuffer = null;
    this.program = null;
    this.gl = null;
    if (this.overlayRoot?.isConnected) {
      this.overlayRoot.remove();
    }
    this.overlayRoot = null;
    this.backdropEl = null;
    this.canvas = null;
    if (this.resizeListenerBound && typeof window !== "undefined") {
      window.removeEventListener("resize", this.handleResize);
      this.resizeListenerBound = false;
    }
  }
}

let singletonEngine: GenieWebGLEngine | null = null;

export function getGenieEngine(): GenieWebGLEngine {
  if (!singletonEngine) {
    singletonEngine = new GenieWebGLEngine();
  }
  return singletonEngine;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function toGenieRect(rect: DOMRect | GenieRect): GenieRect {
  return {
    left: rect.left,
    top: rect.top,
    width: Math.max(rect.width, 8),
    height: Math.max(rect.height, 8),
  };
}
