/** Fetches a packed file; also for other threads, which have no use for three.js. */
export async function fetchPacked(url: string, built: boolean): Promise<ArrayBuffer> {
  const r = await fetch(url + (built ? '.json' : ''));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return gunzip(built ? bytes(((await r.json()) as { gzip: string }).gzip) : await r.arrayBuffer());
}
async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // not packed, or the server already unpacked it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function bytes(base64: string): ArrayBuffer {
  const quick = (Uint8Array as unknown as { fromBase64?(s: string): Uint8Array<ArrayBuffer> }).fromBase64;
  if (quick) return quick.call(Uint8Array, base64).buffer;
  const s = atob(base64),
    out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}
