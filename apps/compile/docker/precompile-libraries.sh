#!/bin/sh
# Compiles the installed Arduino libraries once, at image build (ADR 031, Day 42): on a 0.1-CPU
# instance a sketch with the Adafruit display library took 40-49 s, nearly all of it for the library.
# arduino-cli links src/<mcu>/lib<name>.a instead of compiling the sources when library.properties
# says "precompiled=full"; for a chip without such a file it still compiles them.
set -eu
libraries="$HOME/Arduino/libraries"
mcu=atmega328p
work="$(mktemp -d)"
mkdir "$work/all"

# The "src" layout is the only one with precompiled files.
for library in "$libraries"/*; do
  [ -d "$library/src" ] && continue
  mkdir "$library/src"
  mv "$library"/*.h "$library"/*.cpp "$library/src/"
done

for header in Adafruit_GFX Adafruit_SSD1306 Adafruit_BusIO_Register; do
  echo "#include <$header.h>"
done > "$work/all/all.ino"
echo 'void setup() {} void loop() {}' >> "$work/all/all.ino"
GOMAXPROCS=1 arduino-cli compile --fqbn arduino:avr:uno --warnings default \
  --build-property "compiler.path=/opt/robosim/limits/" --build-path "$work/build" "$work/all"

# Link flags of a library: itself, then what it depends on. The linker reads archives once, in
# order, and the include order of a sketch may put a dependency first.
link_flags() {
  printf -- '-l%s ' "$1"
  sed -n 's/^depends=//p' "$libraries/$1/library.properties" | tr ',' '\n' | tr -d '\r' |
    while IFS= read -r dependency || [ -n "$dependency" ]; do
      dependency="$(echo "$dependency" | sed 's/^ *//; s/ *$//; s/ /_/g')"
      if [ -d "$libraries/$dependency" ]; then link_flags "$dependency"; fi
    done
}

for library in "$libraries"/*; do
  name="$(basename "$library")"
  mkdir "$library/src/$mcu"
  find "$work/build/libraries/$name" -name '*.o' -exec \
    /opt/robosim/limits/avr-gcc-ar rcs "$library/src/$mcu/lib$name.a" {} +
  test -s "$library/src/$mcu/lib$name.a"
  flags="$(link_flags "$name")"
  printf '\nprecompiled=full\nldflags=%s\n' "$flags" >> "$library/library.properties"
done
rm -rf "$work"
