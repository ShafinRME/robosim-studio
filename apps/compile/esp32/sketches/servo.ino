// What the servo library answers, and its pulses: degrees, microseconds, limits, several servos.
#include <ESP32Servo.h>

Servo a, b;
Servo more[16];

void say(const char* what, int value) { Serial.printf("%s %d\n", what, value); }

void setup() {
  Serial.begin(115200);
  ESP32PWM::allocateTimer(0);
  say("before", a.attached());
  a.setPeriodHertz(50);
  say("attach", a.attach(18) != 0);
  say("middle", a.readMicroseconds());
  delay(100);
  a.write(0);
  delay(100);
  a.write(180);
  say("read", a.read());
  delay(100);
  a.write(300);  // more than 180 degrees
  say("300", a.read());
  a.write(1000);  // microseconds
  say("1000", a.readMicroseconds());
  a.write(2450);
  say("2450", a.readMicroseconds());
  for (int angle = 0; angle <= 180; angle++) {
    a.write(angle);
    if (a.read() != angle) say("wrong", angle);
  }
  b.attach(19, 1000, 2000);
  b.write(90);
  say("b", b.readMicroseconds());
  say("input only", b.attach(34));
  int attached = 0;
  const int pins[] = {4, 5, 12, 13, 14, 15, 16, 17, 19, 21, 22, 23, 25, 26, 27, 32};
  for (int i = 0; i < 16; i++) attached += more[i].attach(pins[i]);
  say("sixteen at most, and one is in use:", attached);
  a.detach();
  say("after", a.attached());
}

void loop() {
  delay(1000);
}
