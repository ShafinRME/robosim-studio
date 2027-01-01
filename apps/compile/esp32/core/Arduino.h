// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence, written from the documented
// function names of the Arduino-ESP32 API. Nothing of Espressif's core is in it.
#pragma once

#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <algorithm>
#include <string>

typedef uint8_t byte;
typedef bool boolean;

void setup();
void loop();

extern "C" {
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
unsigned long millis();
unsigned long micros();
void yield();
}

/** The USB serial port. Like the real one it is silent before begin(), and as slow as its baud rate. */
class HardwareSerial {
 public:
  void begin(unsigned long baud);
  size_t write(uint8_t value) { return write(&value, 1); }
  size_t write(const uint8_t* bytes, size_t length);

  size_t print(const char* text) {
    return text ? write(reinterpret_cast<const uint8_t*>(text), strlen(text)) : 0;
  }
  size_t print(const std::string& text) {
    return write(reinterpret_cast<const uint8_t*>(text.data()), text.size());
  }
  size_t print(char value) { return write(static_cast<uint8_t>(value)); }
  size_t print(int value) { return printf("%d", value); }
  size_t print(unsigned int value) { return printf("%u", value); }
  size_t print(long value) { return printf("%ld", value); }
  size_t print(unsigned long value) { return printf("%lu", value); }
  size_t print(double value, int digits = 2) { return printf("%.*f", digits, value); }

  size_t println() { return print("\r\n"); }
  template <class Value>
  size_t println(Value value) {
    size_t length = print(value);
    return length + println();
  }
  size_t println(double value, int digits) {
    size_t length = print(value, digits);
    return length + println();
  }
  size_t printf(const char* format, ...) __attribute__((format(printf, 2, 3)));
};

extern HardwareSerial Serial;
