/** The pin-name tooltip (ADR 023 §1): one line at the pointer, the same in both views. */
export function PinTip({
  at,
  text,
  testId,
}: {
  readonly at: { readonly x: number; readonly y: number };
  readonly text: string;
  readonly testId: string;
}) {
  return (
    <div
      className="pointer-events-none absolute z-10 rounded border bg-popover px-1.5 py-0.5 font-mono text-2xs whitespace-nowrap text-popover-foreground shadow"
      style={{ left: at.x + 14, top: at.y - 30 }}
      data-testid={testId}
      role="tooltip"
    >
      {text}
    </div>
  );
}
