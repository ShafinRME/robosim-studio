/**
 * Electromechanical relay (ADR 019 §5): a coil that moves a changeover (SPDT) contact.
 *
 * Coil: R + L with the winding snubber (ADR 019 §2), its current a branch unknown, as an inductor.
 * Armature: pulls in when the coil current reaches the pull-in current (pull-in voltage ÷ R) and
 * drops out below the drop-out current: hysteresis, so it never chatters at one threshold.
 * Contacts: COM–NC closed at rest, COM–NO closed when pulled in; a closed contact is its contact
 * resistance, an open one 1 GΩ (as the SPST switch).
 *
 * DC (steady state): pulled in when the coil current is at least the pull-in current. Between the
 * two thresholds a relay keeps what it did, which DC cannot know; there it is at rest, as a relay
 * that was just switched on. Inside one Newton solve it keeps its position down to the drop-out
 * current, so a circuit whose contacts feed its own coil settles instead of flipping each iteration.
 *
 * Run: the contact moves the operate time (pull-in) or release time (drop-out) after the coil
 * current crosses its threshold, landing exactly on that moment as on a source's edge. State: the
 * coil's current and v_L, the snubber's two slots, the position (0 / 1) and the time the coil
 * crossed (−1 when nothing is pending).
 */
import type { Device, IntegrationMethod, Readout } from "./component";
import type { MnaContext, Solution } from "./mna";
import { createWindingSnubber } from "./snubber";

export const RELAY_OPEN_RESISTANCE = 1e9;
export const RELAY_STATE_SIZE = 6;
export const RELAY_BRANCHES = 2;

export interface RelayModel {
  readonly coilResistance: number;
  readonly coilInductance: number;
  readonly pullInCurrent: number;
  readonly dropOutCurrent: number;
  readonly contactResistance: number;
  readonly operateTime: number;
  readonly releaseTime: number;
}

/** Pin order: A1, A2 (coil), COM, NC, NO. */
export function createRelayDevice(
  model: RelayModel,
  nodes: readonly number[],
  branches: readonly number[],
  stateOffset: number,
): Device {
  const [a1 = 0, a2 = 0, com = 0, nc = 0, no = 0] = nodes;
  const [kc = 0, ks = 0] = branches;
  const rs = model.coilResistance;
  const l = model.coilInductance;
  const I = stateOffset;
  const VL = stateOffset + 1;
  const POSITION = stateOffset + 4;
  const SINCE = stateOffset + 5;
  const snubber = createWindingSnubber(a1, a2, ks, stateOffset + 2, l);
  const gClosed = 1 / model.contactResistance;
  const gOpen = 1 / RELAY_OPEN_RESISTANCE;

  /** True while solving the DC operating point (stamp), false in Run (stampTransient). */
  let dc = true;
  /** DC: the position Newton is using (reset for every solve). */
  let dcPulled = false;
  /** Run: when the pending move happens (for nextBreakpoint); Infinity when none. */
  let moveAt = Number.POSITIVE_INFINITY;
  /** Run: end time of the step being stamped (accept follows for the same step). */
  let stepEnd = 0;

  const contacts = (ctx: MnaContext, pulled: boolean) => {
    ctx.conductance(com, no, pulled ? gClosed : gOpen);
    ctx.conductance(com, nc, pulled ? gOpen : gClosed);
  };
  const wants = (pulled: boolean, current: number) =>
    pulled ? Math.abs(current) >= model.dropOutCurrent : Math.abs(current) >= model.pullInCurrent;
  const pulledIn = (state?: Float64Array) => (state ? state[POSITION] === 1 : dcPulled);

  return {
    stamp(ctx) {
      dc = true;
      dcPulled = false;
      ctx.voltageSource(kc, a1, a2, 0);
      ctx.matrix(ctx.branch(kc), ctx.branch(kc), -rs);
      snubber.stamp(ctx);
    },
    stampNonlinear(ctx, guess) {
      if (!dc) return; // Run stamps its contacts in stampTransient, from the state
      dcPulled = wants(dcPulled, guess.branchCurrent(kc));
      contacts(ctx, dcPulled);
    },
    initialState(state) {
      state[I] = 0;
      state[VL] = 0;
      snubber.initialState(state);
      state[POSITION] = 0;
      state[SINCE] = -1;
      moveAt = Number.POSITIVE_INFINITY;
    },
    stampTransient(ctx, state, dt, method, time) {
      dc = false;
      stepEnd = time;
      snubber.stampTransient(ctx, state, dt, method);
      const z = method === "be" ? l / dt : (2 * l) / dt;
      const iPrev = state[I] as number;
      const vPrev = state[VL] as number;
      ctx.voltageSource(kc, a1, a2, method === "be" ? -z * iPrev : -z * iPrev - vPrev);
      ctx.matrix(ctx.branch(kc), ctx.branch(kc), -(rs + z));
      contacts(ctx, state[POSITION] === 1);
    },
    nextBreakpoint(time) {
      return moveAt > time ? moveAt : Number.POSITIVE_INFINITY;
    },
    accept(solution: Solution, state: Float64Array, dt: number, method: IntegrationMethod) {
      snubber.accept(solution, state, dt, method);
      const current = solution.branchCurrent(kc);
      state[I] = current;
      state[VL] = solution.voltage(a1) - solution.voltage(a2) - rs * current;
      const pulled = state[POSITION] === 1;
      if (wants(pulled, current) === pulled) {
        state[SINCE] = -1; // nothing to do (or a pending move was called off)
        moveAt = Number.POSITIVE_INFINITY;
        return;
      }
      if ((state[SINCE] as number) < 0) state[SINCE] = stepEnd;
      const due = (state[SINCE] as number) + (pulled ? model.releaseTime : model.operateTime);
      if (stepEnd >= due * (1 - 1e-12)) {
        state[POSITION] = pulled ? 0 : 1;
        state[SINCE] = -1;
        moveAt = Number.POSITIVE_INFINITY;
      } else {
        moveAt = due;
      }
    },
    pinCurrents(solution, state) {
      const coil = solution.branchCurrent(kc) + snubber.current(solution);
      const pulled = pulledIn(state);
      const toNo = (solution.voltage(com) - solution.voltage(no)) * (pulled ? gClosed : gOpen);
      const toNc = (solution.voltage(com) - solution.voltage(nc)) * (pulled ? gOpen : gClosed);
      return [coil, -coil, toNo + toNc, -toNc, -toNo];
    },
    report(solution, state): readonly Readout[] {
      const pulled = pulledIn(state);
      const toNo = (solution.voltage(com) - solution.voltage(no)) * (pulled ? gClosed : gOpen);
      const toNc = (solution.voltage(com) - solution.voltage(nc)) * (pulled ? gOpen : gClosed);
      return [
        {
          key: "energised",
          label: "Pulled in (1 = yes)",
          quantity: "ratio",
          value: pulled ? 1 : 0,
        },
        {
          key: "coilVoltage",
          label: "Coil voltage",
          quantity: "voltage",
          value: solution.voltage(a1) - solution.voltage(a2),
        },
        {
          key: "coilCurrent",
          label: "Coil current",
          quantity: "current",
          value: solution.branchCurrent(kc),
        },
        { key: "current", label: "Contact current", quantity: "current", value: toNo + toNc },
      ];
    },
  };
}
