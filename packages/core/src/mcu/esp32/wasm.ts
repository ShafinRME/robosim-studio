/**
 * The few parts of the WebAssembly interface we use, typed here: core has no browser types, and both
 * browsers' workers and Node have the real thing.
 */
export type WasmModule = object;
export type WasmMemory = { readonly buffer: ArrayBuffer };
export type WasmGlobal = { readonly value: unknown };

type WasmApi = {
  readonly Module: {
    new (bytes: Uint8Array): WasmModule;
    imports(module: WasmModule): { module: string; name: string; kind: string }[];
    exports(module: WasmModule): { name: string; kind: string }[];
  };
  readonly Instance: new (
    module: WasmModule,
    imports: Record<string, Record<string, (...args: never[]) => unknown>>,
  ) => { readonly exports: Record<string, unknown> };
  readonly RuntimeError: new (message?: string) => Error;
};

export const wasm = (): WasmApi => (globalThis as unknown as { WebAssembly: WasmApi }).WebAssembly;
