/**
 * lib/genie/dom-snapshot.ts
 *
 * Fast, synchronous, CSP-safe DOM-to-Canvas2D rasterizer for GPU WebGL textures.
 *
 * Why direct Canvas2D painting instead of SVG <foreignObject>?
 * 1. Synchronous: captures the live DOM inside React's `useLayoutEffect` cleanup
 *    right before a closing modal is detached — zero async image-decode delay.
 * 2. CSP & WebGL-safe: never loads `data:image/svg+xml` or `blob:` URLs and never
 *    taints the canvas (`SecurityError` on `gl.texImage2D`).
 * 3. High-DPI: renders at `Math.min(devicePixelRatio, 2)` for sharp text & borders.
 */

export interface SnapshotResult {
  canvas: HTMLCanvasElement;
  rect: DOMRect;
  dpr: number;
}

const MAX_DPR = 2;
const MAX_TEXTURE_DIM = 2048;

/**
 * Resolves the actual visual modal surface inside a container/dialog.
 * Most `<dialog>` elements in VisionBoard are themselves the styled card,
 * but if a `<dialog>` is a transparent full-viewport wrapper around a single
 * visible card, this returns that inner card so the Genie mesh wraps the
 * visible window rather than empty transparent space.
 */
export function resolveModalSurface(root: HTMLElement): HTMLElement {
  const rect = root.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return root;

  const style = window.getComputedStyle(root);
  const bg = style.backgroundColor;
  const isTransparent =
    !bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)";
  const coversViewport =
    rect.width >= window.innerWidth * 0.92 &&
    rect.height >= window.innerHeight * 0.92;

  if (isTransparent && coversViewport) {
    const candidates = Array.from(root.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement
    );
    for (const child of candidates) {
      const childRect = child.getBoundingClientRect();
      if (childRect.width > 40 && childRect.height > 40) {
        return resolveModalSurface(child);
      }
    }
  }

  return root;
}

function parsePx(val: string | null | undefined): number {
  if (!val) return 0;
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : 0;
}

function getBorderRadii(
  style: CSSStyleDeclaration,
  w: number,
  h: number
): [number, number, number, number] {
  const maxR = Math.min(w, h) / 2;
  const tl = Math.min(parsePx(style.borderTopLeftRadius), maxR);
  const tr = Math.min(parsePx(style.borderTopRightRadius), maxR);
  const br = Math.min(parsePx(style.borderBottomRightRadius), maxR);
  const bl = Math.min(parsePx(style.borderBottomLeftRadius), maxR);
  return [tl, tr, br, bl];
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number]
): void {
  const [tl, tr, br, bl] = radii;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function isVisibleColor(color: string | null | undefined): boolean {
  if (!color) return false;
  if (color === "transparent" || color === "rgba(0, 0, 0, 0)") return false;
  if (color.startsWith("rgba(") && color.endsWith(", 0)")) return false;
  return true;
}

function paintLinearGradient(
  ctx: CanvasRenderingContext2D,
  bgImage: string,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  const match = /^linear-gradient\((.+)\)$/.exec(bgImage.trim());
  if (!match) return false;

  // Split top-level comma-separated tokens (respecting nested rgb()/rgba())
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of match[1]) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  if (parts.length < 2) return false;

  let angleDeg = 180;
  let colorStartIdx = 0;
  const first = parts[0].toLowerCase();
  if (first.includes("deg")) {
    angleDeg = parseFloat(first) || 180;
    colorStartIdx = 1;
  } else if (first.startsWith("to ")) {
    if (first.includes("right") && first.includes("bottom")) angleDeg = 135;
    else if (first.includes("right") && first.includes("top")) angleDeg = 45;
    else if (first.includes("left") && first.includes("bottom")) angleDeg = 225;
    else if (first.includes("left") && first.includes("top")) angleDeg = 315;
    else if (first.includes("right")) angleDeg = 90;
    else if (first.includes("left")) angleDeg = 270;
    else if (first.includes("top")) angleDeg = 0;
    else angleDeg = 180;
    colorStartIdx = 1;
  }

  const stops = parts.slice(colorStartIdx);
  if (stops.length < 2) return false;

  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
  const grad = ctx.createLinearGradient(
    cx - Math.cos(rad) * halfLen,
    cy - Math.sin(rad) * halfLen,
    cx + Math.cos(rad) * halfLen,
    cy + Math.sin(rad) * halfLen
  );

  stops.forEach((rawStop, idx) => {
    const pctMatch = /(\d+(?:\.\d+)?)%\s*$/.exec(rawStop);
    const offset = pctMatch
      ? Math.max(0, Math.min(1, parseFloat(pctMatch[1]) / 100))
      : idx / (stops.length - 1);
    const color = pctMatch ? rawStop.slice(0, pctMatch.index).trim() : rawStop.trim();
    try {
      grad.addColorStop(offset, color);
    } catch {
      // Ignore unparseable color stop
    }
  });

  ctx.fillStyle = grad;
  ctx.fill();
  return true;
}

function paintSvgElement(
  ctx: CanvasRenderingContext2D,
  svg: SVGSVGElement,
  rootLeft: number,
  rootTop: number
): void {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const svgStyle = window.getComputedStyle(svg);
  const viewBoxAttr = svg.getAttribute("viewBox");
  let vbX = 0;
  let vbY = 0;
  let vbW = rect.width;
  let vbH = rect.height;

  if (viewBoxAttr) {
    const nums = viewBoxAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
      [vbX, vbY, vbW, vbH] = nums;
    }
  }

  ctx.save();
  ctx.translate(rect.left - rootLeft, rect.top - rootTop);
  ctx.scale(rect.width / vbW, rect.height / vbH);
  ctx.translate(-vbX, -vbY);

  const defaultColor = svgStyle.color || "#0F172A";
  const shapes = svg.querySelectorAll(
    "path, circle, rect, line, polyline, polygon"
  );

  shapes.forEach((shape) => {
    const sStyle = window.getComputedStyle(shape);
    const fillAttr = shape.getAttribute("fill") ?? sStyle.fill;
    const strokeAttr = shape.getAttribute("stroke") ?? sStyle.stroke;
    const strokeWidth = parsePx(
      shape.getAttribute("stroke-width") ?? sStyle.strokeWidth
    ) || 2;

    const fill =
      fillAttr === "currentColor"
        ? defaultColor
        : fillAttr && fillAttr !== "none"
          ? fillAttr
          : null;
    const stroke =
      strokeAttr === "currentColor"
        ? defaultColor
        : strokeAttr && strokeAttr !== "none"
          ? strokeAttr
          : null;

    let path: Path2D | null = null;
    const tag = shape.tagName.toLowerCase();

    if (tag === "path") {
      const d = shape.getAttribute("d");
      if (d) path = new Path2D(d);
    } else if (tag === "circle") {
      const cx = parsePx(shape.getAttribute("cx"));
      const cy = parsePx(shape.getAttribute("cy"));
      const r = parsePx(shape.getAttribute("r"));
      if (r > 0) {
        path = new Path2D();
        path.arc(cx, cy, r, 0, Math.PI * 2);
      }
    } else if (tag === "rect") {
      const rx = parsePx(shape.getAttribute("x"));
      const ry = parsePx(shape.getAttribute("y"));
      const rw = parsePx(shape.getAttribute("width"));
      const rh = parsePx(shape.getAttribute("height"));
      if (rw > 0 && rh > 0) {
        path = new Path2D();
        path.rect(rx, ry, rw, rh);
      }
    } else if (tag === "line") {
      path = new Path2D();
      path.moveTo(parsePx(shape.getAttribute("x1")), parsePx(shape.getAttribute("y1")));
      path.lineTo(parsePx(shape.getAttribute("x2")), parsePx(shape.getAttribute("y2")));
    } else if (tag === "polyline" || tag === "polygon") {
      const pts = (shape.getAttribute("points") ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter(Number.isFinite);
      if (pts.length >= 4) {
        path = new Path2D();
        path.moveTo(pts[0], pts[1]);
        for (let i = 2; i + 1 < pts.length; i += 2) {
          path.lineTo(pts[i], pts[i + 1]);
        }
        if (tag === "polygon") path.closePath();
      }
    }

    if (!path) return;
    if (fill && isVisibleColor(fill)) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke && isVisibleColor(stroke)) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokeWidth;
      ctx.lineCap =
        (shape.getAttribute("stroke-linecap") as CanvasLineCap) || "round";
      ctx.lineJoin =
        (shape.getAttribute("stroke-linejoin") as CanvasLineJoin) || "round";
      ctx.stroke(path);
    }
  });

  ctx.restore();
}

function paintTextNode(
  ctx: CanvasRenderingContext2D,
  textNode: Text,
  parentStyle: CSSStyleDeclaration,
  rootLeft: number,
  rootTop: number
): void {
  const raw = textNode.nodeValue;
  if (!raw || !raw.trim()) return;

  const range = document.createRange();
  range.selectNodeContents(textNode);
  const rects = range.getClientRects();
  if (rects.length === 0) return;

  const fontWeight = parentStyle.fontWeight || "400";
  const fontStyle = parentStyle.fontStyle || "normal";
  const fontSize = parentStyle.fontSize || "14px";
  const fontFamily = parentStyle.fontFamily || "system-ui, sans-serif";
  ctx.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  ctx.fillStyle = parentStyle.color || "#0F172A";
  ctx.textBaseline = "middle";

  const transform = parentStyle.textTransform;
  const normalized = raw.replace(/\s+/g, " ").trim();
  const display =
    transform === "uppercase"
      ? normalized.toUpperCase()
      : transform === "lowercase"
        ? normalized.toLowerCase()
        : normalized;

  if (rects.length === 1) {
    const r = rects[0];
    ctx.fillText(
      display,
      r.left - rootLeft,
      r.top - rootTop + r.height / 2,
      Math.max(r.width + 2, 1)
    );
    return;
  }

  // Multi-line wrapped text: split words across the exact browser line rects
  const words = display.split(" ");
  let wordIdx = 0;
  for (let i = 0; i < rects.length && wordIdx < words.length; i++) {
    const r = rects[i];
    if (r.width <= 0 || r.height <= 0) continue;

    let line = words[wordIdx++];
    while (wordIdx < words.length) {
      const candidate = `${line} ${words[wordIdx]}`;
      if (ctx.measureText(candidate).width <= r.width + 4 || i === rects.length - 1) {
        line = candidate;
        wordIdx++;
      } else {
        break;
      }
    }
    ctx.fillText(line, r.left - rootLeft, r.top - rootTop + r.height / 2);
  }
}

function paintFormControl(
  ctx: CanvasRenderingContext2D,
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    const isChecked = el.checked;
    if (el.type === "radio") {
      const r = Math.min(w, h) / 2;
      ctx.beginPath();
      ctx.arc(x + r, y + r, r - 1, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = isChecked ? "#2563EB" : "#94A3B8";
      ctx.lineWidth = isChecked ? 4 : 1.5;
      ctx.stroke();
    } else if (el.classList.contains("native-switch")) {
      const thumbR = (h - 6) / 2;
      const thumbX = isChecked ? x + w - thumbR - 3 : x + thumbR + 3;
      ctx.beginPath();
      ctx.arc(thumbX, y + h / 2, thumbR, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    } else {
      ctx.fillStyle = isChecked ? "#2563EB" : "#FFFFFF";
      traceRoundedRect(ctx, x, y, w, h, [3, 3, 3, 3]);
      ctx.fill();
      ctx.strokeStyle = isChecked ? "#2563EB" : "#94A3B8";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    return;
  }

  const text =
    el instanceof HTMLSelectElement
      ? el.options[el.selectedIndex]?.text ?? ""
      : el.value || el.placeholder || "";
  if (!text) return;

  const isPlaceholder =
    !(el instanceof HTMLSelectElement) && !el.value && Boolean(el.placeholder);
  const padL = parsePx(style.paddingLeft);
  const padT = parsePx(style.paddingTop);
  const fontSize = style.fontSize || "14px";
  const fontFamily = style.fontFamily || "system-ui, sans-serif";
  ctx.font = `${style.fontWeight || "400"} ${fontSize} ${fontFamily}`;
  ctx.fillStyle = isPlaceholder ? "#94A3B8" : style.color || "#0F172A";
  ctx.textBaseline = el instanceof HTMLTextAreaElement ? "top" : "middle";

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + padL, y, Math.max(w - padL * 2, 1), h);
  ctx.clip();
  const drawY = el instanceof HTMLTextAreaElement ? y + padT : y + h / 2;
  ctx.fillText(text, x + padL, drawY);
  ctx.restore();
}

function paintSubtree(
  ctx: CanvasRenderingContext2D,
  node: Node,
  rootLeft: number,
  rootTop: number,
  parentStyle: CSSStyleDeclaration,
  isRoot: boolean
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    paintTextNode(ctx, node as Text, parentStyle, rootLeft, rootTop);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;

  if (el instanceof SVGSVGElement) {
    paintSvgElement(ctx, el, rootLeft, rootTop);
    return;
  }

  if (!(el instanceof HTMLElement)) return;

  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return;

  const opacity = parseFloat(style.opacity);
  if (opacity <= 0) return;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const x = rect.left - rootLeft;
  const y = rect.top - rootTop;
  const w = rect.width;
  const h = rect.height;
  const radii = getBorderRadii(style, w, h);

  ctx.save();
  if (opacity < 1) {
    ctx.globalAlpha *= opacity;
  }

  // Background fill (solid or linear gradient)
  const hasBg = isVisibleColor(style.backgroundColor);
  const hasGrad =
    style.backgroundImage && style.backgroundImage.startsWith("linear-gradient");

  if (hasBg || hasGrad || isRoot) {
    traceRoundedRect(ctx, x, y, w, h, radii);
    if (hasBg) {
      ctx.fillStyle = style.backgroundColor;
      ctx.fill();
    } else if (isRoot) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }
    if (hasGrad) {
      paintLinearGradient(ctx, style.backgroundImage, x, y, w, h);
    }
  }

  // Borders
  const bwTop = parsePx(style.borderTopWidth);
  const bwRight = parsePx(style.borderRightWidth);
  const bwBottom = parsePx(style.borderBottomWidth);
  const bwLeft = parsePx(style.borderLeftWidth);

  if (
    bwTop > 0 &&
    bwTop === bwRight &&
    bwTop === bwBottom &&
    bwTop === bwLeft &&
    isVisibleColor(style.borderTopColor)
  ) {
    traceRoundedRect(ctx, x + bwTop / 2, y + bwTop / 2, w - bwTop, h - bwTop, radii);
    ctx.strokeStyle = style.borderTopColor;
    ctx.lineWidth = bwTop;
    ctx.stroke();
  } else {
    if (bwTop > 0 && isVisibleColor(style.borderTopColor)) {
      ctx.fillStyle = style.borderTopColor;
      ctx.fillRect(x, y, w, bwTop);
    }
    if (bwBottom > 0 && isVisibleColor(style.borderBottomColor)) {
      ctx.fillStyle = style.borderBottomColor;
      ctx.fillRect(x, y + h - bwBottom, w, bwBottom);
    }
    if (bwLeft > 0 && isVisibleColor(style.borderLeftColor)) {
      ctx.fillStyle = style.borderLeftColor;
      ctx.fillRect(x, y, bwLeft, h);
    }
    if (bwRight > 0 && isVisibleColor(style.borderRightColor)) {
      ctx.fillStyle = style.borderRightColor;
      ctx.fillRect(x + w - bwRight, y, bwRight, h);
    }
  }

  // Clipping for rounded root or overflow-clipped boxes
  const overflowClip =
    isRoot ||
    style.overflow === "hidden" ||
    style.overflow === "clip" ||
    style.overflow === "auto" ||
    style.overflow === "scroll" ||
    style.overflowX === "hidden" ||
    style.overflowY === "hidden" ||
    style.overflowY === "auto";

  if (overflowClip) {
    traceRoundedRect(ctx, x, y, w, h, radii);
    ctx.clip();
  }

  // Images (guarded so cross-origin images never taint the WebGL texture)
  if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) {
    try {
      ctx.drawImage(el, x, y, w, h);
    } catch {
      // Skip tainted/unreadable images
    }
  }

  // Form controls
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    paintFormControl(ctx, el, style, x, y, w, h);
  }

  // Recurse into children
  for (let i = 0; i < el.childNodes.length; i++) {
    paintSubtree(ctx, el.childNodes[i], rootLeft, rootTop, style, false);
  }

  ctx.restore();
}

/**
 * Synchronously captures a live DOM element into a crisp, DPR-scaled Canvas2D
 * ready for immediate GPU texture upload (`gl.texImage2D`).
 */
export function captureElementSnapshot(element: HTMLElement): SnapshotResult | null {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  const surface = resolveModalSurface(element);
  const rect = surface.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;

  const rawDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const scaleCap = Math.min(
    1,
    MAX_TEXTURE_DIM / Math.max(rect.width * rawDpr, rect.height * rawDpr, 1)
  );
  const dpr = rawDpr * scaleCap;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return null;

  ctx.scale(dpr, dpr);
  const rootStyle = window.getComputedStyle(surface);
  paintSubtree(ctx, surface, rect.left, rect.top, rootStyle, true);

  return { canvas, rect, dpr };
}
