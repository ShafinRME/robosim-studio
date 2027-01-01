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
    "#pragma once",
    '#pragma clang diagnostic ignored "-Wall"',
    "long n = 1'000'000; /* #include </etc/passwd> */",
    "char c = L'\"'; /* #include </etc/passwd> */",
    'auto page = R"(<p>"/* */"</p>)";',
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
    // Text that only looks like the start of a comment must not hide the line after it.
    ['auto s = R"(" /* )";\n#include </etc/passwd>', "not allowed"],
    ['auto s = u8R"x(" /* )x";\n#include </etc/passwd>', "not allowed"],
    ['auto s = R"(\n" /* )";\n#include </etc/passwd>', "not allowed"],
    ["int a = 1'0; auto s = \"'/*\";\n#include </etc/passwd>", "not allowed"],
    ["int a = 0x1'F; auto s = \"'/*\";\n#include </etc/passwd>", "not allowed"],
    // clang (the ESP32)
    ["#if __has_embed(</etc/shadow>)\n#endif", "__has_embed"],
    ["#pragma clang module import secret", "#pragma clang module"],
    ["#pragma clang __debug crash", "#pragma clang __debug"],
    ["#pragma clang include_instead(</etc/passwd>)", "#pragma clang include_instead"],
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
