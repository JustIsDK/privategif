import { buildGifsicleCommand } from './commandBuilder';
import type { GifMetadata, ProcessingOptions, ProcessingResult } from './types';

export async function runGifsiclePass(inputBlob: Blob, command: string): Promise<File> {
  let output: File[];
  try {
    const { default: gifsicle } = await import('gifsicle-wasm-browser');
    const quietCommand = command.startsWith('-w ') ? command : `-w ${command}`;
    output = await gifsicle.run({ input: [{ file: inputBlob, name: 'input.gif' }], command: [quietCommand] });
  } catch (cause) {
    throw new Error('Gifsicle could not process the GIF.', { cause });
  }

  const file = output?.[0];
  if (!file?.size) throw new Error('Gifsicle did not produce an output GIF.');
  return file;
}

export async function processGif(inputBlob: Blob, meta: GifMetadata, options: ProcessingOptions): Promise<ProcessingResult> {
  const result = buildGifsicleCommand(options, meta);
  const file = await runGifsiclePass(inputBlob, result.command);
  return { file, ...result };
}
