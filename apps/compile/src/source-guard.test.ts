import { describe, expect, it } from "vitest";

import { checkSource, stripComments, UnsafeSourceError } from "./source-guard.ts";

const check = (content: string) => () => checkSource({ name: "s.ino", content });

describe("source guard", () => {
  it.each([
    "#include <Arduino.h>",
    '#include "motor.h"',
    "#include <avr/io.h>",
    "  #  include <util/delay.h>",
    '#include "lib/config.h"',
    "#if __has_include(<Servo.h>)\n#endif",
    'const char* s = "#include </etc/passwd>";', // only text in a string
    "// #include </etc/passwd>",
    "/* #include </etc/passwd> */",
    "int x = 5; // see include notes",
  ])("lets %j through", (content) => {
    expect(check(content)).not.toThrow();
  });

  it.each([
    ["#include </etc/passwd>", "not allowed"],
    ['#include "/proc/self/environ"', "not allowed"],
    ['#include "../../secret.h"', "not allowed"],
    ['#include "a/../../b.h"', "not allowed"],
    ['#include "C:/Windows/win.ini"', "not allowed"],
    ['#include "a\\\\b.h"', "not allowed"],
    ["#include_next </etc/hosts>", "not allowed"],
    ["#import </etc/hosts>", "not allowed"],
    ["#embed </etc/hosts>", "not allowed"],
    ["%:include </etc/hosts>", "not allowed"], // digraph for #
    ["#/* gap */include </etc/hosts>", "not allowed"],
    ["#inc\\\nlude </etc/hosts>", "not allowed"], // line splice
    ["#define P </etc/hosts>\n#include P", "must name a header"],
    ['asm(".incbin \\"/etc/passwd\\"");', ".incbin and .include"],
    ['asm(".include \\"/etc/passwd\\"");', ".incbin and .include"],
    ["#if __has_include(</etc/shadow>)\n#endif", "__has_include"],
    ['#pragma GCC dependency "/etc/passwd"', "GCC dependency"],
    ['_Pragma("GCC dependency \\"/etc/passwd\\"")', "_Pragma"],
  ])("refuses %j", (content, message) => {
    expect(check(content)).toThrow(UnsafeSourceError);
    expect(check(content)).toThrow(message);
  });

  it("names the right line, also after a line splice", () => {
    expect(check("int a;\nint b = 1 + \\\n 2;\n#include </etc/hosts>")).toThrow("s.ino, line 4");
    expect(check("/* one\ntwo\n*/\n#include </etc/hosts>")).toThrow("s.ino, line 4");
  });

  it("strips comments without touching strings", () => {
    expect(stripComments('a // x\nb /* y */ c "/* z */"')).toBe('a  \nb   c "/* z */"');
  });
});
