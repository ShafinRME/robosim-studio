/**
 * Breadboard art (ADR 021): the board and each part as it looks on a real bench — our own style,
 * flat and calm, with true proportions (world unit: mils, 100 mil per hole). Pure drawing: no
 * state, no events; the breadboard canvas places and colours these.
 */
import {
  BOARD_SIZE,
  BREADBOARD_PITCH as P,
  LED_COLORS,
  LCD_COLORS,
  OLED_COLORS,
  RAILS,
  RAIL_Y,
  ROW_NAMES,
  ROW_Y,
  columnX,
  footprintFor,
  holesOf,
  railX,
  resistorBands,
  rotateOffset,
  type BandColor,
  type Board,
  type DeviceScreen,
  type Footprint,
  type Jumper,
  type JumperColor,
  type Part,
} from "@robosim/core";
import { memo, type ReactNode } from "react";
import { LcdPicture } from "../lcd-picture";
import { OledPicture } from "../oled-picture";

// ─── The board ───────────────────────────────────────────────────────────────────────────────────

const HOLE = 34;

/** All holes of a board as one path (a few hundred tiny squares: one DOM node). */
function holesPath(board: Board): string {
  const h = HOLE / 2;
  return holesOf(board)
    .map((hole) => `M${hole.x - h} ${hole.y - h}h${HOLE}v${HOLE}h${-HOLE}z`)
    .join("");
}

export const BoardArt = memo(function BoardArt({ board }: { board: Board }) {
  const size = BOARD_SIZE[board.size];
  const w = size.width * P;
  const h = size.height * P;
  const at = (lx: number, ly: number) => [board.x + lx * P, board.y + ly * P] as const;
  const railLine = (y: number, color: string, key: string) => {
    const [x1, yy] = at(railX(0) - 0.6, y);
    const [x2] = at(railX(size.railHoles - 1) + 0.6, y);
    return (
      <line
        key={key}
        x1={x1}
        y1={yy}
        x2={x2}
        y2={yy}
        stroke={color}
        strokeWidth={10}
        strokeLinecap="round"
        opacity={0.75}
      />
    );
  };
  const labels: ReactNode[] = [];
  for (let c = 1; c <= size.columns; c++) {
    if (c !== 1 && c % 5 !== 0) continue;
    for (const ly of [3.1, 16.2]) {
      const [x, y] = at(columnX(c), ly);
      labels.push(
        <text key={`n${c}-${ly}`} x={x} y={y} className="bb-text" fontSize={44} textAnchor="middle">
          {c}
        </text>,
      );
    }
  }
  for (const row of ROW_NAMES) {
    for (const lx of [0.95, size.width - 0.95]) {
      const [x, y] = at(lx, ROW_Y[row]);
      labels.push(
        <text
          key={`r${row}-${lx}`}
          x={x}
          y={y + 15}
          className="bb-text"
          fontSize={44}
          textAnchor="middle"
        >
          {row}
        </text>,
      );
    }
  }
  for (const rail of RAILS) {
    for (const lx of [1.7, size.width - 1.7]) {
      const [x, y] = at(lx, RAIL_Y[rail]);
      labels.push(
        <text
          key={`${rail}-${lx}`}
          x={x}
          y={y + 18}
          fontSize={60}
          fontWeight={700}
          textAnchor="middle"
          fill={rail.endsWith("+") ? "#d9473f" : "#3c6fd1"}
        >
          {rail.endsWith("+") ? "+" : "−"}
        </text>,
      );
    }
  }
  const [x0, y0] = at(0, 0);
  const [, channelY] = at(0, 9.5);
  return (
    <g data-board={board.id}>
      <rect x={x0 + 14} y={y0 + 22} width={w} height={h} rx={60} className="bb-shadow" />
      <rect x={x0} y={y0} width={w} height={h} rx={60} className="bb-body" />
      {/* Rail strips are separate pieces of plastic on a real board: a faint seam shows it. */}
      <line x1={x0 + 40} x2={x0 + w - 40} y1={y0 + 2.9 * P} y2={y0 + 2.9 * P} className="bb-seam" />
      <line
        x1={x0 + 40}
        x2={x0 + w - 40}
        y1={y0 + 16.1 * P}
        y2={y0 + 16.1 * P}
        className="bb-seam"
      />
      <rect
        x={x0 + 1.4 * P}
        y={channelY - 45}
        width={w - 2.8 * P}
        height={90}
        rx={30}
        className="bb-channel"
      />
      {railLine(0.45, "#3c6fd1", "t-")}
      {railLine(2.55, "#d9473f", "t+")}
      {railLine(16.45, "#d9473f", "b+")}
      {railLine(18.55, "#3c6fd1", "b-")}
      <path d={holesPath(board)} className="bb-hole" />
      {labels}
    </g>
  );
});

// ─── Parts ───────────────────────────────────────────────────────────────────────────────────────

const BAND: Readonly<Record<BandColor, string>> = {
  black: "#1d1d1f",
  brown: "#7a4a24",
  red: "#d23a2f",
  orange: "#ee8a1d",
  yellow: "#f4d130",
  green: "#2f9e4f",
  blue: "#2e64d6",
  violet: "#8a4fd0",
  grey: "#8e8e93",
  white: "#f5f5f5",
  gold: "#c8a043",
  silver: "#c0c4c8",
};
const LED_FILL: Readonly<Record<(typeof LED_COLORS)[number], string>> = {
  red: "#e5483d",
  orange: "#f08a2c",
  yellow: "#f3d03a",
  green: "#3fbf5f",
  blue: "#3b7ff0",
  white: "#eef2f6",
};
const LEAD = "#a7adb4";

type LedColor = (typeof LED_COLORS)[number];
const ledColorOf = (props: Part["props"]): LedColor =>
  (LED_COLORS as readonly string[]).includes(String(props.color))
    ? (props.color as LedColor)
    : "red";

/**
 * Shared paint for the view (drawn once; left out in Low-end mode, where bodies stay flat): one
 * radial gradient per LED colour for the glow of lit LEDs, a "sheen" that gives every body a soft
 * top light and a darker lower edge, and a "dome" highlight for round bodies (ADR 023 §4).
 */
export function GlowDefs() {
  return (
    <defs>
      <linearGradient id="bb-sheen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffffff" stopOpacity={0.38} />
        <stop offset="38%" stopColor="#ffffff" stopOpacity={0.06} />
        <stop offset="62%" stopColor="#000000" stopOpacity={0} />
        <stop offset="100%" stopColor="#000000" stopOpacity={0.22} />
      </linearGradient>
      <radialGradient id="bb-dome" cx="0.35" cy="0.3" r="0.75">
        <stop offset="0%" stopColor="#ffffff" stopOpacity={0.55} />
        <stop offset="35%" stopColor="#ffffff" stopOpacity={0.08} />
        <stop offset="100%" stopColor="#000000" stopOpacity={0.18} />
      </radialGradient>
      {LED_COLORS.map((c) => (
        <radialGradient key={c} id={`bb-glow-${c}`}>
          <stop offset="0%" stopColor="#ffffff" stopOpacity={0.9} />
          <stop offset="25%" stopColor={LED_FILL[c]} stopOpacity={0.85} />
          <stop offset="100%" stopColor={LED_FILL[c]} stopOpacity={0} />
        </radialGradient>
      ))}
    </defs>
  );
}

const lead = (x1: number, y1: number, x2: number, y2: number, color = LEAD, width = 14) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={width} strokeLinecap="round" />
);

function Marking({
  x,
  y,
  text,
  size = 46,
  light = true,
}: {
  x: number;
  y: number;
  text: string;
  size?: number;
  light?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      textAnchor="middle"
      dominantBaseline="central"
      fill={light ? "#e9ecef" : "#1d1d1f"}
      fontWeight={600}
      letterSpacing={2}
    >
      {text}
    </text>
  );
}

/** An axial body (resistor, diode, inductor, fuse) between pins 0 and `span` pitches. */
function Axial({
  span,
  children,
  fill,
  length = 2.6,
  height = 1,
  caps = false,
}: {
  span: number;
  children?: ReactNode;
  fill: string;
  length?: number;
  height?: number;
  /** Wider rounded ends, as on a carbon-film resistor. */
  caps?: boolean;
}) {
  const mid = (span * P) / 2;
  const half = (length * P) / 2;
  const hh = (height * P) / 2;
  const d = caps ? cappedBody(mid, half, hh) : roundBody(mid, half, hh);
  return (
    <>
      {lead(0, 0, span * P, 0)}
      <path d={d} fill={fill} stroke="#00000033" strokeWidth={6} />
      {children}
      <path d={d} fill="url(#bb-sheen)" />
    </>
  );
}

/** A pill from mid − half to mid + half, height 2·hh. */
function roundBody(mid: number, half: number, hh: number): string {
  const l = mid - half + hh;
  const r = mid + half - hh;
  return `M${l},${-hh} L${r},${-hh} A${hh},${hh} 0 0 1 ${r},${hh} L${l},${hh} A${hh},${hh} 0 0 1 ${l},${-hh} Z`;
}

/** A pill whose middle is 80 % as tall as its ends (the end caps of a carbon-film resistor). */
function cappedBody(mid: number, half: number, hh: number): string {
  const w = hh * 0.8;
  const l = mid - half + hh;
  const r = mid + half - hh;
  const cl = mid - half + half * 0.42;
  const cr = mid + half - half * 0.42;
  return [
    `M${l},${-hh} L${cl},${-hh} Q${cl + 20},${-w} ${cl + 40},${-w}`,
    `L${cr - 40},${-w} Q${cr - 20},${-w} ${cr},${-hh} L${r},${-hh}`,
    `A${hh},${hh} 0 0 1 ${r},${hh} L${cr},${hh} Q${cr - 20},${w} ${cr - 40},${w}`,
    `L${cl + 40},${w} Q${cl + 20},${w} ${cl},${hh} L${l},${hh}`,
    `A${hh},${hh} 0 0 1 ${l},${-hh} Z`,
  ].join(" ");
}

function bodyOf(footprint: Footprint, part: Pick<Part, "type" | "props">): ReactNode {
  const props = part.props;
  switch (footprint.body) {
    case "axial-resistor": {
      const bands = resistorBands(Number(props.resistance));
      const xs = [-0.75, -0.4, -0.05, 0.75];
      return (
        <Axial span={4} fill="#e8d3a6" caps>
          {bands?.map((band, i) => (
            <rect
              key={i}
              x={200 + (xs[i] ?? 0) * P - 12}
              y={-45}
              width={24}
              height={90}
              fill={BAND[band]}
            />
          ))}
        </Axial>
      );
    }
    case "axial-diode":
      return (
        <Axial span={4} fill="#26272b" length={2} height={0.9}>
          <rect x={200 + 0.6 * P} y={-40} width={22} height={80} fill="#c9ced4" />
        </Axial>
      );
    case "axial-glass-diode":
      return (
        <Axial
          span={4}
          fill={part.type === "diode.zener" ? "#e98d63" : "#f2a55c"}
          length={1.6}
          height={0.7}
        >
          <rect x={200 + 0.4 * P} y={-34} width={18} height={68} fill="#1d1d1f" />
        </Axial>
      );
    case "axial-inductor":
      return (
        <Axial span={3} fill="#4e8f6b" length={1.8} height={1}>
          <rect x={150 - 30} y={-50} width={16} height={100} fill="#d9d1b5" />
          <rect x={150 + 10} y={-50} width={16} height={100} fill="#d9d1b5" />
        </Axial>
      );
    case "axial-fuse":
      return (
        <>
          {lead(0, 0, 400, 0)}
          <rect
            x={60}
            y={-55}
            width={280}
            height={110}
            rx={50}
            fill="#dfeaf2"
            fillOpacity={0.6}
            stroke="#8ea4b5"
            strokeWidth={6}
          />
          <rect x={60} y={-55} width={60} height={110} rx={14} fill="#c5cbd1" />
          <rect x={280} y={-55} width={60} height={110} rx={14} fill="#c5cbd1" />
          <line x1={120} y1={0} x2={280} y2={0} stroke="#7d8790" strokeWidth={5} />
        </>
      );
    case "ceramic-capacitor":
      return (
        <>
          {lead(0, 0, 25, -60)}
          {lead(100, 0, 75, -60)}
          <ellipse
            cx={50}
            cy={-90}
            rx={85}
            ry={70}
            fill="#d98a3a"
            stroke="#00000033"
            strokeWidth={6}
          />
          <ellipse cx={50} cy={-90} rx={85} ry={70} fill="url(#bb-dome)" />
        </>
      );
    case "led": {
      const color = LED_FILL[ledColorOf(props)];
      return (
        <>
          {lead(0, 0, 25, -50)}
          {lead(100, 0, 75, -50)}
          {/* The cathode side is flat on a real LED. */}
          <path
            d="M-20,-50 A70,70 0 1 1 120,-50 L120,-40 L-20,-40 Z"
            fill={color}
            fillOpacity={0.88}
            stroke="#00000033"
            strokeWidth={6}
          />
          <path d="M-20,-50 A70,70 0 1 1 120,-50 L120,-40 L-20,-40 Z" fill="url(#bb-dome)" />
          <ellipse cx={30} cy={-105} rx={18} ry={26} fill="#ffffff" opacity={0.45} />
        </>
      );
    }
    case "led-rgb":
      return (
        <>
          {[0, 1, 2, 3].map((i) => lead(i * P, 0, 90 + i * 40, -50))}
          <path
            d="M40,-50 A110,110 0 1 1 260,-50 L260,-40 L40,-40 Z"
            fill="#f4f1ec"
            fillOpacity={0.92}
            stroke="#00000033"
            strokeWidth={6}
          />
          <circle cx={120} cy={-120} r={18} fill="#e5483d" opacity={0.6} />
          <circle cx={160} cy={-120} r={18} fill="#3fbf5f" opacity={0.6} />
          <circle cx={200} cy={-120} r={18} fill="#3b7ff0" opacity={0.6} />
          <path d="M40,-50 A110,110 0 1 1 260,-50 L260,-40 L40,-40 Z" fill="url(#bb-dome)" />
        </>
      );
    case "ldr":
      return (
        <>
          {lead(0, 0, 25, -60)}
          {lead(100, 0, 75, -60)}
          <circle cx={50} cy={-95} r={75} fill="#e3a95b" stroke="#00000033" strokeWidth={6} />
          <path d="M5,-115 h70 v20 h-70 v20 h70" fill="none" stroke="#8d4a1e" strokeWidth={10} />
          <circle cx={50} cy={-95} r={75} fill="url(#bb-dome)" />
        </>
      );
    case "ntc":
      return (
        <>
          {lead(0, 0, 35, -60)}
          {lead(100, 0, 65, -60)}
          <ellipse
            cx={50}
            cy={-90}
            rx={55}
            ry={50}
            fill="#25364a"
            stroke="#00000033"
            strokeWidth={6}
          />
          <ellipse cx={50} cy={-90} rx={55} ry={50} fill="url(#bb-dome)" />
        </>
      );
    case "trimmer":
      return (
        <>
          <rect
            x={-40}
            y={-190}
            width={280}
            height={180}
            rx={20}
            fill="#2d63c8"
            stroke="#00000033"
            strokeWidth={6}
          />
          <circle cx={100} cy={-100} r={60} fill="#f2f2f2" />
          <rect x={92} y={-150} width={16} height={100} fill="#2d63c8" rx={6} />
        </>
      );
    case "tactile-button":
      return (
        <>
          {lead(0, 0, 0, -40)}
          {lead(200, 0, 200, -40)}
          <rect x={-20} y={-190} width={240} height={170} rx={16} fill="#2b2c30" />
          <rect x={-20} y={-190} width={240} height={170} rx={16} fill="url(#bb-sheen)" />
          <circle
            cx={100}
            cy={-105}
            r={52}
            fill={footprint.marking === "NC" ? "#c9463d" : "#4a4c52"}
            stroke="#00000055"
            strokeWidth={6}
          />
        </>
      );
    case "slide-switch":
      return (
        <>
          <rect x={-50} y={-90} width={200} height={90} rx={10} fill="#2b2c30" />
          <rect
            x={props.closed === true ? 60 : -10}
            y={-140}
            width={50}
            height={60}
            rx={8}
            fill="#8e9399"
          />
        </>
      );
    case "to92":
      return (
        <>
          {lead(0, 0, 40, -40)}
          {lead(100, 0, 100, -40)}
          {lead(200, 0, 160, -40)}
          {/* Flat face towards the viewer, round back away. */}
          <path d="M-40,-30 L240,-30 L240,-70 A140,90 0 0 0 -40,-70 Z" fill="#26272b" />
          <path d="M-40,-30 L240,-30 L240,-70 A140,90 0 0 0 -40,-70 Z" fill="url(#bb-sheen)" />
          <Marking x={100} y={-70} text={footprint.marking ?? ""} size={34} />
        </>
      );
    case "to220":
      return (
        <>
          {[0, 1, 2].map((i) => lead(i * P, 0, i * P, -60, LEAD, 20))}
          <rect x={-50} y={-330} width={300} height={130} rx={6} fill="#c5cbd1" />
          <circle cx={100} cy={-265} r={34} fill="#7d858d" />
          <rect x={-50} y={-330} width={300} height={130} rx={6} fill="url(#bb-sheen)" />
          <rect x={-50} y={-210} width={300} height={160} rx={6} fill="#26272b" />
          <rect x={-50} y={-210} width={300} height={160} rx={6} fill="url(#bb-sheen)" />
          <Marking x={100} y={-130} text={footprint.marking ?? ""} size={52} />
        </>
      );
    case "sot223-breakout":
      return (
        <>
          <rect x={-55} y={-240} width={310} height={270} rx={18} fill="#1f5fa8" />
          <rect x={30} y={-200} width={140} height={100} rx={6} fill="#26272b" />
          <Marking x={100} y={-50} text={footprint.marking ?? ""} size={34} />
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={i * P} cy={0} r={26} fill="#d8b45a" />
          ))}
        </>
      );
    case "dip":
    case "relay":
    case "seven-segment": {
      const { minX, minY, maxX, maxY } = footprint.bounds;
      const x = minX * P;
      const y = minY * P;
      const width = (maxX - minX) * P;
      const height = (maxY - minY) * P;
      const fill =
        footprint.body === "relay" ? "#2f6fd0" : footprint.body === "dip" ? "#26272b" : "#3a3b40";
      return (
        <>
          <rect x={x} y={y} width={width} height={height} rx={14} fill={fill} />
          <rect x={x} y={y} width={width} height={height} rx={14} fill="url(#bb-sheen)" />
          {footprint.body === "dip" ? (
            <circle cx={x + 30} cy={y + height / 2} r={22} fill="#3d3f45" />
          ) : null}
          {footprint.body === "seven-segment" ? (
            <SegmentsOutline cx={x + width / 2} cy={y + height / 2} />
          ) : (
            <Marking
              x={x + width / 2}
              y={y + height / 2}
              text={footprint.marking ?? (footprint.body === "relay" ? "RELAY" : "")}
              size={footprint.body === "relay" ? 60 : 50}
            />
          )}
        </>
      );
    }
    case "buzzer":
      return (
        <>
          <circle cx={150} cy={-90} r={190} fill="#26272b" />
          <circle cx={150} cy={-90} r={190} fill="url(#bb-dome)" />
          <circle cx={150} cy={-90} r={30} fill="#55575d" />
          <Marking x={0} y={-150} text="+" size={70} />
        </>
      );
    case "oled-module": {
      const { minX, minY, maxX, maxY } = footprint.bounds;
      return (
        <>
          <rect
            x={minX * P}
            y={minY * P}
            width={(maxX - minX) * P}
            height={(maxY - minY) * P}
            rx={24}
            fill="#17406d"
          />
          {[minX * P + 75, maxX * P - 75].flatMap((cx) =>
            [minY * P + 75, maxY * P - 75].map((cy) => (
              <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={42} fill="#0e2a48" stroke="#d8b45a" />
            )),
          )}
          <rect
            x={((minX + maxX) / 2) * P - 480}
            y={-800}
            width={960}
            height={610}
            rx={10}
            fill="#111419"
          />
          {Object.entries(footprint.pins).map(([id, [px]]) => (
            <Marking
              key={id}
              x={px * P}
              y={-90}
              text={id.toUpperCase()}
              size={id.length > 3 ? 28 : 36}
            />
          ))}
        </>
      );
    }
    case "lcd-module": {
      const { minX, minY, maxX, maxY } = footprint.bounds;
      return (
        <>
          <rect
            x={minX * P}
            y={minY * P}
            width={(maxX - minX) * P}
            height={(maxY - minY) * P}
            rx={24}
            fill="#1f6b3c"
          />
          {[minX * P + 90, maxX * P - 90].flatMap((cx) =>
            [minY * P + 90, maxY * P - 90].map((cy) => (
              <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={56} fill="#123f23" stroke="#d8b45a" />
            )),
          )}
          <rect x={150 - 1400} y={-1230} width={2800} height={960} rx={20} fill="#15171b" />
          {Object.entries(footprint.pins).map(([id, [px]]) => (
            <Marking key={id} x={px * P} y={-90} text={id.toUpperCase()} size={36} light />
          ))}
        </>
      );
    }
    case "servo":
      return (
        <>
          {Object.entries(SERVO_WIRES).map(([id, wire], i) => (
            <path
              key={id}
              d={`M${i * P} 0C${i * P} -170 ${60 + i * 40} -170 ${60 + i * 40} -330`}
              fill="none"
              stroke={wire}
              strokeWidth={26}
              strokeLinecap="round"
            />
          ))}
          <rect x={-380} y={-690} width={960} height={260} rx={26} fill="#184f9e" />
          <circle cx={-310} cy={-560} r={32} fill="#0c2a57" />
          <circle cx={510} cy={-560} r={32} fill="#0c2a57" />
          <rect x={-230} y={-810} width={660} height={500} rx={34} fill="#2567c4" />
          <circle cx={SERVO_AXIS.x} cy={SERVO_AXIS.y} r={190} fill="#1d58ab" />
          <Marking x={-60} y={-400} text="SERVO" size={52} light />
        </>
      );
    case "nano-board": {
      const { minX, minY, maxX, maxY } = footprint.bounds;
      const holes = [
        ...Object.entries(footprint.pins),
        ...(footprint.also ?? []).map(({ pin, at }) => [pin, at] as const),
      ];
      return (
        <>
          <rect
            x={minX * P}
            y={minY * P}
            width={(maxX - minX) * P}
            height={(maxY - minY) * P}
            rx={30}
            fill="#12646b"
          />
          {/* USB socket, reset button, the chip on its corner, the "L" LED. */}
          <rect x={-210} y={-455} width={330} height={310} rx={16} fill="#c9ced4" />
          <rect x={-210} y={-430} width={240} height={260} rx={10} fill="#aeb5bc" />
          <rect x={880} y={-350} width={110} height={100} rx={14} fill="#d9dde2" />
          <circle cx={935} cy={-300} r={28} fill="#26292e" />
          <rect
            x={-120}
            y={-120}
            width={240}
            height={240}
            rx={10}
            transform="translate(560 -300) rotate(45)"
            fill="#1c1e22"
          />
          <rect x={1110} y={-330} width={60} height={34} rx={6} fill="#f1e6b8" />
          <Marking x={1140} y={-255} text="L" size={36} light />
          <Marking x={1290} y={-300} text={footprint.marking ?? ""} size={56} light />
          {holes.map(([id, [px, py]]) => (
            <Marking
              key={`${id},${px},${py}`}
              x={px * P}
              y={py * P + (py < 0 ? 62 : -62)}
              text={id === "V5" ? "5V" : id === "V3V3" ? "3V3" : id === "RESET" ? "RST" : id}
              size={id.length > 3 && id !== "V3V3" && id !== "RESET" ? 26 : 32}
              light
            />
          ))}
        </>
      );
    }
    case "pico-board": {
      const { minX, minY, maxX, maxY } = footprint.bounds;
      const holes = [
        ...Object.entries(footprint.pins),
        ...(footprint.also ?? []).map(({ pin, at }) => [pin, at] as const),
      ];
      return (
        <>
          <rect
            x={minX * P}
            y={minY * P}
            width={(maxX - minX) * P}
            height={(maxY - minY) * P}
            rx={26}
            fill="#1f6b45"
          />
          {/* USB socket, BOOTSEL button, the chip and its flash, the LED beside GP0. */}
          <rect x={-110} y={-500} width={250} height={300} rx={16} fill="#c9ced4" />
          <rect x={-110} y={-475} width={170} height={250} rx={10} fill="#aeb5bc" />
          <rect x={330} y={-560} width={130} height={100} rx={14} fill="#d9dde2" />
          <circle cx={395} cy={-510} r={30} fill="#f3f4f6" />
          <rect x={560} y={-420} width={130} height={110} rx={8} fill="#1c1e22" />
          <rect x={860} y={-490} width={280} height={280} rx={12} fill="#1c1e22" />
          <circle cx={905} cy={-255} r={12} fill="#3a3d43" />
          <rect x={215} y={-215} width={60} height={34} rx={6} fill="#dff5d0" />
          <Marking x={1420} y={-350} text={footprint.marking ?? ""} size={84} light />
          {holes.map(([id, [px, py]]) => (
            <Marking
              key={`${id},${px},${py}`}
              x={px * P}
              y={py * P + (py < 0 ? 58 : -58)}
              text={PICO_LABELS[id] ?? id.replace("GP", "")}
              size={id.length > 3 || PICO_LABELS[id] ? 25 : 34}
              light
            />
          ))}
        </>
      );
    }
    case "esp32-board": {
      const { minX, minY, maxY } = footprint.bounds;
      const holes = [
        ...Object.entries(footprint.pins),
        ...(footprint.also ?? []).map(({ pin, at }) => [pin, at] as const),
      ];
      return (
        <>
          <rect
            x={minX * P}
            y={minY * P}
            width={19 * P}
            height={(maxY - minY) * P}
            rx={30}
            fill="#24262b"
          />
          {/* USB socket between its two buttons, the USB chip, the regulator, the LED on GPIO 2. */}
          <rect x={-90} y={-600} width={220} height={300} rx={16} fill="#c9ced4" />
          <rect x={-90} y={-575} width={150} height={250} rx={10} fill="#aeb5bc" />
          {[-760, -240].map((y) => (
            <g key={y}>
              <rect x={-20} y={y} width={120} height={100} rx={12} fill="#d9dde2" />
              <circle cx={40} cy={y + 50} r={28} fill="#3a3d43" />
            </g>
          ))}
          <rect x={300} y={-550} width={200} height={200} rx={10} fill="#111316" />
          <rect x={600} y={-720} width={110} height={170} rx={8} fill="#111316" />
          <rect x={600} y={-330} width={60} height={34} rx={6} fill="#bcd4ff" />
          {/* The module: its metal cover, and the antenna that reaches past the board. */}
          <rect x={860} y={-805} width={1210} height={710} rx={10} fill="#15171b" />
          <rect x={890} y={-775} width={820} height={650} rx={14} fill="#c5cad1" />
          <path
            d="M1780 -740 H2010 V-650 H1800 V-560 H2010 V-470 H1800 V-380 H2010 V-290 H1800 V-180"
            fill="none"
            stroke="#b9975a"
            strokeWidth={26}
          />
          <Marking x={1300} y={-430} text={footprint.marking ?? ""} size={120} />
          {holes.map(([id, [px, py]]) => (
            <Marking
              key={`${id},${px},${py}`}
              x={px * P}
              y={py * P + (py < 0 ? 58 : -58)}
              text={id === "V5" ? "5V" : id === "V3V3" ? "3V3" : id.replace("IO", "")}
              size={id === "V3V3" || id === "GND" ? 27 : 34}
              light
            />
          ))}
        </>
      );
    }
    case "leads":
      return <Leads footprint={footprint} />;
    default:
      return null;
  }
}

/** Pin names that do not fit as they are; GP numbers stand alone, as on the board's back. */
const PICO_LABELS: Readonly<Record<string, string>> = {
  GND: "GND",
  VBUS: "VBUS",
  VSYS: "VSYS",
  EN3V3: "EN",
  V3V3: "3V3",
  AREF: "VREF",
  RUN: "RUN",
};

function SegmentsOutline({ cx, cy }: { cx: number; cy: number }) {
  const s = 1.3;
  const seg = (x: number, y: number, w: number, h: number, key: string) => (
    <rect
      key={key}
      x={cx + x * s}
      y={cy + y * s}
      width={w * s}
      height={h * s}
      rx={8}
      fill="#55575d"
    />
  );
  return (
    <g transform={`skewX(-8)`} style={{ transformOrigin: `${cx}px ${cy}px` }}>
      {seg(-60, -140, 120, 22, "a")}
      {seg(60, -125, 22, 115, "b")}
      {seg(60, 10, 22, 115, "c")}
      {seg(-60, 120, 120, 22, "d")}
      {seg(-82, 10, 22, 115, "e")}
      {seg(-82, -125, 22, 115, "f")}
      {seg(-60, -11, 120, 22, "g")}
    </g>
  );
}

const DEVICE_LABEL: Readonly<Record<NonNullable<Footprint["device"]>, string>> = {
  battery: "BATTERY",
  supply: "SUPPLY",
  "current-source": "I SOURCE",
  generator: "XFG",
  meter: "XMM",
  scope: "XSC",
  motor: "MOTOR",
  ground: "GND",
  board: "BOARD",
};
const LEAD_COLOR: Readonly<Record<string, string>> = {
  "+": "#d23a2f",
  out: "#d23a2f",
  "-": "#1d1d1f",
  in: "#1d1d1f",
  com: "#1d1d1f",
  "1": "#1d1d1f",
  a: "#e3b21f",
  b: "#2fa6d6",
  c: "#d9479a",
  d: "#3fbf5f",
};

/** A device off the board with its wire leads ending in the pins. */
function Leads({ footprint }: { footprint: Footprint }) {
  const pins = Object.entries(footprint.pins);
  const { minX, maxX } = footprint.bounds;
  const boxX = minX * P;
  const boxW = (maxX - minX) * P;
  const device = footprint.device ?? "supply";
  const ground = device === "ground";
  /** The Mega's leads end in two rows: the box stands above the upper one. */
  const top = Math.min(...pins.map(([, [, py]]) => py)) * P;
  return (
    <>
      {pins.map(([id, [px, py]]) => (
        <path
          key={id}
          d={
            py * P === top
              ? `M${px * P},${top} V${top - 300}`
              : `M${px * P},${py * P} C${px * P},${py * P - 120} ${px * P + 50},${py * P - 60} ${px * P + 50},${py * P - 200} V${top - 300}`
          }
          fill="none"
          stroke={LEAD_COLOR[id] ?? "#7d858d"}
          strokeWidth={22}
          strokeLinecap="round"
        />
      ))}
      <rect
        x={boxX}
        y={top - 480}
        width={boxW}
        height={190}
        rx={30}
        fill={
          ground
            ? "#1d1d1f"
            : device === "battery"
              ? "#2b2c30"
              : device === "board"
                ? "#1f5f54"
                : "#d9dde2"
        }
        stroke="#00000044"
        strokeWidth={6}
      />
      <Marking
        x={boxX + boxW / 2}
        y={top - 385}
        text={footprint.marking ?? DEVICE_LABEL[device]}
        size={ground ? 60 : 48}
        light={ground || device === "battery" || device === "board"}
      />
    </>
  );
}

/** A servo's wires, in the order of its plug: brown (GND), red, orange (signal). */
const SERVO_WIRES = { gnd: "#6b3f22", vcc: "#cf3a2c", sig: "#ee8a1d" } as const;
/** Where its horn turns. */
const SERVO_AXIS = { x: 230, y: -560 } as const;

/** The viewing area of a 1602 display: 64.5 × 16 mm. */
const LCD_GLASS = { x: 150 - 1270, y: -1070, width: 2540, height: 630 } as const;

/** The lit area of the 0.96" OLED module: 21.7 × 10.9 mm. */
const OLED_GLASS = { y: -735, width: 854, height: 427 } as const;

/** One part at its board placement; `selected` draws the outline. */
export const PartArt = memo(function PartArt({
  part,
  selected,
  ghost = false,
  glow = 0,
  screen,
  angle,
}: {
  part: Pick<Part, "id" | "type" | "name" | "props" | "board">;
  selected: boolean;
  ghost?: boolean;
  /** How brightly an LED shines in the DC result, 0…1 (drawn as light around the dome). */
  glow?: number;
  /** What a display shows while the circuit runs. */
  screen?: DeviceScreen | undefined;
  /** Where a servo's horn stands (rad); at rest it points up. */
  angle?: number | undefined;
}) {
  const footprint = footprintFor(part.type);
  if (!footprint || !part.board) return null;
  const { x, y, rotation } = part.board;
  const { minX, minY, maxX, maxY } = footprint.bounds;
  // The label sits above the body, turned with the part but kept readable.
  const [lx, ly] = rotateOffset([(minX + maxX) / 2, minY - 0.55], rotation);
  return (
    <g data-board-part={part.id} opacity={ghost ? 0.6 : 1} className="bb-part">
      <g transform={`translate(${x} ${y}) rotate(${rotation})`}>
        {bodyOf(footprint, part)}
        {footprint.body === "lcd-module" ? (
          <LcdPicture
            screen={screen}
            color={LCD_COLORS.find((known) => known === part.props.color) ?? "blue"}
            {...LCD_GLASS}
          />
        ) : null}
        {footprint.body === "servo" ? (
          <g
            data-servo-horn={angle === undefined ? undefined : ((angle * 180) / Math.PI).toFixed(1)}
            transform={`translate(${SERVO_AXIS.x} ${SERVO_AXIS.y}) rotate(${angle === undefined ? -90 : (-angle * 180) / Math.PI})`}
          >
            <path
              d="M0 -80L400 -36a36 36 0 0 1 0 72L0 80a80 80 0 0 1 0 -160z"
              fill="#f2f4f6"
              stroke="#b9c0c7"
              strokeWidth={8}
            />
            <circle r={34} fill="#9aa2aa" />
            {[190, 270, 350].map((cx) => (
              <circle key={cx} cx={cx} r={13} fill="#9aa2aa" />
            ))}
          </g>
        ) : null}
        {screen && footprint.body === "oled-module" ? (
          <OledPicture
            screen={screen}
            color={OLED_COLORS.find((known) => known === part.props.color) ?? "white"}
            x={((minX + maxX) / 2) * P - OLED_GLASS.width / 2}
            {...OLED_GLASS}
          />
        ) : null}
        {glow > 0 && part.type === "led" ? (
          <circle
            cx={50}
            cy={-95}
            r={190}
            fill={`url(#bb-glow-${ledColorOf(part.props)})`}
            opacity={Math.min(1, 0.25 + 0.75 * glow)}
            pointerEvents="none"
          />
        ) : null}
        {[
          ...Object.entries(footprint.pins),
          ...(footprint.also ?? []).map(({ pin, at }) => [pin, at] as const),
        ].map(([id, [px, py]]) => (
          <circle
            key={`${id},${px},${py}`}
            cx={px * P}
            cy={py * P}
            r={20}
            fill="#c3c8ce"
            stroke="#6f777f"
            strokeWidth={5}
          />
        ))}
        {selected ? (
          <rect
            x={minX * P - 40}
            y={minY * P - 40}
            width={(maxX - minX) * P + 80}
            height={(maxY - minY) * P + 80}
            rx={30}
            className="bb-selection"
          />
        ) : null}
      </g>
      <text
        x={x + lx * P}
        y={y + ly * P}
        fontSize={52}
        fontWeight={600}
        textAnchor="middle"
        className="bb-designator"
      >
        {part.name}
      </text>
    </g>
  );
});

const JUMPER_FILL: Readonly<Record<JumperColor, string>> = {
  red: "#d9473f",
  black: "#26292e",
  blue: "#3c6fd1",
  green: "#3aa35b",
  yellow: "#e2bd3a",
  orange: "#ee8a1d",
  white: "#e9ebee",
  purple: "#8e5bd0",
};

/** A jumper wire: an insulated wire between two holes, with bare metal ends. */
export const JumperArt = memo(function JumperArt({
  jumper,
  selected = false,
  ghost = false,
}: {
  readonly jumper: Jumper;
  readonly selected?: boolean;
  readonly ghost?: boolean;
}) {
  const [ax, ay] = jumper.a;
  const [bx, by] = jumper.b;
  return (
    <g className="bb-jumper" data-jumper={jumper.id} opacity={ghost ? 0.7 : 1}>
      {selected ? (
        <line
          x1={ax}
          y1={ay}
          x2={bx}
          y2={by}
          strokeWidth={100}
          strokeLinecap="round"
          className="bb-selection-line"
        />
      ) : null}
      <line
        x1={ax}
        y1={ay}
        x2={bx}
        y2={by}
        stroke="#00000055"
        strokeWidth={56}
        strokeLinecap="round"
        transform="translate(6 8)"
      />
      {/* A light edge so dark wires show on the dark board too. */}
      <line
        x1={ax}
        y1={ay}
        x2={bx}
        y2={by}
        stroke="#c9ced4"
        strokeWidth={60}
        strokeLinecap="round"
      />
      <line
        x1={ax}
        y1={ay}
        x2={bx}
        y2={by}
        stroke={JUMPER_FILL[jumper.color]}
        strokeWidth={50}
        strokeLinecap="round"
      />
      <circle cx={ax} cy={ay} r={14} fill={LEAD} />
      <circle cx={bx} cy={by} r={14} fill={LEAD} />
    </g>
  );
});
