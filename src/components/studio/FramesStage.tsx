import { useEffect, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import type { DecodedGif } from '../../lib/gif/types';
import type { Backdrop } from './CompareStage';
import { FrameCanvas } from './FrameCanvas';

export function FramesStage({ gif, index, onIndex, backdrop, exporting, onExport }: {
  gif: DecodedGif; index: number; onIndex: (index: number) => void; backdrop: Backdrop;
  exporting: string; onExport: (all: boolean) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const count = gif.frames.length;
  const delay = gif.frames[index].delayMs;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => onIndex((index + 1) % count), delay);
    return () => window.clearTimeout(timer);
  }, [playing, index, delay, count, onIndex]);
  const jump = (next: number) => {
    setPlaying(false);
    onIndex((next + count) % count);
  };
  return <div className="frame-stage">
    <div className={`frame-view backdrop-${backdrop}`}><FrameCanvas gif={gif} index={index} /></div>
    <div className="stage-tools">
      <button type="button" className="btn" onClick={() => setPlaying(!playing)} disabled={count < 2}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Pause' : 'Play'}</button>
      <button type="button" className="btn" onClick={() => jump(index - 1)} disabled={count < 2}>Prev</button>
      <button type="button" className="btn" onClick={() => jump(index + 1)} disabled={count < 2}>Next</button>
      <span className="muted">Frame {index + 1} / {count} · {delay} ms</span>
    </div>
    <div className="thumbnail-strip" aria-label="Frame timeline">
      {gif.frames.map(({ delayMs }, frame) => <button type="button" className="frame-thumb" key={frame} aria-pressed={frame === index} onClick={() => jump(frame)}>
        <span className={`backdrop-${backdrop}`}><FrameCanvas gif={gif} index={frame} thumbnail /></span>
        <span>#{frame + 1} <small>{delayMs} ms</small></span>
      </button>)}
    </div>
    <div className="stage-tools">
      <button type="button" className="btn primary" disabled={!!exporting} onClick={() => onExport(false)}><Download size={16} />Download Current Frame (PNG)</button>
      <button type="button" className="btn" disabled={!!exporting} onClick={() => onExport(true)}><Download size={16} />Download All Frames (ZIP)</button>
      <span role="status" className="muted">{exporting}</span>
    </div>
  </div>;
}
