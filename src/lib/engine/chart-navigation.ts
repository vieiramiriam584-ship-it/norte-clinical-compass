export type TimeRange = { start: number; end: number };
const MINUTE = 60_000;
export const hour = 60 * MINUTE;
export const widthOf = (r: TimeRange) => r.end - r.start;
export const atFraction = (r: TimeRange, f: number) => r.start + f * widthOf(r);
export const fractionAt = (r: TimeRange, t: number) => (t - r.start) / widthOf(r);

export function fitTimes(times: number[], reference: number): TimeRange {
  let left = reference, right = reference;
  for (const t of times) {
    if (!Number.isFinite(t)) continue;
    left = Math.min(left, t);
    right = Math.max(right, t);
  }
  const pad = Math.max(8 * MINUTE, (right-left) * 0.035);
  if (right-left < hour) return { start: left-pad, end: left+hour+pad };
  return { start: left-pad, end: right+pad };
}

// A fixed timestamp stays under the pointer while zooming; moving the pinch midpoint pans too.
export function transformRange(base: TimeRange, scale: number, from: number, to = from, fit?: TimeRange): TimeRange {
  const maxSpan = Math.max(24*90*hour, fit ? widthOf(fit) : 0, widthOf(base));
  const span = Math.max(15*MINUTE, Math.min(maxSpan, widthOf(base)*scale));
  const start = atFraction(base, from) - span*to;
  return { start, end: start+span };
}

export function translateRange(base: TimeRange, fraction: number): TimeRange {
  const dx = widthOf(base)*fraction;
  return { start: base.start+dx, end: base.end+dx };
}

type Point = { x: number; y: number };
type GestureOptions = {
  range: TimeRange; fit: TimeRange; onView: (r: TimeRange) => void;
  onHover?: (t: number | null) => void; onPick?: (t: number) => void;
  insetLeft?: number; insetRight?: number;
};

// Attach only to a plot. The page outside the plot retains native scrolling and zoom.
export function bindTimeGestures(el: HTMLElement, options: () => GestureOptions) {
  const points = new Map<number, Point>();
  let origin: Point[] = [];
  let initial = options().range, live = initial, lastOptionsRange = initial;
  let moved = false, suppressClick = false, frame = 0;
  const current = () => {
    const prop = options().range;
    if (prop.start !== lastOptionsRange.start || prop.end !== lastOptionsRange.end) {
      lastOptionsRange = prop;
      if (!frame && !points.size) live = prop;
    }
    return live;
  };
  const position = (x: number) => {
    const { insetLeft = 0, insetRight = 0 } = options();
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x-rect.left-insetLeft)/Math.max(1,rect.width-insetLeft-insetRight)));
  };
  const flush = () => { frame=0; options().onView(live); };
  const publish = (r: TimeRange) => {
    live = r;
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const point = (e: PointerEvent) => ({ x:e.clientX, y:e.clientY });
  const rebase = () => { initial = live; origin = [...points.values()]; };
  const down = (e: PointerEvent) => {
    if (e.button!==0 || points.size>=2) return;
    current();
    if (!points.size) { moved=false; suppressClick=false; }
    points.set(e.pointerId,point(e));
    if (points.size===2) { moved=true; options().onHover?.(null); }
    el.setPointerCapture?.(e.pointerId);
    rebase();
  };
  const move = (e: PointerEvent) => {
    if (!points.has(e.pointerId)) {
      if (!points.size && e.pointerType!=="touch") options().onHover?.(atFraction(current(),position(e.clientX)));
      return;
    }
    points.set(e.pointerId, point(e));
    const [a,b] = [...points.values()], [a0,b0] = origin;
    if (b && b0) {
      const oldDistance=Math.hypot(b0.x-a0.x,b0.y-a0.y), distance=Math.hypot(b.x-a.x,b.y-a.y);
      if (distance<4 || oldDistance<4) return;
      publish(transformRange(initial,oldDistance/distance,position((a0.x+b0.x)/2),position((a.x+b.x)/2),options().fit));
    } else {
      if (!moved && Math.hypot(a.x-a0.x,a.y-a0.y)<5) return;
      moved=true;
      options().onHover?.(null);
      publish(translateRange(initial,position(a0.x)-position(a.x)));
    }
  };
  const end = (e: PointerEvent) => {
    if (!points.delete(e.pointerId)) return;
    suppressClick=moved || e.type!=="pointerup";
    if (points.size) rebase();
  };
  const click = (e: MouseEvent) => {
    if (suppressClick) { suppressClick=false; return; }
    options().onPick?.(atFraction(current(),position(e.clientX)));
  };
  const leave = () => { if (!points.size) options().onHover?.(null); };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    options().onHover?.(null);
    const factor = e.deltaMode===1 ? 16 : e.deltaMode===2 ? el.clientHeight : 1;
    const delta = Math.max(-400,Math.min(400,e.deltaY*factor));
    const base = current();
    publish(Math.abs(e.deltaX)>Math.abs(e.deltaY) ? translateRange(base,e.deltaX*factor/Math.max(1,el.clientWidth))
      : transformRange(base, Math.exp(delta*0.0025), position(e.clientX), undefined, options().fit));
  };
  el.addEventListener("pointerdown",down);
  el.addEventListener("pointermove",move);
  el.addEventListener("pointerup",end);
  el.addEventListener("pointercancel",end);
  el.addEventListener("lostpointercapture",end);
  el.addEventListener("pointerleave",leave);
  el.addEventListener("click",click);
  el.addEventListener("wheel",wheel,{passive:false});
  return () => {
    cancelAnimationFrame(frame);
    el.removeEventListener("pointerdown",down);
    el.removeEventListener("pointermove",move);
    el.removeEventListener("pointerup",end);
    el.removeEventListener("pointercancel",end);
    el.removeEventListener("lostpointercapture",end);
    el.removeEventListener("pointerleave",leave);
    el.removeEventListener("click",click);
    el.removeEventListener("wheel",wheel);
  };
}
