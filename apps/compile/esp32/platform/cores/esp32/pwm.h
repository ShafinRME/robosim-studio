// RoboSim Studio: virtual ESP32 core (ADR 046). Our own work, MIT licence; nothing of Espressif's core is in it.
// PWM: the ledc functions of release 4.0, analogWrite() and tone(), all on the chip's 16 LEDC channels.
#pragma once

#include <stdint.h>

typedef enum {
  NOTE_C,
  NOTE_Cs,
  NOTE_D,
  NOTE_Eb,
  NOTE_E,
  NOTE_F,
  NOTE_Fs,
  NOTE_G,
  NOTE_Gs,
  NOTE_A,
  NOTE_Bb,
  NOTE_B,
  NOTE_MAX
} note_t;

// The duty goes from 0 (always LOW) to 2^resolution (always HIGH); more counts as that.
bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution);
bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel);
bool ledcDetach(uint8_t pin);
bool ledcWrite(uint8_t pin, uint32_t duty);
bool ledcWriteChannel(uint8_t channel, uint32_t duty);
uint32_t ledcRead(uint8_t pin);
uint32_t ledcReadFreq(uint8_t pin);
uint32_t ledcWriteTone(uint8_t pin, uint32_t freq);
uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave);
uint32_t ledcChangeFrequency(uint8_t pin, uint32_t freq, uint8_t resolution);
bool ledcOutputInvert(uint8_t pin, bool invert);
bool ledcFade(uint8_t pin, uint32_t start_duty, uint32_t target_duty, int max_fade_time_ms);

// 1 kHz and 8 bits unless set otherwise, for each pin by itself.
void analogWrite(uint8_t pin, int value);
void analogWriteResolution(uint8_t pin, uint8_t resolution);
void analogWriteFrequency(uint8_t pin, uint32_t freq);

void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0);
void noTone(uint8_t pin);
