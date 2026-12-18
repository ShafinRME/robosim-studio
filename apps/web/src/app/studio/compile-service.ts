/**
 * Where the studio sends sketches (ADR 031): the compile service's origin, fixed at build time by
 * next.config.ts (Vercel: the NEXT_PUBLIC_COMPILE_URL project variable; elsewhere the local Docker
 * service on http://localhost:3200). Null when this build has no compile service.
 */
import { compileServiceUrl } from "./compile-client";

export const COMPILE_URL: string | null = compileServiceUrl(process.env.NEXT_PUBLIC_COMPILE_URL);
