#include <Servo.h>
#include <Wire.h>
Servo servo;
volatile int presses = 0;
void onPress() { presses++; }
void setup() {
  Serial.begin(9600);
  servo.attach(16);
  attachInterrupt(digitalPinToInterrupt(14), onPress, FALLING);
  pinMode(14, INPUT_PULLUP);
}
void loop() {
  int v = analogRead(A0);
  analogWrite(15, v / 4);
  servo.write(map(v, 0, 1023, 0, 180));
  tone(17, 440, 50);
  Serial.printf("v:%d,p:%d\n", v, presses);
  delay(20);
}
