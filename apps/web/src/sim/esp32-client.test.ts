import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startEsp32 } from "./esp32-client";
import type { Esp32Report } from "./esp32-protocol";

function fakeWorker() {
  return {
    onmessage: null as ((event: { data: Esp32Report }) => void) | null,
    onerror: null as (() => void) | null,
    postMessage: vi.fn(),
    terminate: vi.fn(),
  };
}

describe("ESP32 worker client", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const begin = () => {
    const worker = fakeWorker();
    const reports: Esp32Report[] = [];
    const run = startEsp32(
      new Uint8Array([1]),
      (report) => reports.push(report),
      () => worker as unknown as Worker,
    );
    return { worker, reports, run };
  };

  it("ends a sketch that does not answer any more", () => {
    const { worker, reports } = begin();
    worker.onmessage?.({ data: { text: "a", timeUs: 5, led: 0, error: null } });
    vi.advanceTimersByTime(2_500);
    expect(worker.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(reports.at(-1)).toEqual({
      text: "",
      timeUs: 5,
      led: 0,
      error: "The sketch did not answer any more and was stopped.",
    });
    vi.advanceTimersByTime(10_000);
    expect(reports).toHaveLength(2);
  });

  it("leaves a sketch alone that keeps reporting", () => {
    const { worker } = begin();
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(900);
      worker.onmessage?.({ data: { text: "", timeUs: i, led: 0, error: null } });
    }
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("stop() ends it at once and nothing is reported afterwards", () => {
    const { worker, reports, run } = begin();
    run.stop();
    expect(worker.terminate).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10_000);
    expect(reports).toEqual([]);
  });

  it("a crashed sketch is reported once and its worker ended", () => {
    const { worker, reports } = begin();
    worker.onmessage?.({ data: { text: "x", timeUs: 1, led: 0, error: "The sketch crashed." } });
    expect(worker.terminate).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10_000);
    expect(reports).toHaveLength(1);
  });
});
