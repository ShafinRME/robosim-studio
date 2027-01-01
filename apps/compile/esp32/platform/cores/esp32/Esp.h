// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include <stdint.h>

/** The board itself. */
class EspClass {
 public:
  /** Starts the program again from the beginning. */
  [[noreturn]] void restart();
  const char* getChipModel() const { return "ESP32-D0WD-V3"; }
  uint16_t getChipRevision() const { return 301; }
  uint8_t getChipCores() const { return 2; }
  uint32_t getCpuFreqMHz() const { return 240; }
  uint32_t getCpuFrequencyMhz() const { return 240; }
  uint32_t getFlashChipSize() const { return 4 * 1024 * 1024; }
};

extern EspClass ESP;
