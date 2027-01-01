// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include "Print.h"

/** Everything text can be read from as well. Reading functions wait for the next byte up to the time limit. */
class Stream : public Print {
 public:
  virtual int available() = 0;
  virtual int read() = 0;
  virtual int peek() = 0;

  void setTimeout(unsigned long ms) { timeout_ = ms; }
  unsigned long getTimeout() const { return timeout_; }

  bool find(const char* target) { return findUntil(target, nullptr); }
  bool find(char target) {
    const char text[] = {target, 0};
    return find(text);
  }
  bool findUntil(const char* target, const char* terminator);
  long parseInt(char ignore = 1);
  float parseFloat(char ignore = 1);
  virtual size_t readBytes(char* to, size_t length);
  size_t readBytes(uint8_t* to, size_t length) { return readBytes(reinterpret_cast<char*>(to), length); }
  size_t readBytesUntil(char terminator, char* to, size_t length);
  size_t readBytesUntil(char terminator, uint8_t* to, size_t length) {
    return readBytesUntil(terminator, reinterpret_cast<char*>(to), length);
  }
  virtual String readString();
  String readStringUntil(char terminator);

 protected:
  /** The next byte, or -1 when none came in time. */
  int timedRead();
  int timedPeek();

 private:
  int nextDigit(char ignore, bool decimals);
  unsigned long timeout_ = 1000;
};
