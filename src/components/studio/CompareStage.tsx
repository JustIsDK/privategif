import { ImageIcon } from 'lucide-react';
import { formatBytes } from '../../lib/gif/format';
import type { GifMetadata } from '../../lib/gif/types';

export type Backdrop = 'checkerboard' | 'light' | 'dark';
export interface GifPreview {
  url: string;
  metadata: Pick<GifMetadata, 'fileSizeBytes' | 'width' | 'height' | 'frameCount'>;
}

export function CompareStage({ original, optimized, backdrop, summary }: {
  original: GifPreview; optimized?: GifPreview; backdrop: Backdrop; summary?: string;
}) {
  return <div className="stage-grid">
    {([{ label: 'Original', gif: original }, { label: 'Optimized', gif: optimized }]).map(({ label, gif }) =>
      <article className="preview-card" key={label}>
        <div className="preview-heading"><strong>{label}</strong><span>{gif ? formatBytes(gif.metadata.fileSizeBytes) : '—'}</span></div>
        <div className={`preview-box backdrop-${backdrop}`}>
          {gif ? <img src={gif.url} alt={`${label} animation`} /> : <div className="preview-placeholder"><ImageIcon size={24} />Run optimization to compare</div>}
        </div>
        {gif && <div className="preview-caption">{gif.metadata.width} × {gif.metadata.height} px · {gif.metadata.frameCount} frames <span>· {gif.metadata.fileSizeBytes.toLocaleString('en-US')} bytes</span>
          {label === 'Optimized' && summary && <p>{summary}</p>}
        </div>}
      </article>)}
  </div>;
}
