/** Small typed event bus. */
type Fn = (...a: unknown[]) => void;
export class Emitter<T extends { [K in keyof T]: unknown[] }> {
  private map = new Map<keyof T, Set<Fn>>();
  on<K extends keyof T>(k: K, f: (...a: T[K]) => void): () => void {
    let s = this.map.get(k);
    if (!s) this.map.set(k, (s = new Set()));
    const g = f as unknown as Fn;
    s.add(g);
    return () => {
      s.delete(g);
    };
  }
  emit<K extends keyof T>(k: K, ...a: T[K]) {
    const s = this.map.get(k);
    if (s) for (const f of [...s]) f(...a);
  }
  clear() {
    this.map.clear();
  }
}
