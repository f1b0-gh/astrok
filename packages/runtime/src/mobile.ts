// DOM utilities for interactive islands. Importing the module has no browser side effects.
export interface SurfaceOptions {
  aspect: number;
  signal: AbortSignal;
  changed?(scale: number): void;
}
type Point = { x: number; y: number };
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The first child is the drawing. Keep a normalized center through layout changes. */
export function createZoomableSurface(
  frame: HTMLElement,
  { aspect, signal, changed }: SurfaceOptions,
) {
  const child = frame.firstElementChild;
  if (
    !(child instanceof HTMLElement || child instanceof SVGElement) ||
    !(aspect > 0) ||
    !Number.isFinite(aspect)
  )
    throw new Error('Expected a drawing and a positive aspect ratio');
  const drawing = child;
  const pointers = new Map<number, Point>();
  let scale = 1,
    cx = 0.5,
    cy = 0.5,
    width = 0,
    height = 0,
    x = 0,
    y = 0;
  let suppress = false;
  function paint() {
    const w = frame.clientWidth,
      h = frame.clientHeight;
    width = Math.min(w, h * aspect) * scale;
    height = width / aspect;
    const origin = (size: number, span: number, center: number) =>
      span <= size ? (size - span) / 2 : clamp(size / 2 - center * span, size - span, 0);
    x = origin(w, width, cx);
    y = origin(h, height, cy);
    Object.assign(drawing.style, {
      position: 'absolute',
      width: width + 'px',
      height: height + 'px',
      left: x + 'px',
      top: y + 'px',
    });
    frame.dataset.zoom = scale.toFixed(2);
    changed?.(scale);
  }
  function transform(from: Point, to: Point, next: number) {
    if (!width || !height) return;
    const ratio = clamp(next, 1, 4) / scale;
    scale *= ratio;
    const center = (size: number, span: number, origin: number, a: number, b: number) => {
      const nextSpan = span * ratio;
      if (nextSpan <= size) return 0.5;
      const edge = size / 2 / nextSpan;
      return clamp((a - origin) / span + (size / 2 - b) / nextSpan, edge, 1 - edge);
    };
    cx = center(frame.clientWidth, width, x, from.x, to.x);
    cy = center(frame.clientHeight, height, y, from.y, to.y);
    paint();
  }
  function zoom(next: number) {
    const center = { x: frame.clientWidth / 2, y: frame.clientHeight / 2 };
    transform(center, center, next);
  }
  function centerOn(element: Element) {
    if (scale === 1 || !width || !height) return;
    const box = element.getBoundingClientRect(),
      bounds = drawing.getBoundingClientRect();
    cx = (box.left + box.width / 2 - bounds.left) / width;
    cy = (box.top + box.height / 2 - bounds.top) / height;
    paint();
  }
  const point = (e: PointerEvent) => {
    const rect = frame.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  function gesture() {
    const [a, b] = pointers.values();
    if (!a) throw Error('Missing pointer');
    return b
      ? { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, span: distance(a, b) }
      : { center: a, span: 0 };
  }
  frame.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      suppress = pointers.size > 0;
      pointers.set(e.pointerId, point(e));
      // Capture on the original target so a single tap still activates a nested control.
      if (
        e.target instanceof Element &&
        frame.hasPointerCapture(e.pointerId) === false &&
        e.target.hasPointerCapture(e.pointerId) === false &&
        e.isTrusted
      )
        e.target.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  frame.addEventListener(
    'pointermove',
    (e) => {
      const prior = pointers.get(e.pointerId);
      if (!prior) return;
      const pos = point(e);
      if (!suppress && distance(prior, pos) < 6) return;
      suppress = true;
      const before = gesture();
      pointers.set(e.pointerId, pos);
      const after = gesture();
      transform(
        before.center,
        after.center,
        before.span ? (scale * after.span) / before.span : scale,
      );
    },
    { signal },
  );
  function finish(e: PointerEvent) {
    const start = pointers.get(e.pointerId);
    if (!start) return;
    if (e.type !== 'pointerup' || distance(start, point(e)) >= 6) suppress = true;
    pointers.delete(e.pointerId);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    frame.addEventListener(name, finish, { signal });
  frame.addEventListener(
    'click',
    (e) => {
      if (suppress && e.detail > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { signal, capture: true },
  );
  frame.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const step: Record<string, [number, number]> = {
        ArrowLeft: [50, 0],
        ArrowRight: [-50, 0],
        ArrowUp: [0, 50],
        ArrowDown: [0, -50],
      };
      const delta = step[e.key];
      if (e.key === '+' || e.key === '=') zoom(scale + 0.5);
      else if (e.key === '-') zoom(scale - 0.5);
      else if (e.key === '0') zoom(1);
      else if (delta && e.target === frame)
        transform({ x: 0, y: 0 }, { x: delta[0], y: delta[1] }, scale);
      else return;
      e.preventDefault();
    },
    { signal },
  );
  const resize = new ResizeObserver(paint);
  resize.observe(frame);
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect();
      pointers.clear();
    },
    { once: true },
  );
  paint();
  return {
    zoom,
    centerOn,
    get scale() {
      return scale;
    },
  };
}

/** Application-specific reconciliation owns authorization and deciding which drafts are valid. */
export function createAppLifecycle(options: {
  signal: AbortSignal;
  suspend?(): void;
  resume(): void;
  offline(): void;
}) {
  const { signal } = options;
  let suspended = false;
  const suspend = () => {
    if (!suspended) options.suspend?.();
    suspended = true;
  };
  const resume = () => {
    if (!suspended || document.hidden) return;
    if (!navigator.onLine) {
      options.offline();
      return;
    }
    suspended = false;
    options.resume();
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? suspend() : resume()), {
    signal,
  });
  window.addEventListener('pagehide', suspend, { signal });
  window.addEventListener('pageshow', resume, { signal });
  window.addEventListener(
    'offline',
    () => {
      suspend();
      options.offline();
    },
    { signal },
  );
  window.addEventListener('online', resume, { signal });
  if (!navigator.onLine) {
    suspend();
    options.offline();
  }
}

/** Set the usable screen height on the app shell without resizing during browser magnification. */
export function bindAppShell(shell: HTMLElement, signal: AbortSignal) {
  const viewport = window.visualViewport;
  const adjust = () => {
    if (!viewport || Math.abs(viewport.scale - 1) > 0.01) return;
    shell.style.setProperty('--app-height', viewport.height + 'px');
    shell.style.setProperty('--app-top', viewport.offsetTop + 'px');
  };
  viewport?.addEventListener('resize', adjust, { signal });
  viewport?.addEventListener('scroll', adjust, { signal });
  adjust();
}

/** The trigger stays visible when collapsed. CSS can keep the panel open on wide screens. */
export function bindBottomSheet(
  trigger: HTMLButtonElement,
  sheet: HTMLElement,
  signal: AbortSignal,
) {
  const expand = (open: boolean) => {
    trigger.setAttribute('aria-expanded', String(open));
    sheet.dataset.expanded = String(open);
    if (!open) trigger.focus({ preventScroll: true });
  };
  trigger.addEventListener('click', () => expand(sheet.dataset.expanded !== 'true'), { signal });
  sheet.addEventListener(
    'keydown',
    (e) => {
      if (
        e.key === 'Escape' &&
        sheet.dataset.expanded === 'true' &&
        trigger.getClientRects().length
      ) {
        e.preventDefault();
        expand(false);
      }
    },
    { signal },
  );
  return expand;
}

/** Preserve the actual pointer opener too, including on browsers where tapping doesn't focus. */
export function openKnowledge(dialog: HTMLDialogElement, opener: HTMLElement) {
  const parents: [HTMLElement, number, number][] = [];
  for (let el = opener.parentElement; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
      parents.push([el, el.scrollTop, el.scrollLeft]);
  }
  dialog.addEventListener(
    'close',
    () => {
      if (!opener.isConnected) return;
      opener.focus({ preventScroll: true });
      for (const [el, top, left] of parents) el.scrollTo(left, top);
    },
    { once: true },
  );
  dialog.showModal();
  dialog.scrollTop = 0;
}

export type ConnectionState = 'offline' | 'uncertain' | 'conflict' | 'checking' | 'ready';
export function connectionStatus(state: ConnectionState) {
  return {
    offline: 'Offline. Reading only. Reconnect to make changes.',
    uncertain: 'Reply lost. Retry to recover the original receipt.',
    conflict: 'The revision or access changed. Review the current state.',
    checking: 'Checking for changes…',
    ready: '',
  }[state];
}

/** No request until the first non-empty search. A failed fetch leaves ordinary links usable. */
export function bindKnowledgeSearch<T>(
  input: HTMLInputElement,
  load: () => Promise<T>,
  update: (data: T, query: string) => void,
  reset: (failed: boolean) => void,
  signal: AbortSignal,
) {
  let index: Promise<T> | undefined;
  input.addEventListener(
    'input',
    async () => {
      const query = input.value.trim();
      if (!query) {
        reset(false);
        return;
      }
      try {
        index ??= load();
        const data = await index;
        if (!signal.aborted && input.value.trim() === query) update(data, query);
      } catch {
        index = undefined;
        if (!signal.aborted && input.value.trim() === query) reset(true);
      }
    },
    { signal },
  );
}
