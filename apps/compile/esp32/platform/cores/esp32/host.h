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

// PWM (pwm.h). true/1: done; 0: the chip cannot, or the pin has no channel.
HOST("ledc_attach") int32_t host_ledc_attach(uint32_t pin, uint32_t freq, uint32_t bits, int32_t channel);  // -1: any
HOST("ledc_detach") int32_t host_ledc_detach(uint32_t pin);
HOST("ledc_write") int32_t host_ledc_write(uint32_t pin, uint32_t duty);
HOST("ledc_write_channel") int32_t host_ledc_write_channel(uint32_t channel, uint32_t duty);
HOST("ledc_read") uint32_t host_ledc_read(uint32_t pin);
HOST("ledc_frequency") double host_ledc_frequency(uint32_t pin);
HOST("ledc_bits") uint32_t host_ledc_bits(uint32_t pin);
HOST("ledc_change") double host_ledc_change(uint32_t pin, uint32_t freq, uint32_t bits);  // the new frequency
HOST("ledc_invert") int32_t host_ledc_invert(uint32_t pin, uint32_t on);
HOST("ledc_fade") int32_t host_ledc_fade(uint32_t pin, uint32_t from, uint32_t to, uint32_t ms);
HOST("tone") void host_tone(uint32_t pin, uint32_t freq, uint32_t ms);  // ms 0: until noTone()
HOST("no_tone") void host_no_tone(uint32_t pin);
}

/** Charges computing time for a function of this core, in branches of 25 ns. */
void rs_spend(int32_t branches);
