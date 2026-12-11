import { useEffect, useRef } from 'react';
import type { DecodedGif } from '../../lib/gif/types';

export function FrameCanvas({ gif, index, thumbnail = false }: { gif: DecodedGif; index: number; thumbnail?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = gif.metadata;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    function draw() {
      const context = canvas?.getContext('2d');
      if (!canvas || !context) return;
      const image = new ImageData(new Uint8ClampedArray(gif.frames[index].rgba), width, height);
      if (!thumbnail) {
        context.putImageData(image, 0, 0);
        return;
      }
      const source = document.createElement('canvas');
      source.width = width;
      source.height = height;
      source.getContext('2d')?.putImageData(image, 0, 0);
      const scale = Math.min(80 / width, 52 / height);
      context.clearRect(0, 0, 80, 52);
      context.drawImage(source, (80 - width * scale) / 2, (52 - height * scale) / 2, width * scale, height * scale);
    }
    if (!thumbnail || index < 10 || typeof IntersectionObserver === 'undefined') {
      draw();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { draw(); observer.disconnect(); }
    }, { rootMargin: '250px' });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [gif, index, width, height, thumbnail]);
  return <canvas ref={ref} width={thumbnail ? 80 : width} height={thumbnail ? 52 : height} role={thumbnail ? undefined : 'img'} aria-hidden={thumbnail || undefined} aria-label={thumbnail ? undefined : `Frame ${index + 1}`} />;
}
