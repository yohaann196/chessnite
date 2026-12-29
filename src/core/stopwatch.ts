import { breathe } from './turns';

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * How long the graphics card is busy with a picture. Many say so themselves; the others are watched until they are done,
 * which also counts what they still had to do before.
 */
export class Stopwatch {
  /** the last picture that was timed, in milliseconds; null as long as nothing is known */ ms: number | null = null;
  /** how many have been timed */ count = 0;
  private own: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private at = -1e9;
  private open = false;
  private waiting = false;
  constructor(private c: WebGL2RenderingContext) {
    this.own = c.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  /** Before a picture. Leaves most of them alone: one every so many milliseconds is enough. */
  start(every = 120) {
    const now = performance.now();
    if (this.waiting || now - this.at < every) return;
    this.at = now;
    this.open = this.waiting = true;
    if (!this.own) return;
    this.query = this.c.createQuery();
    if (this.query) this.c.beginQuery(this.own.TIME_ELAPSED_EXT, this.query);
  }
  /** After it. */
  stop() {
    if (!this.open) return;
    this.open = false;
    if (this.own) {
      if (this.query) this.c.endQuery(this.own.TIME_ELAPSED_EXT);
      void this.ask(this.own, this.query);
    } else void this.watch();
  }
  private async ask(own: NonNullable<Stopwatch['own']>, q: WebGLQuery | null) {
    const { c } = this;
    for (let i = 0; q && i < 100; i++) {
      await pause(4);
      if (!c.getQueryParameter(q, c.QUERY_RESULT_AVAILABLE)) continue;
      // the card may have been put to sleep or slowed down in between
      if (!c.getParameter(own.GPU_DISJOINT_EXT)) this.say(c.getQueryParameter(q, c.QUERY_RESULT) / 1e6);
      break;
    }
    c.deleteQuery(q);
    this.waiting = false;
  }
  private async watch() {
    const { c } = this,
      s = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0),
      t = performance.now();
    c.flush();
    while (s && performance.now() - t < 1000) {
      await breathe();
      if (c.clientWaitSync(s, 0, 0) === c.TIMEOUT_EXPIRED) continue;
      this.say(performance.now() - t);
      break;
    }
    c.deleteSync(s);
    this.waiting = false;
  }
  private say(ms: number) {
    // a picture that took no time was none
    if (!(ms > 0.05)) return;
    this.ms = ms;
    this.count++;
  }
  /** Draws a picture and says how long the card was busy with it, or 0 if there is no way to tell. */
  async time(draw: () => void) {
    for (let i = 0; this.waiting && i < 200; i++) await pause(2);
    const n = this.count;
    this.start(0);
    draw();
    for (let i = 0; this.waiting && i < 200; i++) await pause(2);
    return this.count > n ? this.ms! : 0;
  }
}
