#!/bin/sh
# Compiles the installed Arduino libraries once for each chip, at image build (ADR 031, Day 42): on a
# 0.1-CPU instance a sketch with the Adafruit display library took 40-49 s, nearly all of it for the
# library. arduino-cli links src/<mcu>/lib<name>.a instead of compiling the sources when
# library.properties says "precompiled=full"; for a chip without such a file it still compiles them.
set -eu
libraries="$HOME/Arduino/libraries"
work="$(mktemp -d)"
mkdir "$work/all"

# The "src" layout is the only one with precompiled files.
for library in "$libraries"/*; do
  [ -d "$library/src" ] && continue
  mkdir "$library/src"
  mv "$library"/*.h "$library"/*.cpp "$library/src/"
  if [ -d "$library/util" ]; then mv "$library/util" "$library/src/"; fi # OneWire
done

# Its library.properties does not say so.
sed -i '/^depends=/d; $a\' "$libraries/DallasTemperature/library.properties"
echo 'depends=OneWire' >> "$libraries/DallasTemperature/library.properties"

for header in Adafruit_GFX Adafruit_SSD1306 Adafruit_BusIO_Register Adafruit_Sensor Bounce2 \
  OneWire DallasTemperature DHT LedControl LiquidCrystal LiquidCrystal_I2C RTClib Servo Stepper; do
  echo "#include <$header.h>"
done > "$work/all/all.ino"
echo 'void setup() {} void loop() {}' >> "$work/all/all.ino"

# The Nano has the Uno's chip and uses its files. The Pico's core brings a Servo of its own.
for target in atmega328p=arduino:avr:uno atmega2560=arduino:avr:mega:cpu=atmega2560 \
  "cortex-m0plus=$PICO_FQBN"; do
  mcu="${target%%=*}"
  case "$mcu" in cortex-*) ar=arm-none-eabi-ar ;; *) ar=avr-gcc-ar ;; esac
  GOMAXPROCS=1 arduino-cli compile --fqbn "${target#*=}" --warnings default \
    --build-property "compiler.path=/opt/robosim/limits/" --build-path "$work/$mcu" "$work/all"
  for library in "$libraries"/*; do
    name="$(basename "$library")"
    if [ "$mcu:$name" = cortex-m0plus:Servo ]; then continue; fi
    mkdir "$library/src/$mcu"
    find "$work/$mcu/libraries/$name" -name '*.o' -exec \
      "/opt/robosim/limits/$ar" rcs "$library/src/$mcu/lib$name.a" {} +
    test -s "$library/src/$mcu/lib$name.a"
  done
done

# Link flags of a library: itself, then what it depends on. The linker reads archives once, in
# order, and the include order of a sketch may put a dependency first. With its folder: a sketch that
# includes only DHT.h never names Adafruit_Sensor, and arduino-cli then leaves that folder out.
# arduino-cli puts the chip in place of {build.mcu} when it links.
link_flags() {
  printf -- '-L%s/src/{build.mcu} -l%s ' "$libraries/$1" "$1"
  sed -n 's/^depends=//p' "$libraries/$1/library.properties" | tr ',' '\n' | tr -d '\r' |
    while IFS= read -r dependency || [ -n "$dependency" ]; do
      dependency="$(echo "$dependency" | sed 's/^ *//; s/ *$//; s/ /_/g')"
      if [ -d "$libraries/$dependency" ]; then link_flags "$dependency"; fi
    done
}

for library in "$libraries"/*; do
  flags="$(link_flags "$(basename "$library")")"
  printf '\nprecompiled=full\nldflags=%s\n' "$flags" >> "$library/library.properties"
done
rm -rf "$work"
