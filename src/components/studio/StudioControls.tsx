import { ChevronDown, Download, LoaderCircle, WandSparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StudioSection, ToolConfig, ToolPreset } from '../../config/tools';
import { formatBytes } from '../../lib/gif/format';
import type { ProcessingOptions } from '../../lib/gif/types';

export interface TargetSettings {
  enabled: boolean;
  amount: string;
  unit: 'KB' | 'MB';
  allowFrameDrop: boolean;
  allowScaleDown: boolean;
}
const budgets = [[128, 'KB'], [256, 'KB'], [512, 'KB'], [1, 'MB'], [2, 'MB'], [5, 'MB']] as const;
const speedPresets = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const sizes = [
  { label: '128 × 128', resizeMode: 'fit', resizeWidth: 128, resizeHeight: 128 },
  { label: '320 × 320', resizeMode: 'fit', resizeWidth: 320, resizeHeight: 320 },
  { label: '480w', resizeMode: 'width', resizeWidth: 480 },
  { label: '640w', resizeMode: 'width', resizeWidth: 640 },
] as const;

export function StudioControls({ tool, options, onOptions, target, onTarget, onPreset, activePreset, onCrop,
  busy, progress, canRun, onRun, onCancel, download, hasFile, exporting, cropSummary, loading }: {
  tool: ToolConfig; options: ProcessingOptions; onOptions: (patch: Partial<ProcessingOptions>) => void;
  target: TargetSettings; onTarget: (patch: Partial<TargetSettings>) => void; onPreset: (preset: ToolPreset) => void;
  activePreset?: string; onCrop: () => void; busy: boolean; progress: string; canRun: boolean; onRun: () => void;
  onCancel: () => void; download?: { href: string; name: string; bytes: number }; hasFile: boolean; exporting: string;
  cropSummary: string; loading: boolean;
}) {
  const presets = <div className="pills">{tool.presets.map((preset) =>
    <button key={preset.key} type="button" className="btn" aria-pressed={preset.action ? undefined : activePreset === preset.key} disabled={!!preset.action && (!hasFile || !!exporting)} onClick={() => onPreset(preset)}>{preset.label}</button>)}</div>;
  const groups: { key: StudioSection; title: string; content: ReactNode }[] = [
    { key: tool.defaultSection === 'frames' ? 'frames' : 'presets', title: 'Quick presets', content: presets },
    { key: 'target', title: 'Target file size', content: <>
      <label className="check-label"><input type="checkbox" checked={target.enabled} onChange={(event) => onTarget({ enabled: event.target.checked })} />Enable target size solver</label>
      <div className="pills">{budgets.map(([amount, unit]) => <button key={amount + unit} type="button" className="btn" aria-pressed={target.enabled && Number(target.amount) === amount && target.unit === unit} onClick={() => onTarget({ enabled: true, amount: String(amount), unit })}>{amount} {unit}</button>)}</div>
      <div className="field-row">
        <label>Custom size<input type="number" min="0" step="any" value={target.amount} onChange={(event) => onTarget({ amount: event.target.value, enabled: true })} /></label>
        <label>Unit<select value={target.unit} onChange={(event) => onTarget({ unit: event.target.value as TargetSettings['unit'] })}><option>KB</option><option>MB</option></select></label>
      </div>
      {target.enabled && (!Number.isFinite(Number(target.amount)) || Number(target.amount) < 1 / (target.unit === 'MB' ? 1048576 : 1024)) && <p className="muted">Enter a target of at least one byte.</p>}
      <label className="check-label"><input type="checkbox" checked={target.allowFrameDrop} onChange={(event) => onTarget({ allowFrameDrop: event.target.checked })} />Allow frame dropping if needed</label>
      <label className="check-label"><input type="checkbox" checked={target.allowScaleDown} onChange={(event) => onTarget({ allowScaleDown: event.target.checked })} />Allow scaling down if needed</label>
    </> },
    { key: 'compress', title: 'Compression & palette', content: <>
      <label className="slider-label"><span>Lossy <output>{options.lossy}</output></span><input type="range" min={0} max={200} value={options.lossy} onChange={(event) => onOptions({ lossy: event.target.valueAsNumber })} /></label>
      <div className="field-row">
        <label>Colors<select value={options.colors} onChange={(event) => onOptions({ colors: Number(event.target.value) })}>{[256, 128, 96, 64, 32, 16].map((color) => <option key={color}>{color}</option>)}</select></label>
        <label>Optimization<select value={options.optimizationLevel ?? ''} onChange={(event) => onOptions({ optimizationLevel: event.target.value ? Number(event.target.value) as 1 | 2 | 3 : undefined })}>
          <option value="">Auto</option>{[1, 2, 3].map((level) => <option key={level} value={level}>-O{level}</option>)}
        </select></label>
      </div>
    </> },
    { key: 'crop', title: 'Resize & crop', content: <>
      <label>Resize mode<select value={options.resizeMode} onChange={(event) => onOptions({ resizeMode: event.target.value as ProcessingOptions['resizeMode'] })}>
        <option value="none">Original</option><option value="fit">Fit within</option><option value="exact">Exact</option><option value="width">Width</option><option value="height">Height</option>
      </select></label>
      {options.resizeMode !== 'none' && <div className="field-row">
        {options.resizeMode !== 'height' && <label>Width (px)<input type="number" min={1} max={65535} value={options.resizeWidth ?? ''} onChange={(event) => onOptions({ resizeWidth: event.target.valueAsNumber || undefined })} /></label>}
        {options.resizeMode !== 'width' && <label>Height (px)<input type="number" min={1} max={65535} value={options.resizeHeight ?? ''} onChange={(event) => onOptions({ resizeHeight: event.target.valueAsNumber || undefined })} /></label>}
      </div>}
      <div className="pills">{sizes.map(({ label, ...patch }) => <button type="button" key={label} className="btn" onClick={() => onOptions(patch)}>{label}</button>)}</div>
      <div className="stage-tools"><span className="muted">{cropSummary}</span><button type="button" className="btn" onClick={onCrop}>Open Crop</button></div>
    </> },
    { key: 'speed', title: 'Speed, reverse & frame skip', content: <>
      <div className="pills">{speedPresets.map((speed) => <button type="button" key={speed} className="btn" aria-pressed={options.speedMultiplier === speed} onClick={() => onOptions({ speedMultiplier: speed })}>{speed}×</button>)}</div>
      <label className="slider-label"><span>Playback speed <output>{options.speedMultiplier}×</output></span><input type="range" min={0.25} max={4} step={0.05} value={options.speedMultiplier} onChange={(event) => onOptions({ speedMultiplier: event.target.valueAsNumber })} /></label>
      <label className="check-label"><input type="checkbox" checked={options.reverse} onChange={(event) => onOptions({ reverse: event.target.checked })} />Reverse playback</label>
      <label>Drop frames<select value={options.dropEvery} onChange={(event) => onOptions({ dropEvery: Number(event.target.value) as ProcessingOptions['dropEvery'] })}>
        <option value={1}>Keep all</option><option value={2}>Drop every 2nd</option><option value={3}>Keep 1 of 3</option><option value={4}>Keep 1 of 4</option>
      </select></label>
    </> },
  ];
  const priority = groups.find(({ key }) => key === tool.defaultSection);
  const ordered = priority ? [priority, ...groups.filter((group) => group !== priority)] : groups;
  return <aside className="studio-controls" aria-label="GIF settings" inert={loading}>
    <div className="settings-heading"><strong>Settings</strong></div>
    {ordered.map(({ key, title, content }, index) => <details className="settings-group" key={key} open={index === 0 || undefined}>
      <summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary><div className="settings-body">{content}</div>
    </details>)}
    <div className="action-bar">
      <div className="run-row">
        <button type="button" className="btn primary" disabled={!canRun || busy} onClick={onRun}>
          {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <WandSparkles size={16} aria-hidden="true" />}
          {busy ? 'Processing GIF…' : target.enabled ? 'Solve to Target Size' : 'Optimize GIF'}
        </button>
        {busy && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
      </div>
      {busy && <p className="muted run-progress" role="status">{progress}</p>}
      {download ? <a className="btn download-button" href={download.href} download={download.name}><Download size={16} />Download Optimized GIF <span>{formatBytes(download.bytes)}</span></a> :
        <button type="button" className="btn download-button" disabled><Download size={16} />Download Optimized GIF</button>}
    </div>
  </aside>;
}
