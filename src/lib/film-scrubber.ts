import { decodeWindow, loadOrder, nearestFrame } from "./film-frames";

interface FilmOptions {
  canvas: HTMLCanvasElement;
  /** The tall section whose scroll position is the playhead. */
  section: HTMLElement;
  count: number;
  src: (i: number) => string;
  /** 1 fetches every frame; 4 fetches every fourth, for data saver and slow links. */
  step: number;
  ahead: number;
  behind: number;
}

const FETCHES = 6;
const DECODES = 3;
/** How quickly the picture catches up with the scroll: about 95% within a fifth of a second. */
const CATCH_UP = 15;

/**
 * Plays JPEG frames on a canvas by scroll position. Frames are kept as compressed files and decoded off the
 * main thread, a few around the playhead at a time. It draws only when the picture changes, and nothing runs
 * while the section is off screen.
 */
export function createFilm({ canvas, section, count, src, step, ahead, behind }: FilmOptions) {
  const ctx = canvas.getContext("2d", { alpha: false });
  const files = new Map<number, Blob>();
  const bitmaps = new Map<number, ImageBitmap>();
  const decoding = new Set<number>();
  const queue = loadOrder(count, step);
  const abort = new AbortController();
  let playhead = -1;
  let direction: 1 | -1 = 1;
  let drawn = "";
  let raf = 0;
  let last = 0;
  let onScreen = false;
  let disposed = false;

  const target = () => {
    const rect = section.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    return span <= 0 ? 0 : Math.max(0, Math.min(1, -rect.top / span)) * (count - 1);
  };

  function wake() {
    if (raf || disposed || !onScreen) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    raf = 0;
    const goal = target();
    const gap = goal - playhead;
    if (playhead < 0 || Math.abs(gap) < 0.02) playhead = goal;
    else {
      direction = gap > 0 ? 1 : -1;
      playhead += gap * (1 - Math.exp((-CATCH_UP * Math.max(0, now - last)) / 1000));
    }
    last = now;
    decode();
    draw();
    if (playhead !== goal) raf = requestAnimationFrame(tick);
  }

  function decode() {
    const center = Math.round(playhead);
    const wanted = new Set(decodeWindow(center, direction, count, ahead, behind).map((i) => nearestFrame(i, count, (k) => files.has(k))));
    // The closest frame already decoded stays until a better one arrives, so the film never blanks.
    const shown = nearestFrame(center, count, (k) => bitmaps.has(k));
    for (const [i, bitmap] of bitmaps) {
      if (wanted.has(i) || i === shown) continue;
      bitmaps.delete(i);
      bitmap.close();
    }
    for (const i of wanted) {
      if (decoding.size >= DECODES) return;
      const file = files.get(i);
      if (!file || bitmaps.has(i) || decoding.has(i)) continue;
      decoding.add(i);
      createImageBitmap(file)
        .then((bitmap) => {
          if (disposed) bitmap.close();
          else bitmaps.set(i, bitmap);
        })
        .catch(() => files.delete(i))
        .finally(() => {
          decoding.delete(i);
          wake();
        });
    }
  }

  function draw() {
    if (!ctx) return;
    const base = Math.floor(playhead);
    const first = nearestFrame(base, count, (k) => bitmaps.has(k));
    if (first < 0) return;
    // Between two frames, the next one is laid over at the playhead's fraction, so slow scrolls glide.
    const next = first === base ? bitmaps.get(base + 1) : undefined;
    const mix = next ? Math.round((playhead - base) * 16) / 16 : 0;
    const picture = `${first}:${mix}`;
    if (picture === drawn) return;
    drawn = picture;
    paint(bitmaps.get(first)!);
    if (next && mix) {
      ctx.globalAlpha = mix;
      paint(next);
      ctx.globalAlpha = 1;
    }
  }

  function paint(bitmap: ImageBitmap) {
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx!.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }

  async function fetchFrames() {
    for (let i = queue.shift(); i !== undefined && !disposed; i = queue.shift()) {
      try {
        const res = await fetch(src(i), { signal: abort.signal, priority: "low" });
        if (!res.ok) continue;
        files.set(i, await res.blob());
        wake();
      } catch {
        // A missing frame is covered by its neighbours.
      }
    }
  }

  // The frames are about screen size already, so extra pixels for dense screens would only cost time.
  const resize = new ResizeObserver(([entry]) => {
    canvas.width = Math.max(1, Math.round(entry.contentRect.width));
    canvas.height = Math.max(1, Math.round(entry.contentRect.height));
    drawn = "";
    if (playhead >= 0) draw(); // resizing clears the canvas
  });
  resize.observe(canvas);

  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  });
  visibility.observe(section);
  window.addEventListener("scroll", wake, { passive: true });
  for (let i = 0; i < FETCHES; i++) void fetchFrames();

  return () => {
    disposed = true;
    abort.abort();
    cancelAnimationFrame(raf);
    resize.disconnect();
    visibility.disconnect();
    window.removeEventListener("scroll", wake);
    bitmaps.forEach((bitmap) => bitmap.close());
    bitmaps.clear();
    files.clear();
  };
}
