/** For how much of the time a pin was HIGH: what the eye sees of an LED that is switched quickly. */
export class PinShare {
  private high = false;
  private since = 0;
  private begin = 0;
  private sum = 0;

  /** The pin changed; null: it drives nothing any more. */
  set(level: 0 | 1 | null, timeUs: number): void {
    if (this.high) this.sum += timeUs - this.since;
    this.high = level === 1;
    this.since = timeUs;
  }

  /** The share (0 to 1) since the last call; the level itself when no time has passed. */
  take(timeUs: number): number {
    this.set(this.high ? 1 : 0, timeUs);
    const length = timeUs - this.begin;
    const share = length > 0 ? Math.min(1, this.sum / length) : Number(this.high);
    this.begin = timeUs;
    this.sum = 0;
    return share;
  }
}
