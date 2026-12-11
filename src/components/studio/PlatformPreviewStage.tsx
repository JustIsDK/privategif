import { useState } from 'react';
import { Hash } from 'lucide-react';
import { formatBytes } from '../../lib/gif/format';
import type { GifPreview } from './CompareStage';

const KB = 1024;

export function PlatformPreviewStage({ mode, gif, optimized, initialSticker }: {
  mode: 'discord' | 'slack'; gif: GifPreview; optimized: boolean; initialSticker: boolean;
}) {
  const [sticker, setSticker] = useState(initialSticker);
  const discord = mode === 'discord';
  const platform = discord ? 'Discord' : 'Slack';
  const bytes = gif.metadata.fileSizeBytes;
  const limits = discord ? [
    { label: 'Emoji ≤256 KB', max: 256 * KB },
    { label: 'Sticker ≤512 KB', max: 512 * KB },
    { label: 'Upload ≤10 MB', max: 10 * KB * KB },
  ] : [{ label: 'Custom emoji ≤128 KB', max: 128 * KB }];
  const emoji = (size: number, alt = 'Custom emoji') => <img src={gif.url} width={size} height={size} alt={alt} />;
  return <div className="platform-stage">
    <div className="stage-tools"><strong>{platform} preview</strong><span className="muted">{optimized ? 'Optimized GIF' : 'Original GIF'}</span>
      {discord && <button type="button" className="btn sticker-toggle" aria-pressed={sticker} onClick={() => setSticker(!sticker)}>Sticker preview</button>}
    </div>
    <div className="stage-grid">
      {['dark', 'light'].map((theme) => <article key={theme} className={`chat chat-${mode} chat-${theme}`}>
        <div className="chat-header"><Hash size={16} aria-hidden="true" />{discord ? 'general' : 'design'} <span>{theme === 'dark' ? 'Dark theme' : 'Light theme'}</span></div>
        <div className="chat-message">
          <div className="chat-avatar" aria-hidden="true">{discord ? 'J' : 'M'}</div>
          <div className="chat-body">
            <div className="chat-author"><strong>{discord ? 'Jamie' : 'Morgan'}</strong><time>10:42 AM</time></div>
            <div className="chat-line">Here’s the new emoji {emoji(discord ? 24 : 22)}</div>
            <div className="chat-jumbo">{emoji(discord ? 48 : 32, 'Large custom emoji')}</div>
            <div className="chat-reaction">{emoji(17, discord ? ':custom:' : ':party:')} {discord ? 3 : 4}</div>
            {discord && sticker && <div className="chat-sticker">{emoji(160, 'Sticker preview')}</div>}
          </div>
        </div>
      </article>)}
    </div>
    <div className="limit-row">
      <span className="muted">{formatBytes(bytes)}</span>
      {limits.map(({ label, max }) => <span className={`status-pill ${bytes <= max ? 'good' : 'over'}`} key={label}>{bytes <= max ? 'PASS' : 'OVER'} · {label}</span>)}
      {!discord && <span className="muted">Recommended 128 × 128 px · {gif.metadata.frameCount <= 50 ? 'PASS' : 'OVER'} · ≤50 frames</span>}
      {discord && sticker && <span className="muted">Animated sticker uploads use APNG at 320 × 320 px.</span>}
    </div>
  </div>;
}
