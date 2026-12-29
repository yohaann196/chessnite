/** The browser gives no WebGL 2, and what it says about that. */
export class NoWebGL extends Error {
  constructor(
    readonly reason: string,
    /** it was there before, so it is not the settings */ readonly blocked: boolean,
  ) {
    super(`No WebGL 2: ${reason || 'the browser gives no reason'}`);
  }
}
const KEY = 'grid-north.webgl',
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Asks for WebGL 2, more than once: after a crash the browser's graphics process needs a moment to come back, and some
 * laptops refuse their fast graphics card but would give the other one. All attempts lead to the same picture.
 */
export async function openContext(canvas: HTMLCanvasElement, pauses = [0, 0, 400, 1200, 2500]): Promise<WebGL2RenderingContext> {
  let reason = '';
  const hear = (e: Event) => {
    e.preventDefault();
    reason = (e as WebGLContextEvent).statusMessage || reason;
  };
  canvas.addEventListener('webglcontextcreationerror', hear);
  try {
    for (const [i, ms] of pauses.entries()) {
      if (ms) await wait(ms);
      const c = canvas.getContext('webgl2', {
        alpha: true,
        depth: true,
        stencil: false,
        antialias: false,
        premultipliedAlpha: true,
        powerPreference: i % 2 ? 'default' : 'high-performance',
        failIfMajorPerformanceCaveat: false,
      }) as WebGL2RenderingContext | null;
      if (c && !c.isContextLost()) {
        remember('there');
        return c;
      }
    }
  } finally {
    canvas.removeEventListener('webglcontextcreationerror', hear);
  }
  throw new NoWebGL(reason, /block|crash|lost|reset/i.test(reason) || before() === 'there');
}
function remember(v: string) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // private window
  }
}
function before() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
/** The graphics card let go of the page before the game began: a fresh page usually works. Once only; true if it is on its way. */
export function startAfresh(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 120000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}
