import { zipSync, type Zippable } from 'fflate';

export function exportZip(entries: readonly { name: string; data: Uint8Array }[]): Blob {
  const files: Zippable = Object.fromEntries(entries.map(({ name, data }) => [name, data]));
  const archive = zipSync(files);
  return new Blob([new Uint8Array(archive)], { type: 'application/zip' });
}
