/**
 * Share links (ADR 005): a small project packed into the link itself.
 *
 * `/studio#share=<token>`: the token is the project JSON, deflated and base64url-encoded. It lives in
 * the URL fragment (after `#`), which browsers never send to a server, so no server ever sees the
 * project. Links are capped in length; opening one decodes with an output-size limit (no
 * decompression bombs) and validates the project like any file.
 */
import { Inflate, deflateSync, strFromU8, strToU8 } from "fflate";
import { fromBase64Url, toBase64Url } from "./base64";
import { parseProject, type Project, type ProjectLoadResult } from "./project";

export { fromBase64Url, toBase64Url };

export const SHARE_HASH_KEY = "share";
/** Longest token we create or accept (links stay usable in chats and e-mail). */
export const MAX_SHARE_TOKEN_CHARS = 8_000;
/** A shared project may unpack to at most this much JSON. */
export const MAX_SHARE_PROJECT_CHARS = 1_000_000;

export type ShareTokenResult =
  | {
      ok: true;
      token: string;
      /** The uploaded sketch programs were left out to fit (the sketches are in). */
      withoutPrograms: boolean;
    }
  | { ok: false; reason: "too-large"; length: number };

const pack = (project: Project) =>
  toBase64Url(deflateSync(strToU8(JSON.stringify(project)), { level: 9 }));

/**
 * Packs a project into a share token, or says it is too large for a link. Sketches always go with
 * it; when the uploaded programs make the link too long they are left out (ADR 032): the sketches
 * are what matters, and the receiver presses Upload.
 */
export function createShareToken(project: Project): ShareTokenResult {
  const token = pack(project);
  if (token.length <= MAX_SHARE_TOKEN_CHARS) return { ok: true, token, withoutPrograms: false };
  if (project.sketches?.some((sketch) => sketch.build)) {
    const sources = pack({
      ...project,
      sketches: project.sketches.map(({ build: _build, ...sketch }) => sketch),
    });
    if (sources.length <= MAX_SHARE_TOKEN_CHARS) {
      return { ok: true, token: sources, withoutPrograms: true };
    }
  }
  return { ok: false, reason: "too-large", length: token.length };
}

/** The full share link for a token, e.g. `https://…/studio#share=…`. */
export function shareUrl(studioUrl: string, token: string): string {
  return `${studioUrl.split("#")[0]}#${SHARE_HASH_KEY}=${token}`;
}

/** The share token in a URL fragment (`#share=…`), or null when there is none. */
export function shareTokenFromHash(hash: string): string | null {
  const prefix = `#${SHARE_HASH_KEY}=`;
  return hash.startsWith(prefix) ? hash.slice(prefix.length) : null;
}

const fail = (issue: string, reason: "corrupt" | "too-large" = "corrupt"): ProjectLoadResult => ({
  ok: false,
  reason,
  issues: [issue],
});

/** Unpacks and validates a shared project. */
export function readShareToken(token: string): ProjectLoadResult {
  if (token.length > MAX_SHARE_TOKEN_CHARS) return fail("the link is too long", "too-large");
  const bytes = fromBase64Url(token);
  if (!bytes || bytes.length === 0) return fail("the link is damaged");

  const chunks: Uint8Array[] = [];
  let size = 0;
  let tooLarge = false;
  const inflate = new Inflate((chunk) => {
    if (tooLarge) return;
    size += chunk.length;
    if (size > MAX_SHARE_PROJECT_CHARS) tooLarge = true;
    else chunks.push(chunk);
  });
  try {
    // Small slices, so the size limit stops the work early.
    for (let offset = 0; offset < bytes.length && !tooLarge; offset += 1024) {
      inflate.push(bytes.subarray(offset, offset + 1024), offset + 1024 >= bytes.length);
    }
  } catch {
    return fail("the link is damaged");
  }
  if (tooLarge) return fail("the shared project is too large", "too-large");

  const json = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    json.set(chunk, offset);
    offset += chunk.length;
  }
  let text: string;
  try {
    text = strFromU8(json);
  } catch {
    return fail("the link is damaged");
  }
  return parseProject(text);
}
