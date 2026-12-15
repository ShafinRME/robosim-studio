/**
 * A safe download name from a project name (ADR 025 §8): lower-case letters, digits and single
 * dashes, at most 60 characters, never empty: "RC filter (Day 28)" → "rc-filter-day-28".
 */
export function exportBaseName(name: string): string {
  const dashed = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // Trim the dashes by hand: an end-anchored regex is slow on long dash runs (CodeQL
  // js/polynomial-redos). Cut to 60 first, so a cut never leaves a dash at the end.
  const trim = (text: string) => {
    let start = 0;
    let end = text.length;
    while (start < end && text[start] === "-") start++;
    while (end > start && text[end - 1] === "-") end--;
    return text.slice(start, end);
  };
  return trim(trim(dashed).slice(0, 60)) || "circuit";
}

/** `exportBaseName` plus a suffix and extension: ("RC filter", "-bom", "csv") → "rc-filter-bom.csv". */
export function exportFileName(name: string, extension: string, suffix = ""): string {
  return `${exportBaseName(name)}${suffix}.${extension}`;
}
