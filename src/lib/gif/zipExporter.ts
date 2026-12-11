import { zipSync, type Zippable } from 'fflate';
import { frameRgbaToPngBlob } from './decoder';
import type { DecodedGif } from './types';

export function exportZip(entries: readonly { name: string; data: Uint8Array }[]): Blob {
  const files: Zippable = Object.fromEntries(entries.map(({ name, data }) => [name, data]));
  const archive = zipSync(files);
  return new Blob([new Uint8Array(archive)], { type: 'application/zip' });
}

export async function createFramesZipBlob(
  gif: DecodedGif,
  onProgress?: (completed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const { width, height } = gif.metadata;
  const count = gif.frames.length;
  const digits = Math.max(3, String(count).length);
  const entries = [];
  for (const [index, { rgba }] of gif.frames.entries()) {
    signal?.throwIfAborted();
    const png = await frameRgbaToPngBlob(rgba, width, height);
    const name = `frame-${String(index + 1).padStart(digits, '0')}.png`;
    entries.push({ name, data: new Uint8Array(await png.arrayBuffer()) });
    signal?.throwIfAborted();
    onProgress?.(index + 1, count);
  }
  return exportZip(entries);
}
