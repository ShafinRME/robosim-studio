// Sweep: a servo on GPIO 18 turns from 0 to 180 degrees and back.
#include <ESP32Servo.h>

const int SERVO_PIN = 18;
Servo arm;

void setup() {
  arm.attach(SERVO_PIN);
}

void loop() {
  for (int angle = 0; angle <= 180; angle++) {
    arm.write(angle);
    delay(15);
  }
  for (int angle = 180; angle >= 0; angle--) {
    arm.write(angle);
    delay(15);
  }
}
