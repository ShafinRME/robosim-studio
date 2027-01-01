// RoboSim Studio: virtual ESP32 core (ADR 045). MIT licence. Compiled without the time check.
#include "Arduino.h"

#include <stdarg.h>

#define HOST(name) __attribute__((import_module("robosim"), import_name(name)))
#define EXPORT(name) __attribute__((export_name(name)))

extern "C" {
// What the simulated ESP32 does for the sketch. Its counterpart is packages/core/src/mcu/esp32.
HOST("wait") void host_wait(double us);  // the only function that pauses the sketch
HOST("micros") double host_micros();
HOST("serial_begin") void host_serial_begin(uint32_t baud);
HOST("stack_overflow") void host_stack_overflow();  // ends the sketch: it does not come back
HOST("serial_write") double host_serial_write(const uint8_t* bytes, size_t length);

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
    rs_budget -= 40;  // one turn of the real core's loop task: about 1 us
    if (rs_budget < 0) host_wait(0);
  }
}

void delay(uint32_t ms) { host_wait(ms * 1000.0); }
void delayMicroseconds(uint32_t us) { host_wait(us); }
void yield() { host_wait(0); }
// Both begin again at 0 after 2^32, as on the real chip.
unsigned long micros() { return static_cast<unsigned long>(static_cast<uint64_t>(host_micros())); }
unsigned long millis() {
  return static_cast<unsigned long>(static_cast<uint64_t>(host_micros()) / 1000);
}
}

void HardwareSerial::begin(unsigned long baud) { host_serial_begin(baud); }

size_t HardwareSerial::write(const uint8_t* bytes, size_t length) {
  for (size_t sent = 0; sent < length;) {
    size_t part = std::min<size_t>(length - sent, 128);
    double full = host_serial_write(bytes + sent, part);
    if (full > 0) host_wait(full);  // the send buffer is full: wait as the real port does
    sent += part;
  }
  return length;
}

size_t HardwareSerial::printf(const char* format, ...) {
  char small[128];
  va_list args, again;
  va_start(args, format);
  va_copy(again, args);
  int length = vsnprintf(small, sizeof small, format, args);
  va_end(args);
  size_t sent = 0;
  if (length > 0 && static_cast<size_t>(length) < sizeof small) {
    sent = write(reinterpret_cast<const uint8_t*>(small), length);
  } else if (length > 0) {
    std::string large(length, '\0');
    vsnprintf(large.data(), length + 1, format, again);
    sent = print(large);
  }
  va_end(again);
  return sent;
}

HardwareSerial Serial;
