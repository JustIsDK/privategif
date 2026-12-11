import { useRef, useState, type PointerEvent } from 'react';
import { clampCrop } from '../../lib/gif/commandBuilder';
import type { CropRect, DecodedGif } from '../../lib/gif/types';
import type { Backdrop } from './CompareStage';
import { FrameCanvas } from './FrameCanvas';

export type CropAspect = 'free' | '1:1' | '16:9' | '4:3';
const ratios = { '1:1': 1, '16:9': 16 / 9, '4:3': 4 / 3 };
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof handles)[number] | 'move';

export function fitCropAspect(crop: CropRect, aspect: CropAspect, width: number, height: number): CropRect {
  if (aspect === 'free') return clampCrop(crop, width, height);
  const ratio = ratios[aspect];
  const fittedWidth = Math.min(crop.width, crop.height * ratio);
  const fittedHeight = fittedWidth / ratio;
  return clampCrop({
    x: crop.x + (crop.width - fittedWidth) / 2,
    y: crop.y + (crop.height - fittedHeight) / 2,
    width: fittedWidth, height: fittedHeight,
  }, width, height);
}

export function updateCropField(
  crop: CropRect,
  field: keyof CropRect,
  value: number,
  aspect: CropAspect,
  width: number,
  height: number,
): CropRect {
  if (!Number.isFinite(value)) return crop;
  if (field === 'x') {
    const nextX = Math.max(0, Math.min(width - 1, Math.round(value)));
    const maxWidth = width - nextX;
    if (aspect === 'free') {
      return clampCrop({ ...crop, x: nextX, width: Math.min(crop.width, maxWidth) }, width, height);
    }
    const ratio = ratios[aspect];
    const fittedWidth = Math.max(1, Math.min(crop.width, maxWidth, (height - crop.y) * ratio));
    return clampCrop({ x: nextX, y: crop.y, width: fittedWidth, height: fittedWidth / ratio }, width, height);
  }
  if (field === 'y') {
    const nextY = Math.max(0, Math.min(height - 1, Math.round(value)));
    const maxHeight = height - nextY;
    if (aspect === 'free') {
      return clampCrop({ ...crop, y: nextY, height: Math.min(crop.height, maxHeight) }, width, height);
    }
    const ratio = ratios[aspect];
    const fittedWidth = Math.max(1, Math.min(crop.width, width - crop.x, maxHeight * ratio));
    return clampCrop({ x: crop.x, y: nextY, width: fittedWidth, height: fittedWidth / ratio }, width, height);
  }
  let next = { ...crop, [field]: value };
  if (aspect !== 'free') {
    const ratio = ratios[aspect];
    const newWidth = field === 'width' ? value : value * ratio;
    const fitted = Math.max(1, Math.min(newWidth, width - crop.x, (height - crop.y) * ratio));
    next = { ...crop, width: fitted, height: fitted / ratio };
  }
  return clampCrop(next, width, height);
}

export function CropStage({ gif, crop, onCrop, aspect, onAspect, circle, onCircle, trim, onTrim, onApply, backdrop, disabled }: {
  gif: DecodedGif; crop: CropRect; onCrop: (value: CropRect) => void;
  aspect: CropAspect; onAspect: (value: CropAspect) => void; circle: boolean; onCircle: (value: boolean) => void;
  trim: boolean; onTrim: (value: boolean) => void; onApply: () => void; backdrop: Backdrop; disabled: boolean;
}) {
  const { width, height, frameCount } = gif.metadata;
  const canvasArea = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle; pointer: number; x: number; y: number; crop: CropRect } | null>(null);
  const [index, setIndex] = useState(0);
  const full = { x: 0, y: 0, width, height };

  function start(event: PointerEvent<HTMLDivElement>, handle: Handle) {
    if (event.button !== 0) return;
    event.stopPropagation();
    drag.current = { handle, pointer: event.pointerId, x: event.clientX, y: event.clientY, crop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    const bounds = canvasArea.current?.getBoundingClientRect();
    if (!active || active.pointer !== event.pointerId || !bounds) return;
    const dx = (event.clientX - active.x) * width / bounds.width;
    const dy = (event.clientY - active.y) * height / bounds.height;
    const start = active.crop;
    const handle = active.handle;
    const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
    if (handle === 'move') {
      onCrop(clampCrop({ ...start, x: limit(start.x + dx, 0, width - start.width), y: limit(start.y + dy, 0, height - start.height) }, width, height));
      return;
    }
    const west = handle.includes('w');
    const east = handle.includes('e');
    const north = handle.includes('n');
    const south = handle.includes('s');
    const right = start.x + start.width;
    const bottom = start.y + start.height;
    const left = west ? limit(start.x + dx, 0, right - 1) : start.x;
    const top = north ? limit(start.y + dy, 0, bottom - 1) : start.y;
    let nextWidth = (east ? limit(right + dx, left + 1, width) : right) - left;
    let nextHeight = (south ? limit(bottom + dy, top + 1, height) : bottom) - top;
    if (aspect === 'free') {
      onCrop(clampCrop({ x: left, y: top, width: nextWidth, height: nextHeight }, width, height));
      return;
    }
    const ratio = ratios[aspect];
    const horizontal = west || east;
    const vertical = north || south;
    const centerX = start.x + start.width / 2;
    const centerY = start.y + start.height / 2;
    const maxWidth = west ? right : east ? width - start.x : 2 * Math.min(centerX, width - centerX);
    const maxHeight = north ? bottom : south ? height - start.y : 2 * Math.min(centerY, height - centerY);
    const resizeByWidth = horizontal && (!vertical || Math.abs(dx) >= Math.abs(dy * ratio));
    nextWidth = limit(resizeByWidth ? nextWidth : nextHeight * ratio, 1, Math.min(maxWidth, maxHeight * ratio));
    nextHeight = nextWidth / ratio;
    onCrop(clampCrop({
      x: west ? right - nextWidth : east ? start.x : centerX - nextWidth / 2,
      y: north ? bottom - nextHeight : south ? start.y : centerY - nextHeight / 2,
      width: nextWidth, height: nextHeight,
    }, width, height));
  }

  function edit(field: keyof CropRect, value: number) {
    onCrop(updateCropField(crop, field, value, aspect, width, height));
  }

  return <div className="crop-stage">
    <div className="stage-tools">
      {(['free', '1:1', '16:9', '4:3'] as const).map((item) => <button key={item} type="button" className="btn" aria-pressed={aspect === item} onClick={() => onAspect(item)}>{item === 'free' ? 'Free' : item === '1:1' ? '1:1 Square' : item}</button>)}
      <label className="check-label"><input type="checkbox" checked={circle} onChange={(event) => onCircle(event.target.checked)} />Circle Avatar Guide</label>
    </div>
    <div className={`crop-preview backdrop-${backdrop}`}>
      <div className="crop-image" ref={canvasArea} style={{ width: `min(100%, ${width / height * 320}px)` }}>
        <FrameCanvas gif={gif} index={index} />
        <div className="crop-outline" aria-hidden="true"
          style={{ left: `${crop.x / width * 100}%`, top: `${crop.y / height * 100}%`, width: `${crop.width / width * 100}%`, height: `${crop.height / height * 100}%` }}
          onPointerDown={(event) => start(event, 'move')} onPointerMove={move}
          onLostPointerCapture={() => { drag.current = null; }}>
          {circle && <div className="circle-guide" />}
          {handles.map((handle) => <div key={handle} data-handle={handle} className="crop-handle" onPointerDown={(event) => start(event, handle)} />)}
        </div>
      </div>
    </div>
    {frameCount > 1 && <label className="slider-label">Frame {index + 1} / {frameCount}
      <input type="range" min={0} max={frameCount - 1} value={index} onChange={(event) => setIndex(event.target.valueAsNumber)} />
    </label>}
    <div className="crop-fields">
      {(['x', 'y', 'width', 'height'] as const).map((field) => <label key={field}>{field.length === 1 ? field.toUpperCase() : field === 'width' ? 'Width' : 'Height'}
        <input type="number" min={field.length === 1 ? 0 : 1} max={field === 'x' || field === 'width' ? width : height} value={crop[field]} onChange={(event) => edit(field, event.target.valueAsNumber)} />
      </label>)}
    </div>
    <div className="stage-tools">
      <label className="check-label" title="--crop-transparency"><input type="checkbox" checked={trim} onChange={(event) => onTrim(event.target.checked)} />Trim Empty Transparency</label>
      <button type="button" className="btn" onClick={() => { onAspect('free'); onCrop(full); }}>Reset Crop</button>
      <button type="button" className="btn primary" disabled={disabled} onClick={onApply}>Apply Crop</button>
    </div>
  </div>;
}
