declare module 'gifsicle-wasm-browser' {
  interface GifsicleRunOptions {
    input: { file: string | Blob | ArrayBuffer; name: string }[];
    command: string[];
    folder?: string[];
    isStrict?: boolean;
  }

  const gifsicle: {
    run(options: GifsicleRunOptions): Promise<File[]>;
  };

  export default gifsicle;
}
