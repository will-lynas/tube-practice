const publisher = 'https://content.tfl.gov.uk/standard-tube-map.pdf';
const sha256 = '5c6f71e2ef8dbc391a683044762de5b9618f306f05afc9dfbaf3ddcf240e0117';
const cacheName = 'tube-trainer:source-document:v1';
const cacheBudgetMs = 150;
const bootBudgetMs = 4_000;
const maxBytes = 1_048_576; // The pinned source is about 545 KB; bound changed or invalid responses too.

export function sourceDocumentEnabled(url: Location): boolean {
  if (typeof globalThis.crypto?.subtle?.digest !== 'function') return false;
  const loopback = (url.protocol === 'https:' || url.protocol === 'http:') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (loopback && url.hash === '#map') return true;
  if (!loopback && url.origin !== 'https://tube.lynas.dev') return false;
  // The public site defaults to the pinned edition. Older study links still
  // work, but a fragment can never supply an arbitrary fetch destination.
  const selected = new URLSearchParams(url.hash.slice(1)).get('pdf');
  return selected === null ? !loopback : selected === publisher;
}

async function verifiedBytes(response: Response | undefined): Promise<ArrayBuffer | undefined> {
  if (!response?.ok || !response.body) return undefined;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.buffer));
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') === sha256 ? bytes.buffer : undefined;
}

async function cachedBytes(): Promise<ArrayBuffer | undefined> {
  try { return await verifiedBytes(await globalThis.caches?.match(publisher, { cacheName })); }
  catch { return undefined; }
}

async function remember(response: Response): Promise<void> {
  try { await (await globalThis.caches?.open(cacheName))?.put(publisher, response); }
  catch { /* Private browsing, quota and storage permissions never affect practice. */ }
}

async function beforeDeadline<T>(work: Promise<T>, ms: number, onTimeout?: () => void): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<undefined>(resolve => {
    timer = setTimeout(() => { onTimeout?.(); resolve(undefined); }, ms);
  });
  try { return await Promise.race([work, expired]); }
  finally { clearTimeout(timer); }
}

async function readSource<T>(read: (bytes: ArrayBuffer) => Promise<T>, signal: AbortSignal) {
  const cached = await beforeDeadline(cachedBytes(), cacheBudgetMs);
  if (signal.aborted) return undefined;
  if (cached) return { parsed: await read(cached) };
  const response = await fetch(publisher, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal,
  });
  const bytes = await verifiedBytes(response);
  if (!bytes || signal.aborted) return undefined;
  // The reader can transfer/detach the buffer when it starts a worker.
  const archive = new Response(bytes, { headers: { 'Content-Type': 'application/pdf' } });
  return { parsed: await read(bytes), archive };
}

export async function loadSourceDocument<T>(read: (bytes: ArrayBuffer) => Promise<T>): Promise<T | undefined> {
  try {
    const controller = new AbortController();
    try {
      const result = await beforeDeadline(readSource(read, controller.signal), bootBudgetMs, () => controller.abort());
      if (result?.archive) void remember(result.archive);
      return result?.parsed;
    } finally { controller.abort(); }
  } catch {
    return undefined;
  }
}
