// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
// The functions and their Days: docs/esp32-api.md.
#pragma once

#include <ctype.h>
#include <inttypes.h>
#include <math.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <algorithm>
#include <cmath>
#include <functional>
#include <string>

#include "Esp.h"
#include "HardwareSerial.h"
#include "Print.h"
#include "Printable.h"
#include "Stream.h"
#include "WString.h"
#include "binary.h"
#include "esp_arduino_version.h"
#include "pgmspace.h"
#include "pins_arduino.h"
#include "pwm.h"

typedef uint8_t byte;
typedef uint16_t word;
typedef bool boolean;

#define LOW 0x0
#define HIGH 0x1

#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13

#define LSBFIRST 0
#define MSBFIRST 1

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105
#define EULER 2.718281828459045235360287471352

#define IRAM_ATTR
#define DRAM_ATTR

using std::abs;
using std::isinf;
using std::isnan;
using std::max;
using std::min;
using std::round;

#define constrain(x, low, high) ((x) < (low) ? (low) : ((x) > (high) ? (high) : (x)))
#define sq(x) ((x) * (x))
#define radians(degrees) ((degrees) * DEG_TO_RAD)
#define degrees(radians) ((radians) * RAD_TO_DEG)

#define bit(n) (1UL << (n))
#define _BV(n) (1UL << (n))
#define bitRead(value, n) (((value) >> (n)) & 0x01)
#define bitSet(value, n) ((value) |= (1UL << (n)))
#define bitClear(value, n) ((value) &= ~(1UL << (n)))
#define bitToggle(value, n) ((value) ^= (1UL << (n)))
#define bitWrite(value, n, state) ((state) ? bitSet(value, n) : bitClear(value, n))
#define lowByte(value) (static_cast<uint8_t>((value) & 0xff))
#define highByte(value) (static_cast<uint8_t>((value) >> 8))

void setup();
void loop();

extern "C" {
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
unsigned long millis();
unsigned long micros();
void yield();

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t level);
int digitalRead(uint8_t pin);

uint32_t esp_random();
char* itoa(int value, char* to, int base);
char* ltoa(long value, char* to, int base);
char* utoa(unsigned int value, char* to, int base);
char* ultoa(unsigned long value, char* to, int base);
char* dtostrf(double value, signed char width, unsigned char places, char* to);
}

long random(long end);
long random(long start, long end);
void randomSeed(unsigned long seed);
long map(long x, long from_low, long from_high, long to_low, long to_high);

inline uint16_t makeWord(uint16_t value) { return value; }
inline uint16_t makeWord(uint8_t high, uint8_t low) { return (high << 8) | low; }

uint8_t shiftIn(uint8_t data, uint8_t clock, uint8_t order);
void shiftOut(uint8_t data, uint8_t clock, uint8_t order, uint8_t value);
unsigned long pulseIn(uint8_t pin, uint8_t level, unsigned long timeout = 1000000UL);
inline unsigned long pulseInLong(uint8_t pin, uint8_t level, unsigned long timeout = 1000000UL) {
  return pulseIn(pin, level, timeout);
}

inline bool isAlphaNumeric(int c) { return isalnum(c) != 0; }
inline bool isAlpha(int c) { return isalpha(c) != 0; }
inline bool isAscii(int c) { return c >= 0 && c < 128; }
inline bool isControl(int c) { return iscntrl(c) != 0; }
inline bool isDigit(int c) { return isdigit(c) != 0; }
inline bool isGraph(int c) { return isgraph(c) != 0; }
inline bool isHexadecimalDigit(int c) { return isxdigit(c) != 0; }
inline bool isLowerCase(int c) { return islower(c) != 0; }
inline bool isPrintable(int c) { return isprint(c) != 0; }
inline bool isPunct(int c) { return ispunct(c) != 0; }
inline bool isSpace(int c) { return isspace(c) != 0; }
inline bool isUpperCase(int c) { return isupper(c) != 0; }
inline bool isWhitespace(int c) { return c == ' ' || c == '\t'; }
