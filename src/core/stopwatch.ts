const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * How long the graphics card is busy with a picture, where the browser tells. Chrome does. Waiting for a card to say that
 * it is done does not work instead: Safari and Firefox look once per picture, so every answer is one of theirs.
 */
export class Stopwatch {
  private ms: number | null = null;
  private own: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private at = -1e9;
  private open = false;
  private waiting = false;
  constructor(private c: WebGL2RenderingContext) {
    this.own = c.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  /** Whether the browser tells. */
  get tells() {
    return !!this.own;
  }
  /** Before a picture. Leaves most of them alone: one every so many milliseconds is enough. */
  start(every = 120) {
    const now = performance.now();
    if (!this.own || this.waiting || now - this.at < every) return;
    this.at = now;
    this.query = this.c.createQuery();
    if (!this.query) return;
    this.open = this.waiting = true;
    this.c.beginQuery(this.own.TIME_ELAPSED_EXT, this.query);
  }
  /** After it. */
  stop() {
    if (!this.open) return;
    this.open = false;
    this.c.endQuery(this.own!.TIME_ELAPSED_EXT);
    void this.ask(this.query!);
  }
  private async ask(q: WebGLQuery) {
    const { c } = this;
    for (let i = 0; i < 100; i++) {
      await pause(4);
      if (!c.getQueryParameter(q, c.QUERY_RESULT_AVAILABLE)) continue;
      const ms = c.getQueryParameter(q, c.QUERY_RESULT) / 1e6;
      // the card may have been put to sleep in between, and a picture that took no time was none
      if (!c.getParameter(this.own!.GPU_DISJOINT_EXT) && ms > 0.05) this.ms = ms;
      break;
    }
    c.deleteQuery(q);
    this.waiting = false;
  }
  /** Milliseconds for the last picture that was timed, once; null if there is nothing new. */
  take() {
    const { ms } = this;
    this.ms = null;
    return ms;
  }
  /** Draws a picture and says how long the card was busy with it, or null if there is no way to tell. */
  async time(draw: () => void) {
    for (let i = 0; this.waiting && i < 200; i++) await pause(2);
    this.take();
    this.start(0);
    draw();
    for (let i = 0; this.waiting && i < 200; i++) await pause(2);
    return this.take();
  }
}
