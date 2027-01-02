// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#include "Arduino.h"
#include "host.h"

// No time check in here: only the sketch and its libraries have it.
#pragma clang attribute push(__attribute__((no_sanitize("coverage"))), apply_to = function)

#define EXPORT(name) __attribute__((export_name(name)))

extern "C" {
// Time budget in branches. The simulation fills it before the sketch goes on; what was used is its time.
__attribute__((used)) int32_t rs_budget = 0;
// Where Asyncify keeps the sketch's local variables while it waits.
__attribute__((used, aligned(16))) uint8_t rs_saved[32768];
EXPORT("rs_saved_size") size_t rs_saved_size() { return sizeof rs_saved; }

// What is left of the stack for the library functions, which do not check it. The stack grows down to 0.
const int32_t kStackReserve = 8192;

__asm__(".globaltype __stack_pointer, i32\n");
static inline int32_t stack_pointer() {
  int32_t at;
  __asm__("global.get __stack_pointer\n local.set %0" : "=r"(at));
  return at;
}

// The compiler calls this at the start of every function and at every branch of the sketch
// (-fsanitize-coverage=edge,trace-pc,no-prune): the time check, and the stack check of a real ESP32.
void __sanitizer_cov_trace_pc() {
  if (stack_pointer() < kStackReserve) host_stack_overflow();
  if (--rs_budget < 0) host_wait(0);
}

void __wasm_call_ctors();

EXPORT("rs_run") void rs_run() {
  __wasm_call_ctors();  // here, not before: a global object of the sketch may wait, too
  setup();
  for (;;) {
    loop();
    rs_spend(40);  // one turn of the real core's loop task: about 1 us
  }
}

void delay(uint32_t ms) { host_wait(ms * 1000.0); }
void delayMicroseconds(uint32_t us) { host_wait(us); }
void yield() { host_wait(0); }
// Both begin again at 0 after 2^32, as on the real chip.
unsigned long micros() {
  rs_spend(4);
  return static_cast<unsigned long>(static_cast<uint64_t>(host_micros()));
}
unsigned long millis() {
  rs_spend(4);
  return static_cast<unsigned long>(static_cast<uint64_t>(host_micros()) / 1000);
}

void pinMode(uint8_t pin, uint8_t mode) {
  rs_spend(40);
  host_pin_mode(pin, mode);
}
void digitalWrite(uint8_t pin, uint8_t level) {
  rs_spend(4);
  host_pin_write(pin, level != LOW);
}
int digitalRead(uint8_t pin) {
  rs_spend(4);
  return host_pin_read(pin);
}

// xorshift32. The simulation is repeatable: every run gets the same numbers.
static uint32_t random_state = 0x2545f491;
uint32_t esp_random() {
  random_state ^= random_state << 13;
  random_state ^= random_state >> 17;
  random_state ^= random_state << 5;
  return random_state;
}

// What the C library would ask an operating system for. printf() prints on the serial port, as on the
// real board; there are no files.
struct Piece {
  const uint8_t* bytes;
  size_t length;
};
#define WASI(name) __imported_wasi_snapshot_preview1_##name
int32_t WASI(fd_write)(int32_t file, int32_t pieces, int32_t count, int32_t written) {
  if (file != 1 && file != 2) return 8;
  const Piece* piece = reinterpret_cast<const Piece*>(pieces);
  size_t total = 0;
  for (int32_t i = 0; i < count; i++) total += Serial.write(piece[i].bytes, piece[i].length);
  *reinterpret_cast<size_t*>(written) = total;
  return 0;
}
int32_t WASI(fd_close)(int32_t) { return 58; }
int32_t WASI(fd_seek)(int32_t, int64_t, int32_t, int32_t) { return 58; }
int32_t WASI(fd_fdstat_get)(int32_t, int32_t) { return 58; }
int32_t WASI(poll_oneoff)(int32_t, int32_t, int32_t, int32_t) { return 58; }
}

void rs_spend(int32_t branches) {
  // Never past the end of the budget: a PWM edge that is due there comes at its own time.
  while (branches > rs_budget) {
    if (rs_budget > 0) branches -= rs_budget;
    rs_budget = 0;
    host_wait(0);
  }
  rs_budget -= branches;
}

long random(long end) { return end > 0 ? esp_random() % end : 0; }
long random(long start, long end) { return start < end ? start + random(end - start) : start; }
void randomSeed(unsigned long seed) {
  if (seed != 0) random_state = seed;
}

long map(long x, long from_low, long from_high, long to_low, long to_high) {
  const long run = from_high - from_low;
  if (run == 0) return -1;  // the real core's answer
  return static_cast<long>(static_cast<int64_t>(x - from_low) * (to_high - to_low) / run + to_low);
}

uint8_t shiftIn(uint8_t data, uint8_t clock, uint8_t order) {
  uint8_t value = 0;
  for (int i = 0; i < 8; i++) {
    digitalWrite(clock, HIGH);
    value |= digitalRead(data) << (order == LSBFIRST ? i : 7 - i);
    digitalWrite(clock, LOW);
  }
  return value;
}

void shiftOut(uint8_t data, uint8_t clock, uint8_t order, uint8_t value) {
  for (int i = 0; i < 8; i++) {
    digitalWrite(data, (value >> (order == LSBFIRST ? i : 7 - i)) & 1);
    digitalWrite(clock, HIGH);
    digitalWrite(clock, LOW);
  }
}

unsigned long pulseIn(uint8_t pin, uint8_t level, unsigned long timeout) {
  const unsigned long start = micros();
  const int wanted = level != LOW;
  auto waitFor = [&](bool same) {
    while ((digitalRead(pin) == wanted) != same) {
      if (micros() - start > timeout) return false;
    }
    return true;
  };
  // The pulse that may be running already does not count.
  if (!waitFor(false) || !waitFor(true)) return 0;
  const unsigned long begin = micros();
  return waitFor(false) ? micros() - begin : 0;
}

void HardwareSerial::begin(unsigned long baud) {
  baud_ = baud ? baud : 115200;
  host_serial_begin(baud_);
}

void HardwareSerial::end() {
  flush();
  baud_ = 0;
  host_serial_begin(0);
}

size_t HardwareSerial::write(const uint8_t* bytes, size_t length) {
  for (size_t sent = 0; sent < length;) {
    size_t part = std::min<size_t>(length - sent, 128);
    double full = host_serial_write(bytes + sent, part);
    if (full > 0) host_wait(full);  // the send buffer is full: wait as the real port does
    sent += part;
  }
  return length;
}

int HardwareSerial::availableForWrite() {
  if (baud_ == 0) return 0;
  int waiting = static_cast<int>(ceil(host_serial_unsent() * baud_ / 1e7));
  return std::max(0, 128 - waiting);
}

void HardwareSerial::flush() {
  double us = host_serial_unsent();
  if (us > 0) host_wait(us);
}

int HardwareSerial::available() {
  rs_spend(4);
  return host_serial_available();
}
int HardwareSerial::read() {
  rs_spend(4);
  return host_serial_read(1);
}
int HardwareSerial::peek() {
  rs_spend(4);
  return host_serial_read(0);
}

void EspClass::restart() {
  Serial.flush();
  host_restart();
  __builtin_unreachable();
}

HardwareSerial Serial;
EspClass ESP;

#pragma clang attribute pop
