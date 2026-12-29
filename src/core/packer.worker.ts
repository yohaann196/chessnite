import { packAll, weight, type Kind } from './blocks';

/** Which picture to load, whether it holds colours, and how to pack it. `room` is memory of an earlier answer to use again. */
export interface Order {
  url: string;
  srgb: boolean;
  kind: Kind;
  room?: ArrayBuffer;
}
export type Answer = { blocks: ArrayBuffer } | { error: string };

/** Runs on a thread of its own. Loading, unpacking, shrinking and packing a picture takes an eighth of a second, which nobody notices here. */
onmessage = async ({ data: { url, srgb, kind, room } }: MessageEvent<Order>) => {
  const answer = (a: Answer, transfer: Transferable[] = []) => postMessage(a, { transfer });
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
      s = b.width,
      g = new OffscreenCanvas(s, s).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(b, 0, 0);
    b.close();
    const blocks = room ?? new ArrayBuffer(weight(s));
    packAll(new Uint8Array(g.getImageData(0, 0, s, s).data.buffer), s, srgb, kind, new Uint32Array(blocks));
    answer({ blocks }, [blocks]);
  } catch (e) {
    answer({ error: String(e) });
  }
};
