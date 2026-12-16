import { EventQueue } from "./queue";

export interface Budget {
  /** Hard cap on processed events. Protects the browser from runaway configurations. */
  maxEvents: number;
  /** Simulation end, in virtual milliseconds. Events scheduled later are not processed. */
  endTime: number;
}

export type StopReason = "completed" | "event-budget" | "aborted";

/**
 * Minimal discrete-event kernel: a virtual clock and an ordered event queue.
 * Models own their state and decide what an event means; the kernel only
 * guarantees ordering, determinism and resource bounds.
 */
export class Simulator<E> {
  private queue = new EventQueue<E>();
  now = 0;
  processed = 0;

  constructor(private readonly budget: Budget) {}

  schedule(delay: number, event: E) {
    if (!(delay >= 0) || !Number.isFinite(delay)) throw new Error(`invalid delay ${delay}`);
    this.queue.push(this.now + delay, event);
  }

  scheduleAt(time: number, event: E) {
    if (!(time >= this.now) || !Number.isFinite(time)) throw new Error(`cannot schedule in the past (${time} < ${this.now})`);
    this.queue.push(time, event);
  }

  get pending() {
    return this.queue.size;
  }

  run(handle: (event: E, sim: this) => void, shouldAbort?: () => boolean): StopReason {
    for (;;) {
      const t = this.queue.peekTime();
      if (t === undefined || t > this.budget.endTime) {
        this.now = this.budget.endTime;
        return "completed";
      }
      if (this.processed >= this.budget.maxEvents) return "event-budget";
      if (shouldAbort && (this.processed & 0xffff) === 0 && shouldAbort()) return "aborted";
      const next = this.queue.pop()!;
      this.now = next.time;
      this.processed++;
      handle(next.item, this);
    }
  }
}
