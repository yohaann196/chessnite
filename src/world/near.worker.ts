import { fetchPacked } from '../core/bin';
import { unpackNear, type NearShapes } from './near';

export interface NearOrder {
  url: string;
  built: boolean;
  base: number;
}
export type NearAnswer = NearShapes | { error: string };

/** A thread that fetches and unpacks the finest shapes, once. */
const here = self as unknown as {
  onmessage: ((e: MessageEvent<NearOrder>) => void) | null;
  postMessage(m: NearAnswer, give?: Transferable[]): void;
};
here.onmessage = ({ data: o }) => {
  void (async () => {
    try {
      const s = await unpackNear(await fetchPacked(o.url, o.built), o.base);
      here.postMessage(s, [s.index.buffer, ...Object.values(s.attributes).map((a) => a.buffer)]);
    } catch (e) {
      here.postMessage({ error: String(e) });
    }
  })();
};
