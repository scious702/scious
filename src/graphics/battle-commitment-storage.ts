// Storage-only envelope. The decoded battle/session payload stays unchanged.
const GZIP_PREFIX = 'regional-control-graphics-battle-gzip-v1:';
const SAVE_GZIP_PREFIX = 'regional-control-graphics-save-gzip-v1:';

async function writePayload(storage: Pick<Storage, 'setItem'>, key: string, payload: string, prefix: string): Promise<void> {
  try {
    storage.setItem(key, payload);
    return;
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
  }
  const stream = new Blob([payload]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  // setItem is atomic: failure preserves both the previous commitment and manual save.
  storage.setItem(key, prefix + btoa(binary));
}

async function readPayload(storage: Pick<Storage, 'getItem'>, key: string, prefix: string): Promise<string | null> {
  const raw = storage.getItem(key);
  if (!raw || !raw.startsWith(prefix)) return raw;
  const bytes = Uint8Array.from(atob(raw.slice(prefix.length)), char => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export const writeBattleCommitment = (storage: Pick<Storage, 'setItem'>, key: string, payload: string): Promise<void> => writePayload(storage, key, payload, GZIP_PREFIX);
export const readBattleCommitment = (storage: Pick<Storage, 'getItem'>, key: string): Promise<string | null> => readPayload(storage, key, GZIP_PREFIX);
export const writeGraphicsSave = (storage: Pick<Storage, 'setItem'>, key: string, payload: string): Promise<void> => writePayload(storage, key, payload, SAVE_GZIP_PREFIX);
export const readGraphicsSave = (storage: Pick<Storage, 'getItem'>, key: string): Promise<string | null> => readPayload(storage, key, SAVE_GZIP_PREFIX);
