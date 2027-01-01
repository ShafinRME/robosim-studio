// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#include <ctype.h>
#include <math.h>
#include <stdarg.h>

#include "Arduino.h"

// No time check in here: only the sketch and its libraries have it.
#pragma clang attribute push(__attribute__((no_sanitize("coverage"))), apply_to = function)

std::string rs_integer(unsigned long long value, bool negative, int base) {
  if (base < 2 || base > 36) base = 10;
  char digits[66];
  char* at = digits + sizeof digits;
  char* end = at;
  do {
    int digit = value % base;
    *--at = digit < 10 ? '0' + digit : 'A' + digit - 10;
    value /= base;
  } while (value != 0);
  if (negative) *--at = '-';
  return std::string(at, end - at);
}

std::string rs_decimal(double value, int places) {
  if (isnan(value)) return "nan";
  if (isinf(value)) return "inf";
  if (places < 0) places = 2;
  if (places > 40) places = 40;
  char text[360];
  int length = snprintf(text, sizeof text, "%.*f", places, value);
  return std::string(text, length);
}

void String::replace(const String& find, const String& with) {
  if (find.isEmpty()) return;
  for (size_t at = 0; (at = text_.find(find.text_, at)) != std::string::npos; at += with.text_.size()) {
    text_.replace(at, find.text_.size(), with.text_);
  }
}

void String::toLowerCase() {
  for (char& c : text_) c = tolower(static_cast<unsigned char>(c));
}

void String::toUpperCase() {
  for (char& c : text_) c = toupper(static_cast<unsigned char>(c));
}

void String::trim() {
  const char* spaces = " \t\n\v\f\r";
  text_.erase(text_.find_last_not_of(spaces) + 1);
  text_.erase(0, text_.find_first_not_of(spaces));
}

void String::toCharArray(char* to, unsigned int size, unsigned int from) const {
  if (!to || size == 0) return;
  size_t length = from < text_.size() ? std::min<size_t>(text_.size() - from, size - 1) : 0;
  memcpy(to, text_.data() + from * (length > 0), length);
  to[length] = 0;
}

static char* copy(const std::string& text, char* to) {
  memcpy(to, text.c_str(), text.size() + 1);
  return to;
}

// The C functions write small letters, String and print() capital ones, as on the real core.
static std::string small(std::string text) {
  for (char& c : text) c = tolower(static_cast<unsigned char>(c));
  return text;
}

extern "C" {
char* itoa(int value, char* to, int base) { return copy(small(rs_number(value, base)), to); }
char* ltoa(long value, char* to, int base) { return copy(small(rs_number(value, base)), to); }
char* utoa(unsigned int value, char* to, int base) { return copy(small(rs_number(value, base)), to); }
char* ultoa(unsigned long value, char* to, int base) { return copy(small(rs_number(value, base)), to); }
char* dtostrf(double value, signed char width, unsigned char places, char* to) {
  std::string text = rs_decimal(value, places);
  size_t wide = abs(width);
  if (text.size() < wide) text.insert(width < 0 ? text.size() : 0, wide - text.size(), ' ');
  return copy(text, to);
}
}

size_t Print::write(const uint8_t* bytes, size_t length) {
  size_t sent = 0;
  while (sent < length && write(bytes[sent])) sent++;
  return sent;
}

size_t Print::printf(const char* format, ...) {
  char small[128];
  va_list args, again;
  va_start(args, format);
  va_copy(again, args);
  int length = vsnprintf(small, sizeof small, format, args);
  va_end(args);
  size_t sent = 0;
  if (length > 0 && static_cast<size_t>(length) < sizeof small) {
    sent = write(small, length);
  } else if (length > 0) {
    std::string large(length, '\0');
    vsnprintf(large.data(), length + 1, format, again);
    sent = print(large);
  }
  va_end(again);
  return sent;
}

int Stream::timedPeek() {
  unsigned long start = millis();
  do {
    int value = peek();
    if (value >= 0) return value;
    delayMicroseconds(50);
  } while (millis() - start < timeout_);
  return -1;
}

int Stream::timedRead() {
  int value = timedPeek();
  if (value >= 0) read();
  return value;
}

size_t Stream::readBytes(char* to, size_t length) {
  size_t count = 0;
  for (int value; count < length && (value = timedRead()) >= 0;) to[count++] = value;
  return count;
}

size_t Stream::readBytesUntil(char terminator, char* to, size_t length) {
  size_t count = 0;
  while (count < length) {
    int value = timedRead();
    if (value < 0 || value == static_cast<uint8_t>(terminator)) break;
    to[count++] = value;
  }
  return count;
}

String Stream::readString() {
  String text;
  for (int value; (value = timedRead()) >= 0;) text += static_cast<char>(value);
  return text;
}

String Stream::readStringUntil(char terminator) {
  String text;
  for (int value; (value = timedRead()) >= 0 && value != static_cast<uint8_t>(terminator);) {
    text += static_cast<char>(value);
  }
  return text;
}

bool Stream::findUntil(const char* target, const char* terminator) {
  std::string seen, wanted = target ? target : "", stop = terminator ? terminator : "";
  if (wanted.empty()) return true;
  auto ends = [&seen](const std::string& part) {
    return seen.size() >= part.size() && seen.compare(seen.size() - part.size(), part.size(), part) == 0;
  };
  for (int value; (value = timedRead()) >= 0;) {
    seen += static_cast<char>(value);
    if (ends(wanted)) return true;
    if (!stop.empty() && ends(stop)) return false;
    size_t keep = std::max(wanted.size(), stop.size());
    if (seen.size() > keep) seen.erase(0, seen.size() - keep);
  }
  return false;
}

/** Skips what does not begin a number; -1 when none comes in time. */
int Stream::nextDigit(char, bool decimals) {
  for (;;) {
    int value = timedPeek();
    if (value < 0 || value == '-' || isdigit(value) || (decimals && value == '.')) return value;
    read();
  }
}

long Stream::parseInt(char ignore) {
  int value = nextDigit(ignore, false);
  bool negative = false;
  long number = 0;
  for (; value >= 0; value = timedPeek()) {
    if (value == '-') negative = true;
    else if (isdigit(value)) number = number * 10 + value - '0';
    else if (value != ignore) break;
    read();
  }
  return negative ? -number : number;
}

float Stream::parseFloat(char ignore) {
  int value = nextDigit(ignore, true);
  std::string text;
  for (; value >= 0; value = timedPeek()) {
    if (value == '-' || value == '.' || isdigit(value)) text += static_cast<char>(value);
    else if (value != ignore) break;
    read();
  }
  return static_cast<float>(atof(text.c_str()));
}

#pragma clang attribute pop
