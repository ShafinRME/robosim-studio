// RoboSim Studio: hobby servos on the virtual ESP32 (ADR 046 §7). Our own work, MIT licence: written from the
// README of the library of this name (LGPL), nothing of its code is in it.
#pragma once

#include <Arduino.h>

// A servo may be given a pulse from 500 to 2500 us; without limits of its own it gets 544 to 2400.
#define MIN_PULSE_WIDTH 500
#define MAX_PULSE_WIDTH 2500
#define DEFAULT_uS_LOW 544
#define DEFAULT_uS_HIGH 2400
#define DEFAULT_PULSE_WIDTH 1500

class Servo {
 public:
  // Sends 1500 us, the middle, until something is written. Answers 0 when there is no PWM channel for the pin.
  int attach(int pin) { return attach(pin, DEFAULT_uS_LOW, DEFAULT_uS_HIGH); }
  int attach(int pin, int min, int max);
  void detach();
  bool attached() const { return pin_ >= 0; }

  void write(int value);  // degrees up to 180, microseconds from 500 on
  void writeMicroseconds(int us);
  int read() const;  // degrees
  int readMicroseconds() const { return us_; }

  void setPeriodHertz(int hertz);
  void setTimerWidth(int bits);  // 16 to 20
  int readTimerWidth() const { return bits_; }

 private:
  void send();
  int pin_ = -1;
  int min_ = DEFAULT_uS_LOW;
  int max_ = DEFAULT_uS_HIGH;
  int us_ = DEFAULT_PULSE_WIDTH;
  int hertz_ = 50;
  int bits_ = 16;
};

// Many sketches reserve timers with this before they attach. Not needed here: each pin gets its own.
class ESP32PWM {
 public:
  static void allocateTimer(int) {}
};
