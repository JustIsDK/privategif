import { mkdir, writeFile } from 'node:fs/promises';

const word = (value) => [value & 255, value >> 8];
const ascii = (value) => Buffer.from(value, 'ascii');

function encodeLzw(pixels, dictionaryLimit) {
  const clear = 256;
  const stop = 257;
  const dictionary = new Map();
  const bytes = [];
  let nextCode = 258;
  let decoderNextCode = 258;
  let width = 9;
  let hasPrevious = false;
  let bits = 0;
  let pending = 0;

  function emit(code) {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      bytes.push(pending & 255);
      pending >>>= 8;
      bits -= 8;
    }
    // The decoder adds a dictionary entry after every code except the first.
    if (code === clear) {
      decoderNextCode = 258;
      width = 9;
      hasPrevious = false;
    } else if (code !== stop) {
      if (hasPrevious && ++decoderNextCode === 1 << width && width < 12) width++;
      hasPrevious = true;
    }
  }

  emit(clear);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const suffix = pixels[i];
    const key = prefix * 256 + suffix;
    const code = dictionary.get(key);
    if (code !== undefined) {
      prefix = code;
      continue;
    }

    emit(prefix);
    if (nextCode < dictionaryLimit) dictionary.set(key, nextCode++);
    else {
      emit(clear);
      dictionary.clear();
      nextCode = 258;
    }
    prefix = suffix;
  }
  emit(prefix);
  emit(stop);
  if (bits) bytes.push(pending);
  return Buffer.from(bytes);
}

function encodeGif({ width, height, frames, palette, transparent, draw, dictionaryLimit = 4096, delay }) {
  const table = Buffer.alloc(768);
  palette.forEach((hex, i) => {
    table.writeUIntBE(Number.parseInt(hex, 16), i * 3, 3);
  });
  const parts = [
    ascii('GIF89a'),
    Buffer.from([...word(width), ...word(height), 0xf7, 0, 0]),
    table,
    Buffer.from([0x21, 0xff, 11]),
    ascii('NETSCAPE2.0'),
    Buffer.from([3, 1, 0, 0, 0]), // Infinite loop.
  ];
  for (let frame = 0; frame < frames; frame++) {
    const image = new Raster(width, height);
    draw(image, frame, frames);
    const encoded = encodeLzw(image.pixels, dictionaryLimit);
    parts.push(Buffer.from([
      0x21, 0xf9, 4, transparent ? 0x09 : 0x04,
      ...word(delay(frame)), 0, 0, // Transparent palette entry 0.
      0x2c, 0, 0, 0, 0, ...word(width), ...word(height), 0, 8,
    ]));
    for (let offset = 0; offset < encoded.length; offset += 255) {
      const block = encoded.subarray(offset, offset + 255);
      parts.push(Buffer.from([block.length]), block);
    }
    parts.push(Buffer.from([0]));
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

class Raster {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }

  paint(x, y, width, height, color, contains = () => true) {
    for (let py = Math.max(0, Math.floor(y)); py < Math.min(this.height, Math.ceil(y + height)); py++) {
      for (let px = Math.max(0, Math.floor(x)); px < Math.min(this.width, Math.ceil(x + width)); px++) {
        if (contains(px + 0.5, py + 0.5)) {
          this.pixels[py * this.width + px] = typeof color === 'function' ? color(px, py) : color;
        }
      }
    }
  }

  box(x, y, w, h, color, radius = 0) {
    this.paint(x, y, w, h, color, (px, py) => {
      const dx = Math.max(x + radius - px, 0, px - (x + w - radius));
      const dy = Math.max(y + radius - py, 0, py - (y + h - radius));
      return dx * dx + dy * dy <= radius * radius;
    });
  }

  ellipse(cx, cy, rx, ry, color) {
    this.paint(cx - rx, cy - ry, rx * 2, ry * 2, color,
      (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
  }

  polygon(points, color) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    this.paint(x, y, Math.max(...xs) - x, Math.max(...ys) - y, color, (px, py) => {
      let inside = false;
      let [ax, ay] = points.at(-1);
      for (const [bx, by] of points) {
        if ((ay > py) !== (by > py) && px < ax + (bx - ax) * (py - ay) / (by - ay)) inside = !inside;
        [ax, ay] = [bx, by];
      }
      return inside;
    });
  }
}

const TAU = Math.PI * 2;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function shade(first, length, tone, x, y) {
  const dither = BAYER[(y % 4) * 4 + x % 4] / 16;
  return first + Math.max(0, Math.min(length - 1, Math.floor(tone * (length - 1) + dither)));
}

function gradient(start, end, steps) {
  return Array.from({ length: steps }, (_, i) => {
    const a = Buffer.from(start, 'hex');
    const b = Buffer.from(end, 'hex');
    return Buffer.from(a.map((channel, j) => Math.round(channel + (b[j] - channel) * i / (steps - 1)))).toString('hex');
  });
}

const mascotPalette = [
  '000000', '25154b', 'fff7db', 'fbe568', 'ff6ea4', 'ae3973', 'ff9d57', '6a49cc',
  ...gradient('5534bb', 'd38dff', 40),
  ...gradient('f05a8b', 'ffe27a', 48),
];

function star(image, x, y, size, color) {
  image.polygon([[x, y - size], [x + size / 4, y - size / 4], [x + size, y],
    [x + size / 4, y + size / 4], [x, y + size], [x - size / 4, y + size / 4],
    [x - size, y], [x - size / 4, y - size / 4]], color);
}

function drawMascot(image, frame, count) {
  const phase = frame / count * TAU;
  const x = 128 + 7 * Math.sin(phase);
  const y = 125 - 13 * Math.cos(phase);
  const squash = 4 * Math.sin(phase);
  const foil = (px, py) => {
    const dx = (px - x) / 90;
    const dy = (py - y) / 90;
    return shade(8, 40, 0.66 - 0.24 * dx - 0.38 * dy + 0.13 * Math.sin(9 * dx + 5 * dy + phase), px, py);
  };
  const enamel = (px, py) => {
    const dx = (px - x) / 73;
    const dy = (py - y) / 74;
    const waves = Math.sin(10 * dx + 5 * dy + phase) * Math.cos(7 * dy - 4 * dx);
    return shade(48, 48, 0.51 - dy * 0.31 + dx * 0.21 + waves * 0.16, px, py);
  };

  image.ellipse(128, 225, 57 + squash * 2, 8, 1);
  image.ellipse(x, y, 88 + squash, 86 - squash, 1);
  image.ellipse(x, y - 1, 82 + squash, 80 - squash, foil);
  image.ellipse(x, y, 69 + squash, 68 - squash, 1);
  image.ellipse(x, y - 1, 65 + squash, 64 - squash, enamel);
  image.ellipse(x - 21, y - 7, 8, frame === 7 ? 2 : 12, 1);
  image.ellipse(x + 21, y - 7, 8, frame === 7 ? 2 : 12, 1);
  if (frame !== 7) {
    image.ellipse(x - 23, y - 11, 2.6, 3.2, 2);
    image.ellipse(x + 19, y - 11, 2.6, 3.2, 2);
  }
  image.ellipse(x - 37, y + 12, 10, 5, 4);
  image.ellipse(x + 37, y + 12, 10, 5, 4);
  image.ellipse(x, y + 17, 14, 11, 1);
  image.ellipse(x + 3, y + 22, 6, 4, 4);
  star(image, x - 49, y - 36, 9, 2);
  star(image, 36, 50 + 9 * Math.sin(phase), 10 + 3 * Math.cos(phase), 3);
  star(image, 218, 58 - 11 * Math.sin(phase), 11 - 4 * Math.cos(phase), 4);
  star(image, 219, 180 + 8 * Math.sin(phase), 7 + 2 * Math.cos(phase), 7);
  star(image, 36, 184 - 5 * Math.sin(phase), 7, 6);
}

const glyphs = {
  A:'0e111f1111', B:'1e111e111e', C:'0f1010100f', D:'1e1111111e', E:'1f101e101f',
  F:'1f101e1010', G:'0f1013110f', H:'11111f1111', I:'1f0404041f', J:'070202120c',
  K:'11121c1211', L:'101010101f', M:'111b151111', N:'1119151311', O:'0e1111110e',
  P:'1e111e1010', Q:'0e1111150b', R:'1e111e1211', S:'0f100e011e', T:'1f04040404',
  U:'111111110e', V:'1111110a04', W:'1111151b11', X:'110a040a11', Y:'110a040404',
  Z:'1f0204081f', '0':'0e1315110e', '1':'041404040e', '2':'0e1102041f', '3':'1e0106011e',
  '4':'12121f0202', '5':'1f101e011e', '6':'0e101e110e', '7':'1f01020408', '8':'0e110e110e',
  '9':'0e110f010e', '%':'1902040813', '.':'0000000004', '/':'0102040810',
};

function text(image, value, x, y, scale, color) {
  for (const letter of value) {
    const glyph = glyphs[letter];
    if (glyph) {
      for (let row = 0; row < 5; row++) {
        const bits = Number.parseInt(glyph.slice(2 * row, 2 * row + 2), 16);
        for (let column = 0; column < 5; column++) {
          if (bits & (16 >> column)) image.box(x + scale * column, y + scale * row, scale, scale, color);
        }
      }
    }
    x += 6 * scale;
  }
}

const dashboardPalette = [
  'f0f4fa', '151c31', '222d49', 'ffffff', '152345', '63728e', 'e4ebf5', '4d59e7',
  '3742b8', '43d2ac', 'ffd084', 'd9defe', 'b6c7e4', '087b63', 'ffede2', 'a3482c',
  ...gradient('f5f8ff', 'b9ccff', 32),
  ...gradient('28305e', '778cfa', 32),
];

function drawDashboard(image, frame) {
  const clicked = frame >= 9;
  const progress = clicked ? Math.min(100, 15 + (frame - 9) * 9) : 6;
  image.box(0, 0, 640, 360, 0);
  image.box(0, 0, 141, 360, 1);
  image.box(18, 18, 24, 24, 7, 6);
  image.ellipse(30, 30, 5, 5, 3);
  text(image, 'PATCHLAB', 51, 25, 1, 3);
  image.box(12, 66, 117, 31, 2, 6);
  ['OVERVIEW', 'RUNS', 'ARTIFACTS', 'SETTINGS'].forEach((name, i) => {
    image.ellipse(25, 82 + 36 * i, 3, 3, i ? 5 : 9);
    text(image, name, 37, 80 + 36 * i, 1, i ? 12 : 3);
  });
  image.ellipse(27, 330, 10, 10, 7);
  text(image, 'QA WORKSPACE', 44, 328, 1, 12);
  image.box(141, 0, 499, 49, 3);
  text(image, 'WORKSPACE / TEST RUNS', 161, 21, 1, 5);
  image.ellipse(604, 25, 11, 11, 11);
  text(image, 'QA', 599, 23, 1, 8);
  text(image, 'TEST RUNS', 163, 68, 3, 4);
  text(image, 'MONITOR CHECKS AND RETRY FAILED RUNS', 164, 94, 1, 5);

  image.box(162, 114, 457, 234, 6, 9);
  image.box(162, 113, 457, 233, 3, 9);
  text(image, 'UPLOAD PIPELINE', 179, 130, 2, 4);
  text(image, 'RUN 2048 / STAGING', 179, 150, 1, 5);
  image.box(514, 125, 87, 25, frame === 9 ? 8 : 7, 5);
  text(image, clicked ? 'RUNNING' : 'RETRY RUN', 529, 135, 1, 3);

  image.box(179, 171, 423, 87, (x, y) => shade(16, 32, (y - 170) / 104 + Math.sin(x / 21) * 0.24, x, y), 5);
  for (let i = 0; i < 6; i++) image.box(179, 178 + i * 14, 423, 1, 3);
  for (let x = 179; x < 601; x++) {
    const offset = x - 179;
    const y = 240 - offset * 0.097 + 7 * Math.sin(offset / 21) + 4 * Math.sin(offset / 10);
    image.box(x, y, 1, 2, (px, py) => shade(48, 32, offset / 423 + Math.sin(py) * 0.18, px, py));
  }

  text(image, 'CHECK PROGRESS', 179, 274, 1, 5);
  text(image, `${progress}%`, 574, 274, 1, 8);
  image.box(179, 286, 423, 8, 6, 4);
  image.box(179, 286, 423 * progress / 100, 8, 7, 4);
  image.box(179, 308, 121, 20, 14, 4);
  text(image, '1 CHECK FAILED', 187, 315, 1, 15);
  text(image, '3 CHECKS PASSED', 327, 315, 1, 13);

  if (frame >= 10 && frame <= 22) {
    const slide = Math.max(0, 3 - (frame - 10)) * 14;
    image.box(406 + slide, 290, 224, 53, 12, 8);
    image.box(407 + slide, 289, 221, 51, 2, 7);
    image.ellipse(426 + slide, 306, 6, 6, 10);
    text(image, 'RETRY QUEUED', 440 + slide, 301, 2, 3);
    text(image, 'A FAILED CHECK NEEDS REVIEW', 440 + slide, 319, 1, 12);
  }

  const ease = Math.min(frame, 9) / 9;
  const x = clicked ? 557 - Math.max(0, frame - 12) * 8 : 231 + 326 * ease;
  const y = clicked ? 138 + Math.max(0, frame - 12) * 5 : 269 - 131 * ease;
  if (frame >= 8 && frame <= 11) image.ellipse(x, y, (frame - 7) * 5, (frame - 7) * 5, 11);
  image.polygon([[x,y], [x + 6,y + 23], [x + 11,y + 17], [x + 17,y + 24],
    [x + 21,y + 21], [x + 16,y + 15], [x + 23,y + 13]], 4);
  image.polygon([[x + 3,y + 4], [x + 7,y + 18], [x + 11,y + 14], [x + 18,y + 12]], 3);
}

const neonPalette = [
  '000000', '130d29', '271a45', '090f20', 'ecffff', 'a7f9ff',
  ...gradient('7350ff', 'f0caff', 36),
  ...gradient('006c91', 'b8fffe', 40),
];

function drawNeon(image, frame, count) {
  const phase = frame / count * TAU;
  const center = 100.5;
  image.ellipse(center, center, 82, 82, 1);
  image.paint(12, 12, 176, 176, (x, y) => {
    const dx = x + 0.5 - center;
    const dy = y + 0.5 - center;
    const angle = Math.atan2(dy, dx);
    const tone = 0.54 + 0.36 * Math.cos(2 * angle - phase) - 0.024 * Math.abs(Math.hypot(dx, dy) - 79);
    return Math.sin(angle + phase) < 0 ? shade(6, 36, tone, x, y) : shade(42, 40, tone, x, y);
  }, (x, y) => {
    const radius = Math.hypot(x - center, y - center);
    return radius >= 70 && radius <= 86;
  });
  image.ellipse(center, center, 64, 64, 2);
  image.ellipse(center, center, 61, 61, 3);
  for (let tick = 0; tick < 20; tick++) {
    const angle = tick / 20 * TAU;
    image.ellipse(center + Math.cos(angle) * 53, center + Math.sin(angle) * 53, 2, 2, tick % 5 ? 2 : 5);
  }
  const pulse = 3 * Math.sin(phase);
  image.polygon([[101, 63 - pulse], [71, 104], [97, 104], [91, 137 + pulse], [130, 91], [105, 91]], 5);
  image.polygon([[102, 70 - pulse], [82, 100], [102, 100], [98, 125 + pulse], [120, 96], [101, 96]], 4);
  star(image, center + Math.cos(phase) * 79, center + Math.sin(phase) * 79, 12, 4);
}

const destination = new URL('../public/samples/', import.meta.url);
await mkdir(destination, { recursive: true });

const samples = [
  ['transparent-emoji.gif', { width: 256, height: 256, frames: 16, transparent: true,
    palette: mascotPalette, draw: drawMascot, dictionaryLimit: 1900, delay: () => 7 }],
  ['qa-bug-repro.gif', { width: 640, height: 360, frames: 24, transparent: false,
    palette: dashboardPalette, draw: drawDashboard, delay: (frame) => frame === 23 ? 32 : 9 }],
  ['neon-badge-transparent.gif', { width: 200, height: 200, frames: 14, transparent: true,
    palette: neonPalette, draw: drawNeon, delay: () => 8 }],
];

for (const [name, sample] of samples) {
  const gif = encodeGif(sample);
  await writeFile(new URL(name, destination), gif);
  console.log(`${name}  ${sample.width}×${sample.height}  ${sample.frames} frames  ${gif.length.toLocaleString('en-US')} bytes`);
}
