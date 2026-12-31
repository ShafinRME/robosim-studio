/**
 * Python for CodeMirror (ADR 041 §7): the Python grammar, and completion of what a Pico program
 * mostly uses from MicroPython's `machine` and `time`, each with a short explanation. The grammar's
 * own completions (keywords, built-ins, the file's names) come beside them.
 */
import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { globalCompletion, localCompletionSource, python } from "@codemirror/lang-python";
import { indentUnit, syntaxTree } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";

const word = (label: string, detail: string, info: string, type = "function"): Completion => ({
  label,
  detail,
  info,
  type,
  boost: 1,
});

/** After a dot: the methods of a Pin, PWM and ADC. */
const MEMBERS: readonly Completion[] = [
  word("on", "()", "Pin: sets the output to 1 (3.3 V).", "method"),
  word("off", "()", "Pin: sets the output to 0 (0 V).", "method"),
  word("toggle", "()", "Pin: turns the output over.", "method"),
  word("value", "([x])", "Pin: reads 0 or 1; with x, sets the output.", "method"),
  word("irq", "(handler, trigger)", "Pin: calls handler(pin) when the level changes.", "method"),
  word("freq", "([hz])", "PWM: the frequency in Hz, the same for both pins of a pair.", "method"),
  word("duty_u16", "([x])", "PWM: the share of each period that is on, 0 to 65535.", "method"),
  word("deinit", "()", "PWM: stops it.", "method"),
  word("read_u16", "()", "ADC: the voltage as 0 to 65535 (65535 is 3.3 V).", "method"),
  word("OUT", "", "Pin.OUT: the pin drives the circuit.", "constant"),
  word("IN", "", "Pin.IN: the pin reads the circuit.", "constant"),
  word("PULL_UP", "", "Pin.PULL_UP: 60 kΩ to 3.3 V holds an open input at 1.", "constant"),
  word("PULL_DOWN", "", "Pin.PULL_DOWN: 60 kΩ to GND holds an open input at 0.", "constant"),
  word("IRQ_RISING", "", "Pin.IRQ_RISING: from 0 to 1.", "constant"),
  word("IRQ_FALLING", "", "Pin.IRQ_FALLING: from 1 to 0.", "constant"),
];

const WORDS: readonly Completion[] = [
  word("Pin", "(id, mode, pull)", 'machine: a pin, e.g. Pin(15, Pin.OUT) or Pin("LED", Pin.OUT).'),
  word("PWM", "(Pin(id))", "machine: a pin switched on and off quickly, to dim or drive a motor."),
  word("ADC", "(Pin(id))", "machine: reads a voltage on GP26, GP27 or GP28."),
  word("Timer", "()", "machine: calls a function again and again without stopping the program."),
  word("machine", "", "The chip: Pin, PWM, ADC, Timer, reset(), freq().", "namespace"),
  word("sleep", "(seconds)", "time: waits, e.g. sleep(0.5)."),
  word("sleep_ms", "(ms)", "time: waits milliseconds."),
  word("sleep_us", "(us)", "time: waits microseconds."),
  word("ticks_ms", "()", "time: a millisecond counter; compare with ticks_diff."),
  word("ticks_us", "()", "time: a microsecond counter; compare with ticks_diff."),
  word("ticks_diff", "(new, old)", "time: the ticks from old to new, right also when they wrap."),
];

const quiet = (context: CompletionContext) =>
  /Comment|String/.test(syntaxTree(context.state).resolveInner(context.pos, -1).name);

/** MicroPython's words, and after a dot the methods of its pins. */
export function microPythonCompletions(context: CompletionContext): CompletionResult | null {
  if (quiet(context)) return null;
  const member = context.matchBefore(/\w\.\w*$/);
  if (member) return { from: member.from + 2, options: MEMBERS, validFor: /^\w*$/ };
  const typed = context.matchBefore(/\w+$/);
  if (!typed && !context.explicit) return null;
  return { from: typed?.from ?? context.pos, options: WORDS, validFor: /^\w*$/ };
}

/** Everything the editor needs to read and write a Pico's Python files. */
export function pythonLanguage(): Extension {
  return [
    python(),
    indentUnit.of("    "),
    EditorState.tabSize.of(4),
    autocompletion({
      override: [microPythonCompletions, localCompletionSource, globalCompletion],
      icons: false,
      maxRenderedOptions: 40,
    }),
  ];
}
