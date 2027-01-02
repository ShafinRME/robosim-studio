"use client";

/**
 * What output devices do on the schematic (ADR 019 §4): a motor's turning ring and speed tag, a
 * buzzer's sound waves (and its tone while Run plays), a relay's contact, the lit segments of a
 * 7-segment display, the picture of an OLED and the mixed light of an RGB LED. Like an LED's glow, it is
 * drawn from the live results (DC or Run) and never changes the project.
 */
import {
  ESP32_LED,
  LCD_COLORS,
  LCD_SCREENS,
  LED_COLORS,
  LED_LIGHT,
  OLED_COLORS,
  OLED_SCREENS,
  PICO_LED,
  SEGMENTS,
  SEGMENT_SHAPES,
  SERVO_HORN,
  formatQuantity,
  partBounds,
  passiveBuzzerLevel,
  placementTransform,
  type DcResult,
  type DeviceScreen,
  type LcdColor,
  type LedColor,
  type OledColor,
  type Part,
} from "@robosim/core";
import { useEffect, useRef } from "react";
import { LcdPicture } from "../../components/lcd-picture";
import { OledPicture } from "../../components/oled-picture";
import { DESIGNATOR_SIZE } from "../../components/schematic/schematic-symbol";

export const MOTOR_TYPE = "motor.dc";
export const SERVO_TYPE = "motor.servo";
export const BUZZER_TYPE = "buzzer.active";
export const PASSIVE_BUZZER_TYPE = "buzzer.passive";
export const RELAY_TYPE = "relay.spdt";
export const SEVEN_SEGMENT_TYPE = "display.7seg";
export const RGB_LED_TYPE = "led.rgb";
export const FUSE_TYPE = "fuse";
/** The boards whose own LED is drawn: where it is, and its colour. */
export const BOARD_LEDS: Readonly<
  Record<string, { readonly x: number; readonly y: number; readonly color: LedColor }>
> = {
  "board.raspberry-pi-pico": { ...PICO_LED, color: "green" },
  "board.esp32-devkit": { ...ESP32_LED, color: "blue" },
};

/** Below this brightness (0.1 mA of 20 mA) an LED looks dark. */
const DARK = 0.005;

export type OutputShown =
  | { readonly kind: "motor"; readonly speed: number }
  /** Where a servo's horn stands (rad, 0 to π). */
  | { readonly kind: "servo"; readonly angle: number }
  /** Loudness: 1 at the rated voltage, 0 silent; the tone in Hz. */
  | { readonly kind: "buzzer"; readonly level: number; readonly frequency: number }
  | { readonly kind: "relay"; readonly energised: boolean }
  /** The LED on a microcontroller board, 1 = on (ADR 041 §5). */
  | { readonly kind: "board-led"; readonly level: number }
  /** A fuse that blew in Run (ADR 020): drawn broken. */
  | { readonly kind: "fuse"; readonly blown: boolean }
  /** Brightness of each segment (a…g, dp), 1 = 20 mA. */
  | { readonly kind: "segments"; readonly color: LedColor; readonly levels: readonly number[] }
  /** An OLED's picture (only while a circuit with a microcontroller runs, ADR 037). */
  | { readonly kind: "oled"; readonly color: OledColor; readonly screen: DeviceScreen }
  /** A text display (ADR 038). */
  | { readonly kind: "lcd"; readonly color: LcdColor; readonly screen: DeviceScreen }
  /** Brightness of red, green and blue, 1 = 20 mA. */
  | { readonly kind: "rgb"; readonly levels: readonly [number, number, number] };

/** A board's own LED, lit: a dot with a soft edge, as bright as the eye would see it. */
export function BoardLed({ part, level }: { part: Part; level: number }) {
  const led = BOARD_LEDS[part.type];
  if (!led) return null;
  const { x, y, color } = led;
  return (
    <g
      transform={placementTransform(part)}
      opacity={Math.sqrt(Math.min(1, level))}
      data-testid={`board-led-${part.id}`}
      pointerEvents="none"
    >
      <circle cx={x} cy={y} r={52} fill={LED_LIGHT[color]} opacity={0.35} />
      <circle cx={x} cy={y} r={24} fill={LED_LIGHT[color]} />
    </g>
  );
}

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
    } else if (part.type === SERVO_TYPE) {
      const angle = value("angle");
      if (angle !== undefined) shown.set(part.id, { kind: "servo", angle });
    } else if (part.type === BUZZER_TYPE) {
      const level = value("sound");
      const tone = part.props.frequency;
      const frequency =
        typeof tone === "number" && tone >= 100 && tone <= 10_000 ? tone : DEFAULT_TONE;
      if (level !== undefined) shown.set(part.id, { kind: "buzzer", level, frequency });
    } else if (part.type === PASSIVE_BUZZER_TYPE) {
      // It sounds at the frequency it is driven at (ADR 034 §5), as loud as its voltage swings.
      const tone = byId.get(part.id)?.tone;
      const rated = typeof part.props.ratedVoltage === "number" ? part.props.ratedVoltage : 5;
      const level = tone ? passiveBuzzerLevel(tone.swing, rated) : 0;
      if (tone && level > 0 && tone.frequency >= 20 && tone.frequency <= 20_000) {
        shown.set(part.id, { kind: "buzzer", level, frequency: tone.frequency });
      }
    } else if (part.type === RELAY_TYPE) {
      const energised = value("energised");
      if (energised !== undefined)
        shown.set(part.id, { kind: "relay", energised: energised >= 0.5 });
    } else if (Object.hasOwn(BOARD_LEDS, part.type)) {
      const level = value("boardLed");
      if (level !== undefined && level > DARK) shown.set(part.id, { kind: "board-led", level });
    } else if (part.type === FUSE_TYPE) {
      const blown = value("blown");
      if (blown !== undefined) shown.set(part.id, { kind: "fuse", blown: blown >= 0.5 });
    } else if (part.type === SEVEN_SEGMENT_TYPE) {
      if (!readouts) continue;
      const color = (LED_COLORS as readonly string[]).includes(String(part.props.color))
        ? (part.props.color as LedColor)
        : "red";
      const levels = SEGMENTS.map((s) => value(`seg.${s}`) ?? 0);
      shown.set(part.id, { kind: "segments", color, levels });
    } else if (Object.hasOwn(OLED_SCREENS, part.type)) {
      const screen = byId.get(part.id)?.screen;
      if (screen) shown.set(part.id, { kind: "oled", color: oledColorOf(part), screen });
    } else if (Object.hasOwn(LCD_SCREENS, part.type)) {
      const screen = byId.get(part.id)?.screen;
      if (screen) shown.set(part.id, { kind: "lcd", color: lcdColorOf(part), screen });
    } else if (part.type === RGB_LED_TYPE) {
      if (!readouts) continue;
      shown.set(part.id, {
        kind: "rgb",
        levels: [value("red") ?? 0, value("green") ?? 0, value("blue") ?? 0],
      });
    }
  }
  return shown;
}

export function oledColorOf(part: Pick<Part, "props">): OledColor {
  const { color } = part.props;
  return OLED_COLORS.find((known) => known === color) ?? "white";
}

export function lcdColorOf(part: Pick<Part, "props">): LcdColor {
  const { color } = part.props;
  return LCD_COLORS.find((known) => known === color) ?? "blue";
}

/** A text display's glass on its symbol: turned with the part, never mirrored. */
export function LcdDisplay({
  part,
  color,
  screen,
}: {
  part: Part;
  color: LcdColor;
  screen: DeviceScreen;
}) {
  const area = LCD_SCREENS[part.type];
  if (!area) return null;
  const { x, y, width, height } = area;
  return (
    <g transform={placementTransform(part)}>
      <g transform={part.flip ? `translate(${2 * x + width} 0) scale(-1 1)` : undefined}>
        <LcdPicture screen={screen} color={color} x={x} y={y} width={width} height={height} />
      </g>
    </g>
  );
}

/** A servo's horn, turned to its angle, and the angle under the symbol. */
export function ServoIndicator({ part, angle }: { part: Part; angle: number }) {
  const b = partBounds(part);
  const { x, y, radius } = SERVO_HORN;
  return (
    <g data-servo-angle={((angle * 180) / Math.PI).toFixed(1)} style={{ pointerEvents: "none" }}>
      <g transform={placementTransform(part)}>
        <g transform={`translate(${x} ${y}) rotate(${(-angle * 180) / Math.PI})`}>
          <path
            d={`M0 -42L${radius - 18} -18a18 18 0 0 1 0 36L0 42a42 42 0 0 1 0 -84z`}
            fill="var(--brand)"
          />
          <circle r={14} fill="var(--background)" />
          <circle cx={radius - 24} r={7} fill="var(--background)" />
        </g>
      </g>
      <text
        x={(b.minX + b.maxX) / 2}
        y={b.maxY + 40}
        textAnchor="middle"
        dominantBaseline="hanging"
        fontSize={DESIGNATOR_SIZE}
        className="fill-foreground font-medium"
        style={{ fontFamily: "var(--font-mono)" }}
        data-testid={`servo-angle-${part.id}`}
      >
        {`${Math.round((angle * 180) / Math.PI)}°`}
      </text>
    </g>
  );
}

/** An OLED's picture on its symbol: turned with the part, never mirrored. */
export function OledDisplay({
  part,
  color,
  screen,
}: {
  part: Part;
  color: OledColor;
  screen: DeviceScreen;
}) {
  const area = OLED_SCREENS[part.type];
  if (!area) return null;
  const { x, y, width, height } = area;
  return (
    <g transform={placementTransform(part)}>
      <g transform={part.flip ? `translate(${2 * x + width} 0) scale(-1 1)` : undefined}>
        <OledPicture screen={screen} color={color} x={x} y={y} width={width} height={height} />
      </g>
    </g>
  );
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

/** How opaque lit LED artwork is: perceived brightness (square root), never invisible when lit. */
function lightOpacity(level: number): number {
  return Math.min(1, 0.3 + 0.7 * Math.sqrt(Math.min(level, 1)));
}

/** The lit segments of a 7-segment display, in the colour of its LEDs, over the drawn digit. */
export function SevenSegmentLights({
  part,
  color,
  levels,
}: {
  part: Part;
  color: LedColor;
  levels: readonly number[];
}) {
  const lit = SEGMENTS.filter((_, i) => (levels[i] ?? 0) > DARK);
  return (
    <g
      data-segments={lit.join(",")}
      transform={placementTransform(part)}
      style={{ pointerEvents: "none" }}
    >
      {SEGMENTS.map((segment, i) => {
        const level = levels[i] ?? 0;
        if (!(level > DARK)) return null;
        const { x1, y1, x2, y2 } = SEGMENT_SHAPES[segment];
        const style = { opacity: lightOpacity(level) };
        return segment === "dp" ? (
          <circle key={segment} cx={x1} cy={y1} r={26} fill={LED_LIGHT[color]} style={style} />
        ) : (
          <line
            key={segment}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={LED_LIGHT[color]}
            strokeWidth={34}
            strokeLinecap="round"
            style={style}
          />
        );
      })}
    </g>
  );
}

/**
 * The colour an RGB LED shows: red, green and blue added like light, each by its perceived
 * brightness, scaled so the strongest is full (the glow's opacity carries the overall brightness).
 */
export function rgbMix(levels: readonly [number, number, number]): string | null {
  const perceived = levels.map((l) => (l > DARK ? Math.sqrt(Math.min(l, 1)) : 0));
  const top = Math.max(...perceived);
  if (!(top > 0)) return null;
  return `#${perceived
    .map((p) =>
      Math.round((255 * p) / top)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The mixed light of an RGB LED, behind its symbol. */
export function RgbLight({
  part,
  levels,
}: {
  part: Part;
  levels: readonly [number, number, number];
}) {
  const color = rgbMix(levels);
  if (!color) return null;
  const level = Math.max(...levels);
  const id = `rgb-glow-${part.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <g data-rgb-color={color} style={{ pointerEvents: "none" }}>
      <defs>
        <radialGradient id={id}>
          <stop offset="0%" stopColor={color} stopOpacity={0.95} />
          <stop offset="45%" stopColor={color} stopOpacity={0.55} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle
        cx={part.x}
        cy={part.y}
        r={170 + 80 * Math.min(level, 1)}
        fill={`url(#${id})`}
        opacity={lightOpacity(level)}
      />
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
