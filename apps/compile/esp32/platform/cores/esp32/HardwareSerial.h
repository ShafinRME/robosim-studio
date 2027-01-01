// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include "Stream.h"

#define SERIAL_8N1 0x800001c

/** The USB serial port. Like the real one it is silent before begin(), and as slow as its baud rate. */
class HardwareSerial : public Stream {
 public:
  void begin(unsigned long baud = 115200);
  void end();
  void updateBaudRate(unsigned long baud) { begin(baud); }
  uint32_t baudRate() const { return baud_; }
  operator bool() const { return baud_ != 0; }

  using Print::write;
  size_t write(uint8_t value) override { return write(&value, 1); }
  size_t write(const uint8_t* bytes, size_t length) override;
  int availableForWrite() override;
  /** Waits until everything has been sent. */
  void flush() override;

  int available() override;
  int read() override;
  int peek() override;

 private:
  uint32_t baud_ = 0;
};

extern HardwareSerial Serial;
