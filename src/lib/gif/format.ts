const SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
const ONE_DECIMAL = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${ONE_DECIMAL.format(value)} ${SIZE_UNITS[unit]}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ONE_DECIMAL.format(ms)} ms`;
  const seconds = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  return `${seconds.format(ms / 1000)} s`;
}

export function formatReduction(originalBytes: number, outputBytes: number): string {
  if (originalBytes <= 0) return '0%';
  return `${ONE_DECIMAL.format(100 * (1 - outputBytes / originalBytes))}%`;
}

export function buildOutputFilename(inputName: string, suffix = 'optimized', extension = 'gif'): string {
  const basename = inputName.split(/[/\\]/).pop() ?? '';
  const stem = basename.replace(/\.[^.]+$/, '').trim() || 'animation';
  return `${stem}${suffix ? `-${suffix}` : ''}.${extension.replace(/^\./, '')}`;
}

export function isValidGifBytes(input: ArrayBuffer | ArrayBufferView): boolean {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input);
  return bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 56
    && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97;
}
