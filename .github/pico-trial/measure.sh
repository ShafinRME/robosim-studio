#!/bin/bash
# Runs inside the container.
set -u
FQBN=rp2040:rp2040:rpipico
cd /home/compiler
P=.arduino15/packages/rp2040
case "$1" in
  sizes) du -sh $P $P/tools/* $P/hardware/rp2040/*; du -sh $P/hardware/rp2040/*/* | sort -h | tail -22; du -sh $P/hardware/rp2040/*/lib/* | sort -h | tail -12; du -sh $P/hardware/rp2040/*/pico-sdk/* | sort -h | tail; du -sh $P/tools/pqt-gcc/*/* | sort -h | tail; du -sh $P/tools/pqt-gcc/*/arm-none-eabi/lib/* $P/tools/pqt-gcc/*/arm-none-eabi/lib/thumb/* 2>/dev/null | sort -h | tail -16 ;;
  props) arduino-cli compile --fqbn $FQBN --show-properties=expanded sketches/Blink | grep -E "^(recipe|compiler\.(path|flags|c\.|cpp\.|libraries|warning)|build\.(flags|usb|lib|mcu|chip|f_cpu)|upload.maximum)" | cut -c1-600 ;;
  warm) for s in Blink; do /usr/bin/time -f "warm $s %es user %U sys %S maxrss %MKB" arduino-cli compile --fqbn $FQBN --warnings default sketches/$s 2>&1 | tail -5; done; ls -la .cache/arduino/cores/*/ | tail -5 ;;
  verbose) arduino-cli compile -v --fqbn $FQBN --warnings default --build-path /tmp/v sketches/Blink > /tmp/v.log 2>&1; grep -c "arm-none-eabi" /tmp/v.log; tail -40 /tmp/v.log | cut -c1-900; ls -la /tmp/v ;;
  time) for s in Blink Blink Serial1 Pwm Blink; do rm -rf .cache/arduino/sketches; GOMAXPROCS=1 /usr/bin/time -f "$s %es user %U sys %S maxrss %MKB" arduino-cli compile --fqbn $FQBN --warnings default sketches/$s 2>&1 | grep -E "maxrss|rror|Sketch uses"; done; cat /sys/fs/cgroup/memory.peak 2>/dev/null ;;
  out) mkdir -p /out/b; for s in Blink Serial1 Pwm; do arduino-cli compile --fqbn $FQBN --build-path /out/b/$s sketches/$s | tail -2; O=$(ls -d $P/tools/pqt-gcc/*/bin)/arm-none-eabi-objcopy; $O -O ihex /out/b/$s/$s.ino.elf /out/$s.hex; cp /out/b/$s/$s.ino.uf2 /out/; ls -la /out/$s.*; done; rm -rf /out/b ;;
esac
