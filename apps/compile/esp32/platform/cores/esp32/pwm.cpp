// RoboSim Studio: virtual ESP32 core (ADR 046). Our own work, MIT licence; nothing of Espressif's core is in it.
// The channels and timers themselves are in the simulation: packages/core/src/mcu/esp32/ledc.ts.
#include "pwm.h"

#include <math.h>

#include "host.h"
#include "pins_arduino.h"

#pragma clang attribute push(__attribute__((no_sanitize("coverage"))), apply_to = function)

// Setting a channel up takes the real chip some microseconds, a new duty less.
static const int kSetUp = 400;
static const int kWrite = 40;
static const uint8_t kToneBits = 10;

bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution) {
  rs_spend(kSetUp);
  return host_ledc_attach(pin, freq, resolution, -1);
}

bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel) {
  rs_spend(kSetUp);
  return host_ledc_attach(pin, freq, resolution, channel);
}

bool ledcDetach(uint8_t pin) {
  rs_spend(kWrite);
  return host_ledc_detach(pin);
}

bool ledcWrite(uint8_t pin, uint32_t duty) {
  rs_spend(kWrite);
  return host_ledc_write(pin, duty);
}

bool ledcWriteChannel(uint8_t channel, uint32_t duty) {
  rs_spend(kWrite);
  return host_ledc_write_channel(channel, duty);
}

uint32_t ledcRead(uint8_t pin) {
  rs_spend(kWrite);
  return host_ledc_read(pin);
}

uint32_t ledcReadFreq(uint8_t pin) {
  rs_spend(kWrite);
  return lround(host_ledc_frequency(pin));
}

uint32_t ledcChangeFrequency(uint8_t pin, uint32_t freq, uint8_t resolution) {
  rs_spend(kSetUp);
  return lround(host_ledc_change(pin, freq, resolution));
}

uint32_t ledcWriteTone(uint8_t pin, uint32_t freq) {
  if (freq == 0) {
    ledcWrite(pin, 0);
    return 0;
  }
  const uint32_t got = ledcChangeFrequency(pin, freq, kToneBits);
  if (got) ledcWrite(pin, 1u << (kToneBits - 1));
  return got;
}

uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave) {
  if (note >= NOTE_MAX || octave > 8) return 0;
  const double above_a4 = (static_cast<int>(note) - NOTE_A) / 12.0 + (octave - 4);
  return ledcWriteTone(pin, static_cast<uint32_t>(lround(440.0 * pow(2.0, above_a4))));
}

bool ledcOutputInvert(uint8_t pin, bool invert) {
  rs_spend(kWrite);
  return host_ledc_invert(pin, invert);
}

bool ledcFade(uint8_t pin, uint32_t start_duty, uint32_t target_duty, int max_fade_time_ms) {
  rs_spend(kSetUp);
  return host_ledc_fade(pin, start_duty, target_duty, max_fade_time_ms);
}

// What analogWrite() uses for a pin: 0 stands for the usual 8 bits and 1 kHz.
static uint8_t analog_bits[NUM_DIGITAL_PINS];
static uint32_t analog_freq[NUM_DIGITAL_PINS];
static uint8_t bits_of(uint8_t pin) { return analog_bits[pin] ? analog_bits[pin] : 8; }
static uint32_t freq_of(uint8_t pin) { return analog_freq[pin] ? analog_freq[pin] : 1000; }

void analogWrite(uint8_t pin, int value) {
  if (pin >= NUM_DIGITAL_PINS || value < 0) return;
  uint8_t bits = host_ledc_bits(pin);
  if (bits == 0) {
    bits = bits_of(pin);
    if (!ledcAttach(pin, freq_of(pin), bits)) return;
  }
  // Its top value, 255 at 8 bits, is always HIGH; ledcWrite() needs 256 for that.
  const uint32_t top = (1u << bits) - 1;
  ledcWrite(pin, static_cast<uint32_t>(value) >= top ? top + 1 : value);
}

void analogWriteResolution(uint8_t pin, uint8_t resolution) {
  if (pin >= NUM_DIGITAL_PINS) return;
  if (host_ledc_bits(pin) && !ledcChangeFrequency(pin, lround(host_ledc_frequency(pin)), resolution)) return;
  analog_bits[pin] = resolution;
}

void analogWriteFrequency(uint8_t pin, uint32_t freq) {
  if (pin >= NUM_DIGITAL_PINS) return;
  const uint8_t bits = host_ledc_bits(pin);
  if (bits && !ledcChangeFrequency(pin, freq, bits)) return;
  analog_freq[pin] = freq;
}

void tone(uint8_t pin, unsigned int frequency, unsigned long duration) {
  rs_spend(kWrite);
  host_tone(pin, frequency, duration);
}

void noTone(uint8_t pin) {
  rs_spend(kWrite);
  host_no_tone(pin);
}

#pragma clang attribute pop
