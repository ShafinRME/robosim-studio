"use client";

/**
 * What output devices do on the schematic (ADR 019 §4): a motor's turning ring and speed tag, a
 * buzzer's sound waves (and its tone while Run plays), a relay's contact. Like an LED's glow, it is
 * drawn from the live results (DC or Run) and never changes the project.
 */
import { formatQuantity, partBounds, type DcResult, type Part } from "@robosim/core";
import { useEffect, useRef } from "react";
import { DESIGNATOR_SIZE } from "../../components/schematic/schematic-symbol";

export const MOTOR_TYPE = "motor.dc";
export const BUZZER_TYPE = "buzzer.active";
export const RELAY_TYPE = "relay.spdt";

export type OutputShown =
  | { readonly kind: "motor"; readonly speed: number }
  /** Loudness: 1 at the rated voltage, 0 silent; the tone in Hz. */
  | { readonly kind: "buzzer"; readonly level: number; readonly frequency: number }
  | { readonly kind: "relay"; readonly energised: boolean };

/** Every output device with a result (a motor's speed in rad/s, a buzzer's loudness…). */
export function outputStates(
  result: DcResult | null,
  parts: readonly Part[],
): ReadonlyMap<string, OutputShown> {
  const shown = new Map<string, OutputShown>();
  if (!result?.ok) return shown;
  const byId = new Map(result.parts.map((p) => [p.id, p]));
  for (const part of parts) {
    const readouts = byId.get(part.id)?.readouts;
    const value = (key: string) => {
      const found = readouts?.find((r) => r.key === key)?.value;
      return found !== undefined && Number.isFinite(found) ? found : undefined;
    };
    if (part.type === MOTOR_TYPE) {
      const speed = value("speed");
      if (speed !== undefined) shown.set(part.id, { kind: "motor", speed });
    } else if (part.type === BUZZER_TYPE) {
      const level = value("sound");
      const tone = part.props.frequency;
      const frequency =
        typeof tone === "number" && tone >= 100 && tone <= 10_000 ? tone : DEFAULT_TONE;
      if (level !== undefined) shown.set(part.id, { kind: "buzzer", level, frequency });
    } else if (part.type === RELAY_TYPE) {
      const energised = value("energised");
      if (energised !== undefined)
        shown.set(part.id, { kind: "relay", energised: energised >= 0.5 });
    }
  }
  return shown;
}

/**
 * Turns per second of the drawn ring for a shaft speed (rad/s). A real 9000 rpm is 150 turns a
 * second — a blur — so the drawing follows the speed on a compressed scale: slow speeds turn
 * slowly, fast ones approach 2 turns a second. Sign = direction; 0 below 1 rpm.
 */
export function visualTurnRate(speed: number): number {
  const turns = Math.abs(speed) / (2 * Math.PI);
  if (!(turns >= 1 / 60)) return 0;
  return Math.sign(speed) * 2 * (1 - Math.exp(-turns / 60));
}

const RING_RADIUS = 128;

/** A motor's ring (turning while it turns) and its speed under the symbol. */
export function MotorIndicator({
  part,
  speed,
  animate,
}: {
  part: Part;
  speed: number;
  animate: boolean;
}) {
  const rate = visualTurnRate(speed);
  const b = partBounds(part);
  const centreX = (b.minX + b.maxX) / 2;
  const turning = rate !== 0;
  return (
    <g
      data-motor-speed={speed.toFixed(3)}
      data-turning={turning || undefined}
      style={{ pointerEvents: "none" }}
    >
      <g transform={`translate(${part.x} ${part.y})`}>
        <g
          className={turning && animate ? "animate-spin" : undefined}
          style={
            turning && animate
              ? {
                  animationDuration: `${(1 / Math.abs(rate)).toFixed(3)}s`,
                  animationDirection: rate < 0 ? "reverse" : "normal",
                }
              : undefined
          }
        >
          <circle
            r={RING_RADIUS}
            fill="none"
            strokeDasharray="30 24"
            style={{
              stroke: turning ? "var(--brand)" : "var(--muted-foreground)",
              strokeWidth: "var(--schematic-pin-stroke)",
              opacity: turning ? 0.9 : 0.35,
            }}
          />
        </g>
      </g>
      <text
        x={centreX}
        y={b.maxY + 40}
        textAnchor="middle"
        dominantBaseline="hanging"
        fontSize={DESIGNATOR_SIZE}
        className={turning ? "fill-foreground font-medium" : "fill-muted-foreground"}
        style={{ fontFamily: "var(--font-mono)" }}
        data-testid={`motor-speed-${part.id}`}
      >
        {formatQuantity(speed, "speed", 4)}
      </text>
    </g>
  );
}

const DEFAULT_TONE = 2300;

/** Sound waves beside a sounding buzzer: more arcs when louder, pulsing unless motion is off. */
export function BuzzerIndicator({
  part,
  level,
  animate,
}: {
  part: Part;
  level: number;
  animate: boolean;
}) {
  if (!(level > 0)) return null;
  const b = partBounds(part);
  const x = b.maxX + 20;
  const y = (b.minY + b.maxY) / 2;
  const arcs = level >= 0.9 ? 3 : level >= 0.5 ? 2 : 1;
  return (
    <g
      data-buzzer-sound={level.toFixed(3)}
      className={animate ? "animate-pulse" : undefined}
      style={{ pointerEvents: "none" }}
    >
      {Array.from({ length: arcs }, (_, i) => {
        // Arcs of 90° around a point just left of the body, opening to the right.
        const r = 50 + 45 * i;
        const d = r * Math.SQRT1_2;
        return (
          <path
            key={r}
            d={`M ${x - 30 + d} ${y - d} A ${r} ${r} 0 0 1 ${x - 30 + d} ${y + d}`}
            fill="none"
            strokeLinecap="round"
            style={{ stroke: "var(--warning)", strokeWidth: "var(--schematic-pin-stroke)" }}
          />
        );
      })}
    </g>
  );
}

/** Loudest output level (gain) of one buzzer tone: quiet, as a hint, not an alarm. */
const MAX_GAIN = 0.04;

/**
 * Plays every sounding buzzer's tone while `on` (Run playing and sound wanted). Web Audio needs no
 * permission; the context is made on first use (after the Run click) and closed on unmount.
 */
export function useBuzzerSound(
  tones: readonly { readonly id: string; readonly frequency: number; readonly level: number }[],
  on: boolean,
) {
  const audio = useRef<{
    context: AudioContext;
    voices: Map<string, { oscillator: OscillatorNode; gain: GainNode }>;
  } | null>(null);

  useEffect(() => {
    const wanted = on ? tones.filter((t) => t.level > 0) : [];
    if (wanted.length === 0 && !audio.current) return;
    if (!audio.current) {
      if (typeof window === "undefined" || !("AudioContext" in window)) return;
      audio.current = { context: new AudioContext(), voices: new Map() };
    }
    const { context, voices } = audio.current;
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    const keep = new Set(wanted.map((t) => t.id));
    for (const [id, voice] of voices) {
      if (keep.has(id)) continue;
      voice.gain.gain.setTargetAtTime(0, context.currentTime, 0.01);
      voice.oscillator.stop(context.currentTime + 0.1);
      voices.delete(id);
    }
    for (const tone of wanted) {
      let voice = voices.get(tone.id);
      if (!voice) {
        const oscillator = context.createOscillator();
        oscillator.type = "square";
        const gain = context.createGain();
        gain.gain.value = 0;
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        voice = { oscillator, gain };
        voices.set(tone.id, voice);
      }
      voice.oscillator.frequency.setTargetAtTime(tone.frequency, context.currentTime, 0.01);
      voice.gain.gain.setTargetAtTime(
        MAX_GAIN * Math.min(1.5, tone.level),
        context.currentTime,
        0.01,
      );
    }
  }, [tones, on]);

  useEffect(
    () => () => {
      void audio.current?.context.close().catch(() => undefined);
      audio.current = null;
    },
    [],
  );
}
