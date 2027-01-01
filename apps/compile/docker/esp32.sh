#!/bin/sh
# Prepares the compiler of the virtual ESP32 in the image (ADR 045 §1). Runs as root, after COPY of the platform.
set -eu
wasm=/opt/robosim/wasm
platform=/home/compiler/Arduino/hardware/robosim/esp32
out=/opt/robosim/esp32
mkdir -p "$out/scan"

# Empty stand-ins for the headers of the C++ library (platform.txt, recipe.preproc.macros).
for header in "$wasm"/share/wasi-sysroot/include/c++/v1/*; do
  name="$(basename "$header")"
  case "$name" in *.* | __*) ;; *) [ -f "$header" ] && : > "$out/scan/$name" ;; esac
done
test -f "$out/scan/vector"

# Arduino.h compiled once: 0.9 s instead of 12.6 s for a sketch on 0.1 CPU. The flags are platform.txt's.
flag() { sed -n "s/^build\.$1=//p" "$platform/platform.txt"; }
# shellcheck disable=SC2046 # the flags are words
"$wasm/bin/clang++" $(flag target) $(flag checks) $(flag cpp) $(flag defines) \
  -I"$platform/cores/esp32" -I"$platform/variants/devkit" \
  -x c++-header "$platform/cores/esp32/Arduino.h" -o "$out/Arduino.pch"
