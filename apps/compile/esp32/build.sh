#!/bin/sh
# Compiles every sketch in /src/sketches to /out/<name>.wasm (ADR 045). Runs in the toolchain image.
set -eu
bin=/opt/wasm/bin
tmp=$(mktemp -d)
flags="--target=wasm32-wasip1 -O2 -fno-exceptions -fno-rtti -std=gnu++2b -Wall -Wextra -I/src/core"

"$bin/clang++" $flags -c /src/core/core.cpp -o "$tmp/core.o"

for sketch in /src/sketches/*.ino; do
  name=$(basename "$sketch" .ino)
  # Stand-in for the prototypes arduino-cli writes (Day 52).
  {
    echo '#include <Arduino.h>'
    sed -n 's/^\([a-z][a-z ]* [a-zA-Z_]*([^)]*)\) {.*$/\1;/p' "$sketch"
    echo "#line 1 \"$name.ino\""
    cat "$sketch"
  } > "$tmp/$name.cpp"
  # The time check: one call at each branch, also in the simplest loop (no-prune).
  "$bin/clang++" $flags -fsanitize-coverage=edge,trace-pc,no-prune -c "$tmp/$name.cpp" -o "$tmp/$name.o"
  # The stack lies first in memory, so that running over its end is an error and not a wrong value.
  "$bin/clang++" --target=wasm32-wasip1 -nostartfiles "$tmp/$name.o" "$tmp/core.o" -o "$tmp/$name.wasm" \
    -Wl,--no-entry -Wl,--strip-all -Wl,--export=rs_budget -Wl,--export=rs_saved \
    -Wl,--stack-first -Wl,-z,stack-size=65536 -Wl,--initial-memory=1048576 -Wl,--max-memory=1048576
  "$bin/wasm-opt" --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
    --enable-sign-ext --enable-mutable-globals --enable-reference-types --enable-multivalue \
    -O2 --inlining-optimizing --asyncify --pass-arg=asyncify-imports@robosim.wait -O1 \
    "$tmp/$name.wasm" -o "/out/$name.wasm"
  echo "$name.wasm $(wc -c < "/out/$name.wasm") bytes"
done
