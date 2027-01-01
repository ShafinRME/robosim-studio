// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
// What the simulated ESP32 does for the sketch. Its counterpart is packages/core/src/mcu/esp32; its list of
// allowed names there is the list of everything a sketch can reach.
#pragma once

#include <stddef.h>
#include <stdint.h>

#define HOST(name) __attribute__((import_module("robosim"), import_name(name)))

extern "C" {
HOST("wait") void host_wait(double us);  // the only function that pauses the sketch
HOST("micros") double host_micros();
HOST("restart") void host_restart();                // does not come back
HOST("stack_overflow") void host_stack_overflow();  // ends the sketch: it does not come back

HOST("serial_begin") void host_serial_begin(uint32_t baud);  // 0: end
HOST("serial_write") double host_serial_write(const uint8_t* bytes, size_t length);
HOST("serial_unsent") double host_serial_unsent();  // us until all is sent
HOST("serial_available") int32_t host_serial_available();
HOST("serial_read") int32_t host_serial_read(int32_t take);

HOST("pin_mode") void host_pin_mode(uint32_t pin, uint32_t mode);
HOST("pin_write") void host_pin_write(uint32_t pin, uint32_t level);
HOST("pin_read") int32_t host_pin_read(uint32_t pin);
}

/** Charges computing time for a function of this core, in branches of 25 ns. */
void rs_spend(int32_t branches);
