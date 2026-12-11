import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { SAMPLE_GIFS } from '../../src/config/site';
import { decodeGifBuffer } from '../../src/lib/gif/decoder';
import { isValidGifBytes } from '../../src/lib/gif/format';
import { exportZip } from '../../src/lib/gif/zipExporter';

describe('GIF samples', () => {
  it.each(SAMPLE_GIFS)('decodes $name as full-canvas RGBA', (sample) => {
    const path = new URL(`../../public${sample.path}`, import.meta.url);
    const bytes = Uint8Array.from(readFileSync(path));
    expect(isValidGifBytes(bytes)).toBe(true);
    const { metadata, frames } = decodeGifBuffer(bytes.buffer);
    const { width, height, frameCount, hasTransparency } = sample;
    expect(metadata).toMatchObject({ width, height, frameCount, hasTransparency, fileSizeBytes: bytes.length });
    expect(metadata.totalDurationMs).toBeGreaterThan(0);
    expect(metadata.averageFps).toBeGreaterThan(0);
    expect(metadata.frameDelaysMs).toHaveLength(frameCount);
    expect(frames).toHaveLength(frameCount);
    for (const frame of frames) {
      expect(frame.delayMs).toBeGreaterThan(0);
      expect(frame.rgba).toHaveLength(width * height * 4);
      expect(frame.rgba.some((byte, index) => index % 4 === 3 && byte === 255)).toBe(true);
      expect(frame.rgba.some((byte, index) => index % 4 === 3 && byte === 0)).toBe(hasTransparency);
    }
    expect(frames[0].rgba).not.toEqual(frames[frames.length - 1].rgba);
  });

  it('accepts both magic versions and honors view boundaries', () => {
    const bytes = new TextEncoder().encode('xGIF87ay');
    expect(isValidGifBytes(bytes.subarray(1, 7))).toBe(true);
    expect(isValidGifBytes(new TextEncoder().encode('GIF89a').buffer)).toBe(true);
    expect(isValidGifBytes(bytes)).toBe(false);
    expect(isValidGifBytes(bytes.subarray(1, 6))).toBe(false);
    expect(() => decodeGifBuffer(bytes.buffer)).toThrow('valid GIF header');
  });

  it('retains pixels through transparent patches and applies disposal 2 and 3 to partial frames', () => {
    function patch(x: number, paletteIndex: number, disposal: number, delay: number) {
      // Codes 4 (clear), paletteIndex, 5 (stop), packed with a 3-bit width.
      const codes = 4 | (paletteIndex << 3) | (5 << 6);
      return [
        0x21, 0xf9, 4, disposal << 2 | 1, delay, 0, 0, 0,
        0x2c, x, 0, 0, 0, 1, 0, 1, 0, 0,
        2, 2, codes & 255, codes >> 8, 0,
      ];
    }
    const bytes = Uint8Array.of(
      71, 73, 70, 56, 57, 97, 3, 0, 1, 0, 0x81, 0, 0,
      0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255,
      ...patch(0, 1, 1, 0),
      ...patch(1, 2, 3, 1),
      ...patch(0, 0, 1, 2),
      ...patch(0, 3, 2, 3),
      ...patch(2, 2, 0, 4),
      0x3b,
    );
    const { frames, metadata } = decodeGifBuffer(bytes.buffer);
    const transparent = [0, 0, 0, 0];
    const red = [255, 0, 0, 255];
    const green = [0, 255, 0, 255];
    const blue = [0, 0, 255, 255];
    expect(frames.map(({ rgba }) => Array.from(rgba))).toEqual([
      [...red, ...transparent, ...transparent],
      [...red, ...green, ...transparent],
      [...red, ...transparent, ...transparent],
      [...blue, ...transparent, ...transparent],
      [...transparent, ...transparent, ...green],
    ]);
    expect(frames.map(({ rawDelayMs }) => rawDelayMs)).toEqual([0, 10, 20, 30, 40]);
    expect(metadata.frameDelaysMs).toEqual([100, 100, 20, 30, 40]);
  });

  it('packages multiple frame downloads into a ZIP blob', async () => {
    const entries = [
      { name: 'frame-01.png', data: Uint8Array.of(1, 2) },
      { name: 'frame-02.png', data: Uint8Array.of(3, 4) },
    ];
    const zip = exportZip(entries);
    expect(zip.type).toBe('application/zip');
    expect(unzipSync(new Uint8Array(await zip.arrayBuffer()))).toEqual(
      Object.fromEntries(entries.map(({ name, data }) => [name, data])),
    );
  });
});
