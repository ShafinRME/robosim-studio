// RoboSim Studio: hobby servos on the virtual ESP32 (ADR 046 §7). Our own work, MIT licence.
#include "ESP32Servo.h"

int Servo::attach(int pin, int min, int max) {
  detach();
  min_ = constrain(min, MIN_PULSE_WIDTH, MAX_PULSE_WIDTH);
  max_ = constrain(max, MIN_PULSE_WIDTH, MAX_PULSE_WIDTH);
  if (min_ > max_) std::swap(min_, max_);
  us_ = constrain(us_, min_, max_);
  if (pin < 0 || !ledcAttach(pin, hertz_, bits_)) return 0;
  pin_ = pin;
  send();
  return 1;
}

void Servo::detach() {
  if (pin_ < 0) return;
  ledcDetach(pin_);
  pin_ = -1;
}

void Servo::write(int value) {
  if (value < MIN_PULSE_WIDTH) {
    const long degrees = constrain(value, 0, 180);
    value = min_ + ((max_ - min_) * degrees + 90) / 180;
  }
  writeMicroseconds(value);
}

void Servo::writeMicroseconds(int us) {
  us_ = constrain(us, min_, max_);
  send();
}

int Servo::read() const {
  const int span = max_ - min_;
  return span > 0 ? (static_cast<long>(us_ - min_) * 180 + span / 2) / span : 0;
}

void Servo::setPeriodHertz(int hertz) {
  if (hertz <= 0) return;
  if (pin_ >= 0 && !ledcChangeFrequency(pin_, hertz, bits_)) return;
  hertz_ = hertz;
  send();
}

void Servo::setTimerWidth(int bits) {
  bits = constrain(bits, 16, 20);
  if (pin_ >= 0 && !ledcChangeFrequency(pin_, hertz_, bits)) return;
  bits_ = bits;
  send();
}

// The pulse as a share of the period, in steps of the timer: 0.3 us at 50 Hz and 16 bits.
void Servo::send() {
  if (pin_ < 0) return;
  ledcWrite(pin_, static_cast<uint32_t>(llround(static_cast<double>(us_) * hertz_ * (1UL << bits_) / 1e6)));
}
