#!/bin/sh
# Fits the installed arduino-pico core to the service (ADR 042 §2), at image build: takes out what a
# Pico sketch never uses, and replaces its helper programs (Python, picotool) by files made once here.
set -eu
packages="$HOME/.arduino15/packages/rp2040"
core="$(ls -d "$packages"/hardware/rp2040/*)"
gcc="$(ls -d "$packages"/tools/pqt-gcc/*)"
fixed=/opt/robosim/pico

# Other chips, documents and tests; of the libraries only those for a plain Pico's own hardware.
rm -rf "$core/docs" "$core/tests" "$core/ota" "$core/lib/rp2350" "$core/lib/rp2350-riscv" "$gcc/share"
for library in "$core"/libraries/*; do
  case "$(basename "$library")" in EEPROM | SPI | Servo | Wire) ;; *) rm -rf "$library" ;; esac
done
find "$core/pico-sdk/lib" -depth -type d \
  \( -name test -o -name tests -o -name example -o -name examples -o -name docs -o -name doc \) \
  -exec rm -rf {} +
# The compiler's libraries for other Arm processors: only the folder it takes for this one stays.
keep="$("$gcc/bin/arm-none-eabi-gcc" -march=armv6-m -mcpu=cortex-m0plus -mthumb -print-multi-directory)"
echo "The Pico's compiler libraries: $keep"
case "$keep" in thumb/?*) ;; *) exit 1 ;; esac
for place in "$gcc/arm-none-eabi/lib" "$gcc"/lib/gcc/arm-none-eabi/* \
  "$gcc"/arm-none-eabi/include/c++/*/arm-none-eabi; do
  test -d "$place/$keep"
  mv "$place/$keep" "$place/keep"
  rm -rf "$place/arm" "$place/thumb"
  mkdir -p "$place/$(dirname "$keep")"
  mv "$place/keep" "$place/$keep"
done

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
