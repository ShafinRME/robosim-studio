// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include <stdint.h>
#include <stdio.h>

#include "WString.h"

class Print;

/** An object that can print itself. */
class Printable {
 public:
  virtual ~Printable() {}
  virtual size_t printTo(Print& out) const = 0;
};

/** Everything text can be sent to: the serial port, a display, a network connection. */
class Print {
 public:
  virtual ~Print() {}
  virtual size_t write(uint8_t value) = 0;
  virtual size_t write(const uint8_t* bytes, size_t length);
  size_t write(const char* text) { return text ? write(text, strlen(text)) : 0; }
  size_t write(const char* text, size_t length) {
    return write(reinterpret_cast<const uint8_t*>(text), length);
  }
  virtual int availableForWrite() { return 0; }
  virtual void flush() {}
  int getWriteError() const { return error_; }
  void clearWriteError() { setWriteError(0); }

  size_t print(const char* text) { return write(text); }
  size_t print(const String& text) { return write(text.c_str(), text.length()); }
  size_t print(const std::string& text) { return write(text.data(), text.size()); }
  size_t print(const __FlashStringHelper* text) { return write(reinterpret_cast<const char*>(text)); }
  size_t print(char value) { return write(static_cast<uint8_t>(value)); }
  size_t print(bool value) { return print(value ? 1 : 0); }
  size_t print(double value, int places = 2) { return print(rs_decimal(value, places)); }
  size_t print(const Printable& value) { return value.printTo(*this); }
  template <class Value, IfInteger<Value> = 0>
  size_t print(Value value, int base = 10) {
    return print(rs_number(value, base));
  }

  size_t println() { return write("\r\n", 2); }
  template <class Value>
  size_t println(const Value& value) {
    size_t length = print(value);
    return length + println();
  }
  template <class Value>
  size_t println(const Value& value, int how) {
    size_t length = print(value, how);
    return length + println();
  }
  size_t printf(const char* format, ...) __attribute__((format(printf, 2, 3)));

 protected:
  void setWriteError(int error = 1) { error_ = error; }

 private:
  int error_ = 0;
};
