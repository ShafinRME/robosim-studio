/**
 * The one way core uses zod. Zod's fast path compiles validators with `new Function`; our Content
 * Security Policy forbids eval, and the attempt alone is reported as a violation (found by
 * Lighthouse, Day 10; again on Day 37 in Firefox). The setting must run before any schema is built,
 * and a production bundler must not drop it:
 * - every core file takes `z` from here (a test in apps/web checks it);
 * - `z` is a value of this module, not a re-export: a re-export lets the bundler send imports
 *   straight to "zod" and skip this file (core is `sideEffects`-free), which is what happened.
 * Types: `Infer<typeof schema>` for `z.infer`, `ZodError` for `z.ZodError`.
 */
import { z as zod, type ZodError as ZodErrorType, type infer as zodInfer } from "zod";

zod.config({ jitless: true });

export const z: typeof zod = zod;
export type Infer<T> = zodInfer<T>;
export type ZodError = ZodErrorType;
