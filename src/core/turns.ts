/*
 * A long job is written as a generator that says `yield` wherever it can be interrupted. `inTurns` works through it in
 * small portions, so that the page answers clicks in between; `atOnce` goes straight through.
 */
type Job<T> = Generator<void, T, void>;

const pipe = typeof window === 'undefined' ? null : new MessageChannel(),
  waiting: (() => void)[] = [];
if (pipe) pipe.port1.onmessage = () => waiting.shift()?.();

/** Lets the browser see to whatever else is waiting. Unlike a timer, this is not held back in a hidden tab. */
export const breathe = () =>
  new Promise<void>((done) => {
    if (!pipe) setTimeout(done, 0);
    else {
      waiting.push(done);
      pipe.port2.postMessage(0);
    }
  });

export async function inTurns<T>(job: Job<T>, ms = 12): Promise<T> {
  for (let t = performance.now(); ;) {
    const r = job.next();
    if (r.done) return r.value;
    if (performance.now() - t < ms) continue;
    await breathe();
    t = performance.now();
  }
}

export function atOnce<T>(job: Job<T>): T {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
