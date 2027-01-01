/** Base64 in both spellings, without Buffer or atob: the same in the browser, a worker and Node. */
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const DECODE = new Map([...BASE64URL].map((char, index) => [char, index]));

/** Base64url without padding (RFC 4648 §5), framework-free. */
export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += BASE64URL[a >> 2];
    out += BASE64URL[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += BASE64URL[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += BASE64URL[c & 63];
  }
  return out;
}

/** Decodes base64url (no padding). Returns null for any character outside the alphabet. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of text) {
    const digit = DECODE.get(char);
    if (digit === undefined) return null;
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (value >> bits) & 0xff;
    }
  }
  return out;
}

/** Decodes ordinary base64 (RFC 4648 §4), as a server writes it. Null when it is none. */
export function fromBase64(text: string): Uint8Array | null {
  const end = text.indexOf("=");
  const digits = end < 0 ? text : text.slice(0, end);
  return fromBase64Url(digits.replaceAll("+", "-").replaceAll("/", "_"));
}
