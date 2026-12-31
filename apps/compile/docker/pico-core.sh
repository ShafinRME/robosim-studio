#!/bin/sh
# Fits the installed arduino-pico core to the service (ADR 042 §2), at image build: takes out what a
# Pico sketch never uses, and replaces its helper programs (Python, picotool) by files made once here.
set -eu
packages="$HOME/.arduino15/packages/rp2040"
core="$(ls -d "$packages"/hardware/rp2040/*)"
gcc="$(ls -d "$packages"/tools/pqt-gcc/*)"
fixed=/opt/robosim/pico

# Other chips, documents and tests; of the libraries only those for a plain Pico's own hardware (and
# LittleFS: every link reads its list of functions).
rm -rf "$core/docs" "$core/tests" "$core/ota" "$core/lib/rp2350" "$core/lib/rp2350-riscv" "$gcc/share"
for library in "$core"/libraries/*; do
  case "$(basename "$library")" in EEPROM | LittleFS | SPI | Servo | Wire) ;; *) rm -rf "$library" ;; esac
done
find "$core/pico-sdk/lib" -depth -type d \
  \( -name test -o -name tests -o -name example -o -name examples -o -name docs -o -name doc \) \
  -exec rm -rf {} +
# The compiler's libraries for other Arm processors. Those for this one are right in "thumb".
used="$("$gcc/bin/arm-none-eabi-gcc" -march=armv6-m -mcpu=cortex-m0plus -mthumb -print-multi-directory)"
test "$used" = thumb
for place in "$gcc/arm-none-eabi/lib" "$gcc"/lib/gcc/arm-none-eabi/* \
  "$gcc"/arm-none-eabi/include/c++/*/arm-none-eabi; do
  test -d "$place/thumb"
  rm -rf "$place/arm" "$place"/thumb/v[0-9]*
done

# 158 boards are described in 47,596 lines, which arduino-cli reads at every compile: half of its time.
grep -E '^(menu|rpipico)\.' "$core/boards.txt" > /tmp/boards.txt
grep -q '^rpipico\.build\.mcu=cortex-m0plus' /tmp/boards.txt
mv /tmp/boards.txt "$core/boards.txt"
# Nothing here reads debug information.
sed -i -E '/^compiler\.(c|cpp|S)\.flags=/ s/ -g( |$)/ /g' "$core/platform.txt"

# The linker script, with the sizes of the board (2 MB of flash, no part of it for files).
flash=2093056
end=270528512
sed -e "s/__FLASH_LENGTH__/$flash/g" -e "s/__EEPROM_START__/$end/g" -e "s/__FS_START__/$end/g" \
  -e "s/__FS_END__/$end/g" -e "s/__RAM_LENGTH__/256k/g" -e "s/__PSRAM_LENGTH__/0/g" \
  "$core/lib/rp2040/memmap_default.ld" > "$fixed/memmap_default.ld"
echo '#define ARDUINO_SIGNING 0' > "$fixed/Updater_Signing.h"

# The second-stage boot loader, by the core's own recipe.
mkdir -p /tmp/boot/sketch/boot /tmp/boot/out
echo 'void setup() {} void loop() {}' > /tmp/boot/sketch/boot/boot.ino
arduino-cli compile --fqbn "$PICO_FQBN" --show-properties=expanded --build-path /tmp/boot/out \
  /tmp/boot/sketch/boot > /tmp/boot/properties
grep -q "^upload.maximum_size=$flash\$" /tmp/boot/properties
grep -q "^build.f_cpu=125000000L\$" /tmp/boot/properties
eval "$(sed -n 's/^recipe\.hooks\.linking\.prelink\.2\.pattern=//p' /tmp/boot/properties)"
cp /tmp/boot/out/boot2.o "$fixed/boot2.o"
rm -rf /tmp/boot

# Intel HEX instead of a UF2 file: the studio reads one format for every board (ADR 029).
cat > "$core/platform.local.txt" <<EOF
recipe.hooks.sketch.prebuild.pattern=/usr/bin/install -D -m 644 $fixed/Updater_Signing.h "{build.path}/core/Updater_Signing.h"
recipe.hooks.linking.prelink.1.pattern=/usr/bin/install -D -m 644 $fixed/memmap_default.ld "{build.path}/memmap_default.ld"
recipe.hooks.linking.prelink.2.pattern=/usr/bin/install -D -m 644 $fixed/boot2.o "{build.path}/boot2.o"
recipe.objcopy.bin.1.pattern=
recipe.objcopy.bin.2.pattern=
recipe.objcopy.uf2.pattern="{compiler.path}arm-none-eabi-objcopy" -O ihex "{build.path}/{build.project_name}.elf" "{build.path}/{build.project_name}.hex"
EOF

# Every sketch begins with Arduino.h, which brings in half of the Pico SDK: read once here, not at every
# compile (1.0 s -> 0.1 s of it). GCC takes the result only for exactly the same options, so they come
# from the core's own recipe, and the image is not built if it would not be taken.
sketch=/tmp/header/header
mkdir -p "$sketch"
echo 'void setup() {} void loop() {}' > "$sketch/header.ino"
printf '#include <Arduino.h>\nvoid setup() {}\n' > /tmp/header/try.cpp
arduino-cli compile --fqbn "$PICO_FQBN" --warnings default --show-properties=expanded "$sketch" \
  > /tmp/header/properties
includes="-I$core/cores/rp2040 -I$core/variants/rpipico"
recipe="$(sed -n 's/^recipe\.cpp\.o\.pattern=//p' /tmp/header/properties)"
compile() {
  eval "$(echo "$recipe" | sed "s|{includes}|$includes $3|; s|{source_file}|$1|; s|{object_file}|$2|")"
}
compile "$core/cores/rp2040/Arduino.h" "$core/cores/rp2040/Arduino.h.gch" "-x c++-header"
compile /tmp/header/try.cpp /tmp/header/try.o -H 2>&1 | grep -q '^! .*/Arduino\.h\.gch$'
rm -rf /tmp/header
