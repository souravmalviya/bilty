// Minimal types for solc-js, which ships without TypeScript definitions.
declare module 'solc' {
  interface ImportResult {
    contents?: string;
    error?: string;
  }
  const solc: {
    compile(input: string, callbacks?: { import: (path: string) => ImportResult }): string;
    version(): string;
  };
  export default solc;
}
