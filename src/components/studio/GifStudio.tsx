import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, FileImage, FolderOpen, Images, LoaderCircle, Upload, X } from 'lucide-react';
import { openFeedbackModal, setStudioDiagnostics } from '../../lib/feedback/bridge';
import { parseGIF } from 'gifuct-js';
import { SAMPLE_GIFS, HARD_FILE_SIZE_LIMIT_BYTES, SOFT_FILE_SIZE_WARN_BYTES, TARGET_SOLVER_MAX_PASSES } from '../../config/site';
import { TOOL_CONFIGS, type ToolConfig, type ToolKey, type ToolPreset, type StageTab } from '../../config/tools';
import { decodeGifBuffer, frameRgbaToPngBlob } from '../../lib/gif/decoder';
import { processGif } from '../../lib/gif/engine';
import { solveForTargetSize } from '../../lib/gif/targetSolver';
import { createFramesZipBlob } from '../../lib/gif/zipExporter';
import { buildOutputFilename, formatBytes, formatDuration, formatReduction, isValidGifBytes } from '../../lib/gif/format';
import type { CropRect, DecodedGif, ProcessingOptions } from '../../lib/gif/types';
import { CompareStage, type Backdrop, type GifPreview } from './CompareStage';
import { CropStage, fitCropAspect, type CropAspect } from './CropStage';
import { FramesStage } from './FramesStage';
import { PlatformPreviewStage } from './PlatformPreviewStage';
import { StudioControls, type TargetSettings } from './StudioControls';

const KB = 1024;
const MB = KB * KB;
const tabs: readonly [StageTab, string][] = [['compare', 'Compare'], ['discord', 'Discord'], ['slack', 'Slack'], ['crop', 'Crop'], ['frames', 'Frames']];
type Source = { file: File; gif: DecodedGif };
type Result = { file: File; metadata: GifPreview['metadata']; summary: string; settings: number };

const shareableErrors = new Set([
  'This file exceeds the 100 MB limit.',
  'This file does not have a valid GIF header.',
  'The GIF has invalid canvas dimensions.',
  'The GIF contains no image frames.',
  'Could not load the sample GIF.',
  'Gifsicle could not process the GIF.',
  'Gifsicle did not produce an output GIF.',
  'The solver could not run its first compression pass.',
  'RGBA data does not match the frame dimensions.',
  'A 2D canvas is required to export a PNG.',
]);

function publicError(cause: unknown, fallback: string) {
  return cause instanceof Error && shareableErrors.has(cause.message) ? cause.message : fallback;
}

function budgetSettings(bytes: number): Pick<TargetSettings, 'enabled' | 'amount' | 'unit'> {
  const unit = bytes >= MB && bytes % MB === 0 ? 'MB' : 'KB';
  return { enabled: true, amount: String(bytes / (unit === 'MB' ? MB : KB)), unit };
}

function targetBytes(target: TargetSettings) {
  return Math.floor(Number(target.amount) * (target.unit === 'MB' ? MB : KB));
}

function fullCrop(gif: DecodedGif): CropRect {
  return { x: 0, y: 0, width: gif.metadata.width, height: gif.metadata.height };
}

function useObjectUrl(file?: Blob) {
  const [value, setValue] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setValue({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return value?.file === file ? value?.url : undefined;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function GifStudio({ toolKey }: { toolKey: ToolKey }) {
  const tool: ToolConfig = TOOL_CONFIGS[toolKey];
  const initialPreset = tool.presets.find(({ key }) => key === tool.defaultPresetKey);
  const [source, setSource] = useState<Source>();
  const [result, setResult] = useState<Result>();
  const [options, setOptions] = useState<ProcessingOptions>(tool.defaultOptions);
  const [target, setTarget] = useState<TargetSettings>({
    enabled: false, amount: '1', unit: 'MB', allowFrameDrop: false, allowScaleDown: false,
    ...(initialPreset?.targetBytes ? budgetSettings(initialPreset.targetBytes) : {}),
  });
  const [activePreset, setActivePreset] = useState(tool.defaultPresetKey);
  const [tab, setTab] = useState(tool.defaultStageTab);
  const [backdrop, setBackdrop] = useState<Backdrop>('checkerboard');
  const [crop, setCrop] = useState<CropRect>();
  const [aspect, setAspect] = useState<CropAspect>('free');
  const [circle, setCircle] = useState(false);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState('');
  const [exporting, setExporting] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const sampleMenu = useRef<HTMLDetailsElement>(null);
  const ingestTask = useRef<AbortController | null>(null);
  const runTask = useRef<AbortController | null>(null);
  const exportTask = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const fileVersion = useRef(0);
  const originalUrl = useObjectUrl(source?.file);
  const optimizedUrl = useObjectUrl(result?.file);
  const meta = source?.gif.metadata;
  const original = originalUrl && meta ? { url: originalUrl, metadata: meta } : undefined;
  const optimized = optimizedUrl && result ? { url: optimizedUrl, metadata: result.metadata } : undefined;
  const busy = !!progress;
  const budget = target.enabled ? targetBytes(target) : undefined;
  const validBudget = budget === undefined || (Number.isSafeInteger(budget) && budget >= 1);
  const dirty = result && result.settings !== revision.current;

  useEffect(() => {
    setStudioDiagnostics({
      toolKey, gifWidth: meta?.width, gifHeight: meta?.height, gifFrames: meta?.frameCount,
      gifBytes: meta?.fileSizeBytes, gifTransparent: meta?.hasTransparency, errorMessage: error || undefined,
    });
  }, [toolKey, meta, error]);

  function cancelRun() {
    runTask.current?.abort();
    runTask.current = null;
    setProgress('');
  }

  function editSettings() {
    revision.current++;
    setActivePreset(undefined);
    setNotice('');
  }

  async function run(input: Source, settings: ProcessingOptions, sizeTarget: TargetSettings) {
    cancelRun();
    setError('');
    setNotice('');
    const goal = sizeTarget.enabled ? targetBytes(sizeTarget) : undefined;
    if (goal !== undefined && (!Number.isSafeInteger(goal) || goal < 1)) {
      setError('Enter a target of at least one byte.');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    runTask.current = controller;
    const settingsVersion = revision.current;
    setProgress(goal === undefined ? 'Running Gifsicle…' : `Pass 1/${TARGET_SOLVER_MAX_PASSES} · target ${formatBytes(goal)}`);
    try {
      const info = input.gif.metadata;
      const solved = goal === undefined ? undefined : await solveForTargetSize({
          inputBlob: input.file, meta: info, baseOptions: settings, targetBytes: goal,
          allowFrameDrop: sizeTarget.allowFrameDrop, allowScaleDown: sizeTarget.allowScaleDown,
          signal, onProgress: ({ pass, maxPasses, outputBytes, targetBytes }) => {
            if (!signal.aborted) setProgress(`Pass ${pass}/${maxPasses} · ${formatBytes(outputBytes)} → ${formatBytes(targetBytes)}`);
          },
        });
      const output = solved ?? await processGif(input.file, info, settings);
      signal.throwIfAborted();
      const parsed = parseGIF(await output.file.arrayBuffer());
      signal.throwIfAborted();
      const summary = solved?.appliedSummary ?? [
        `-O${output.effectiveOptLevel}`, `lossy ${settings.lossy}`, `up to ${settings.colors} colors`,
        settings.speedMultiplier !== 1 && `${settings.speedMultiplier}× speed`,
        settings.reverse && 'reversed', settings.dropEvery > 1 && `kept 1 of ${settings.dropEvery} frames`,
        settings.crop && 'cropped', settings.trimTransparency && 'trimmed transparency',
      ].filter(Boolean).join(' · ');
      setResult({ file: output.file, settings: settingsVersion, summary, metadata: {
        width: parsed.lsd.width, height: parsed.lsd.height,
        frameCount: parsed.frames.filter((item) => 'image' in item).length, fileSizeBytes: output.file.size,
      } });
    } catch (cause) {
      if (!signal.aborted) setError(publicError(cause, 'Optimization failed.'));
    } finally {
      if (runTask.current === controller) {
        runTask.current = null;
        setProgress('');
      }
    }
  }

  async function ingest(load: (signal: AbortSignal) => Promise<File>) {
    ingestTask.current?.abort();
    cancelRun();
    const controller = new AbortController();
    ingestTask.current = controller;
    setError('');
    setNotice('');
    setLoading(true);
    if (sampleMenu.current) sampleMenu.current.open = false;
    try {
      const file = await load(controller.signal);
      controller.signal.throwIfAborted();
      if (file.size > HARD_FILE_SIZE_LIMIT_BYTES) throw new Error('This file exceeds the 100 MB limit.');
      const bytes = await file.arrayBuffer();
      controller.signal.throwIfAborted();
      if (!isValidGifBytes(bytes)) throw new Error('This file does not have a valid GIF header.');
      const gif = decodeGifBuffer(bytes);
      const next = { file, gif };
      exportTask.current?.abort();
      exportTask.current = null;
      setExporting('');
      setWarning(file.size >= SOFT_FILE_SIZE_WARN_BYTES ? 'This GIF is at least 50 MB. Decoding and processing may take longer.' : '');
      const bounds = fullCrop(gif);
      const nextCrop = fitCropAspect(bounds, aspect, bounds.width, bounds.height);
      const nextOptions = { ...options, crop: aspect === 'free' ? undefined : nextCrop };
      fileVersion.current++;
      setSource(next);
      setResult(undefined);
      setCrop(nextCrop);
      setOptions(nextOptions);
      setFrame(0);
      setLoading(false);
      if (toolKey !== 'extractor') void run(next, nextOptions, target);
    } catch (cause) {
      if (!controller.signal.aborted) setError(publicError(cause, 'Could not read this GIF.'));
    } finally {
      if (ingestTask.current === controller) {
        ingestTask.current = null;
        setLoading(false);
      }
    }
  }

  const paste = useEffectEvent((event: ClipboardEvent) => {
    if (event.target instanceof Element && event.target.closest('.feedback-dialog')) return;
    const files = Array.from(event.clipboardData?.files ?? []);
    const file = files.find((item) => item.type === 'image/gif' || /\.gif$/i.test(item.name))
      ?? files.find((item) => !item.type || item.type === 'application/octet-stream');
    if (!file) return;
    event.preventDefault();
    void ingest(async () => file);
  });
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => paste(event);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('paste', onPaste);
      ingestTask.current?.abort();
      runTask.current?.abort();
      exportTask.current?.abort();
    };
  }, []);

  function sample(path: string) {
    void ingest(async (signal) => {
      const response = await fetch(path, { signal });
      if (!response.ok) throw new Error('Could not load the sample GIF.');
      return new File([await response.blob()], path.split('/').pop()!, { type: 'image/gif' });
    });
  }

  async function exportFrames(all: boolean) {
    if (!source || exportTask.current) return;
    const controller = new AbortController();
    exportTask.current = controller;
    const { gif, file } = source;
    setError('');
    setExporting(all ? `Encoding 0 / ${gif.frames.length} frames…` : 'Encoding PNG…');
    try {
      const blob = all
        ? await createFramesZipBlob(gif, (done, total) => setExporting(`Encoding ${done} / ${total} frames…`), controller.signal)
        : await frameRgbaToPngBlob(gif.frames[frame].rgba, gif.metadata.width, gif.metadata.height);
      controller.signal.throwIfAborted();
      const suffix = all ? 'frames' : `frame-${String(frame + 1).padStart(Math.max(3, String(gif.frames.length).length), '0')}`;
      saveBlob(blob, buildOutputFilename(file.name, suffix, all ? 'zip' : 'png'));
    } catch (cause) {
      if (!controller.signal.aborted) setError(publicError(cause, 'Frame export failed.'));
    } finally {
      if (exportTask.current === controller) {
        exportTask.current = null;
        setExporting('');
      }
    }
  }

  function changeAspect(value: CropAspect) {
    setAspect(value);
    if (crop && meta) setCrop(fitCropAspect(crop, value, meta.width, meta.height));
  }

  function applyPreset(preset: ToolPreset) {
    if (preset.action) {
      setTab('frames');
      void exportFrames(preset.action === 'export-all-frames');
      return;
    }
    revision.current++;
    setActivePreset(preset.key);
    let nextOptions = { ...options, ...preset.options };
    const nextTarget = preset.targetBytes ? { ...target, ...budgetSettings(preset.targetBytes) } : target;
    if (preset.cropAspect) {
      const nextAspect = preset.cropAspect === 'circle' ? '1:1' : preset.cropAspect;
      setTab('crop');
      setAspect(nextAspect);
      setCircle(preset.cropAspect === 'circle');
      if (crop && meta) {
        const rectangle = fitCropAspect(crop, nextAspect, meta.width, meta.height);
        setCrop(rectangle);
        nextOptions = { ...nextOptions, crop: rectangle };
      }
    }
    setOptions(nextOptions);
    setTarget(nextTarget);
    if (source && !loading) void run(source, nextOptions, nextTarget);
  }

  function keyTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setTab(tabs[next][0]);
    document.getElementById(`studio-tab-${tabs[next][0]}`)?.focus();
  }

  const activeGif = optimized ?? original;
  return <section className={`studio ${dragging ? 'is-dragging' : ''}`} aria-label="GIF workbench"
    onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragging(true); } }}
    onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
    onDrop={(event) => {
      event.preventDefault();
      setDragging(false);
      const file = event.dataTransfer.files[0];
      if (file) void ingest(async () => file);
    }}>
    <input ref={input} hidden type="file" accept="image/gif,.gif" aria-label="Choose a GIF file" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void ingest(async () => file);
    }} />
    <div className="studio-head">
      <div className="studio-title"><span className="studio-symbol"><FileImage size={17} aria-hidden="true" /></span>
        <div><strong>{source?.file.name ?? 'GIF Workbench'}</strong>
          {meta && <p>{formatBytes(meta.fileSizeBytes)} · {meta.width} × {meta.height} px · {meta.frameCount} frames · {formatDuration(meta.totalDurationMs)} · {meta.averageFps.toFixed(1)} FPS {meta.hasTransparency && <span className="status-pill">Transparent</span>}</p>}
        </div>
      </div>
      {source && <div className="studio-head-actions">
        <details ref={sampleMenu} className="sample-menu"><summary className="btn"><Images size={15} aria-hidden="true" />Samples</summary>
          <div className="sample-popover">{SAMPLE_GIFS.map((item) => <button className="btn" key={item.path} type="button" onClick={() => sample(item.path)}>{item.name}</button>)}</div>
        </details>
        <button type="button" className="btn" onClick={() => input.current?.click()}><FolderOpen size={15} aria-hidden="true" />Open GIF</button>
      </div>}
    </div>
    {loading && <div className="studio-alert" role="status"><LoaderCircle className="spin" size={16} />Reading GIF…</div>}
    {error && <div className="studio-alert danger" role="alert">
      <span>{error}</span>
      <div className="studio-alert-actions">
        <button className="btn min-h-10" type="button" aria-haspopup="dialog" onClick={(event) => openFeedbackModal({ category: 'bug', errorMessage: error }, event.currentTarget)}>Report</button>
        <button aria-label="Dismiss error" className="btn icon-btn min-h-10" type="button" onClick={() => setError('')}><X size={16} aria-hidden="true" /></button>
      </div>
    </div>}
    {warning && <div className="studio-alert over" role="status">{warning}</div>}
    <div className="studio-shell">
      <div className="studio-main">
        <div className="tabbar" role="tablist" aria-label="Preview stages">
          {tabs.map(([key, label], index) => <button key={key} id={`studio-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls="studio-stage" tabIndex={tab === key ? 0 : -1} onKeyDown={(event) => keyTabs(event, index)} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        {meta && <div className="studio-status" role="status">
          <strong>{formatBytes(meta.fileSizeBytes)}</strong><ArrowRight size={15} aria-hidden="true" /><strong>{result ? formatBytes(result.file.size) : '—'}</strong>
          {result && <><span className={`status-pill ${result.file.size > meta.fileSizeBytes ? 'over' : result.file.size < meta.fileSizeBytes ? 'good' : ''}`}>
            {formatReduction(meta.fileSizeBytes, result.file.size).replace(/^-/, '')} {result.file.size > meta.fileSizeBytes ? 'larger' : 'saved'}
          </span><span>{result.metadata.width} × {result.metadata.height} px · {result.metadata.frameCount} frames</span></>}
          {budget !== undefined && validBudget && <span className={`status-pill ${result ? result.file.size <= budget ? 'good' : 'over' : ''}`}>
            {result ? `${result.file.size <= budget ? 'PASS' : 'OVER'} · ${formatBytes(result.file.size)} / ` : 'Target · '}{formatBytes(budget)}
          </span>}
          {dirty && <span className="muted">Settings changed · showing last output</span>}
          {notice && <span>{notice}</span>}
        </div>}
        <div className="stage-content" id="studio-stage" role="tabpanel" aria-labelledby={`studio-tab-${tab}`} tabIndex={0}>
          {!source ? <div className="dropzone" onClick={(event) => {
            if (!(event.target instanceof Element) || !event.target.closest('button, a, .sample-picker')) {
              input.current?.click();
            }
          }}>
            <span className="upload-icon" aria-hidden="true"><Upload size={25} /></span>
            <h2>Drop an animated GIF</h2>
            <p>Click anywhere here, drag a file, or paste from your clipboard.</p>
            <button type="button" className="btn primary" onClick={() => input.current?.click()}><FolderOpen size={16} />Choose GIF</button>
            <div className="sample-picker"><span>Try a sample</span>
              <div className="sample-row">{SAMPLE_GIFS.map((item) => <button type="button" className="sample-card" key={item.path} onClick={() => sample(item.path)} title={item.description}>
                <span className="checkerboard"><img width={36} height={30} src={item.path} alt="" /></span>{item.name}
              </button>)}</div>
            </div>
          </div> : <>
            {(tab === 'compare' || tab === 'crop' || tab === 'frames') && <div className="backdrop-row"><span>Backdrop</span>
              {(['checkerboard', 'light', 'dark'] as const).map((item) => <button key={item} type="button" className="btn" aria-pressed={backdrop === item} onClick={() => setBackdrop(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}
            </div>}
            {tab === 'compare' && original && <CompareStage original={original} optimized={optimized} backdrop={backdrop} summary={result?.summary} />}
            {(tab === 'discord' || tab === 'slack') && activeGif && <PlatformPreviewStage key={tab + activePreset} mode={tab} gif={activeGif} optimized={!!optimized} initialSticker={activePreset === 'sticker-prep'} />}
            {tab === 'crop' && crop && <CropStage key={fileVersion.current} gif={source.gif} crop={crop} onCrop={setCrop} aspect={aspect} onAspect={changeAspect} circle={circle} onCircle={setCircle} trim={!!options.trimTransparency}
              onTrim={(trimTransparency) => { editSettings(); setOptions({ ...options, trimTransparency }); }}
              onApply={() => { const next = { ...options, crop }; editSettings(); setOptions(next); void run(source, next, target); }}
              backdrop={backdrop} disabled={loading || busy || !validBudget} />}
            {tab === 'frames' && <FramesStage key={fileVersion.current} gif={source.gif} index={frame} onIndex={setFrame} backdrop={backdrop} exporting={exporting} onExport={(all) => void exportFrames(all)} />}
          </>}
        </div>
      </div>
      <StudioControls loading={loading} tool={tool} options={options} onOptions={(patch) => { editSettings(); setOptions({ ...options, ...patch }); }}
        target={target} onTarget={(patch) => { editSettings(); setTarget({ ...target, ...patch }); }} activePreset={activePreset} onPreset={applyPreset}
        onCrop={() => setTab('crop')} busy={busy} progress={progress} canRun={!!source && !loading && validBudget}
        onRun={() => { if (source) void run(source, options, target); }} onCancel={() => { cancelRun(); setNotice('Processing canceled.'); }}
        hasFile={!!source && !loading} exporting={exporting}
        download={result && optimizedUrl && source ? { href: optimizedUrl, name: buildOutputFilename(source.file.name), bytes: result.file.size } : undefined}
        cropSummary={options.crop ? `${options.crop.width} × ${options.crop.height} px at ${options.crop.x}, ${options.crop.y}` : 'Original canvas'} />
    </div>
  </section>;
}
