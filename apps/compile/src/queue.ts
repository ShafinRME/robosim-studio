// One compile at a time (ADR 031 §5): the free instance has a tenth of a CPU, so parallel jobs only
// make every job slower and risk the memory limit. A short line waits; a longer one is refused.

export class BusyError extends Error {
  override readonly name = "BusyError";
}

export class JobQueue {
  private running = false;
  private readonly waiting: (() => void)[] = [];
  private readonly maxWaiting: number;

  constructor(maxWaiting: number) {
    this.maxWaiting = maxWaiting;
  }

  get length(): number {
    return this.waiting.length + (this.running ? 1 : 0);
  }

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.running) {
      if (this.waiting.length >= this.maxWaiting) {
        throw new BusyError("The compile service is busy. Please try again in a few seconds.");
      }
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.running = true;
    try {
      return await job();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running = false;
    }
  }
}
