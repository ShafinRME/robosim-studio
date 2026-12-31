#!/bin/sh
# After the Pico core and the libraries are built (ADR 042 §8): takes out what only building them needed.
# arduino-cli walks through every file of the core at each compile, 13,884 of them; a sketch needs the
# headers for this one chip, and the core as it lies built in the cache.
set -eu
core="$(ls -d "$HOME"/.arduino15/packages/rp2040/hardware/rp2040/*)"

find "$core/pico-sdk" "$core/FreeRTOS-Kernel" "$core/ArduinoCore-API" -type f \
  ! -name '*.h' ! -name '*.hpp' ! -name '*.inc' ! -name '*.ld' ! -name '*.pio' ! -iname 'LICENSE*' -delete
for variant in "$core"/variants/*; do
  case "$(basename "$variant")" in rpipico | generic) ;; *) rm -rf "$variant" ;; esac
done
(
  cd "$core/pico-sdk"
  rm -rf test src/rp2350
  cd lib/btstack
  rm -rf test example port platform chipset 3rd-party
)
rm -rf "$core/tools"
find "$core/pico-sdk/src/boards/include/boards" -type f ! -name 'pico*' -delete
find "$core" -type d -empty -delete

# The core in the cache must still count as up to date, or every sketch would build it again.
mkdir -p /tmp/trim/trim
printf '#include <Servo.h>\nvoid setup() {}\nvoid loop() { delay(1); }\n' > /tmp/trim/trim/trim.ino
arduino-cli compile -v --fqbn "$PICO_FQBN" --warnings default \
  --build-property "compiler.path=/opt/robosim/limits/" /tmp/trim/trim > /tmp/trim/log
grep -q '^Using precompiled core' /tmp/trim/log
rm -rf /tmp/trim "$HOME/.cache/arduino/sketches"
