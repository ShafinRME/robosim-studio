// Every way to make PWM: the ledc functions, analogWrite() and a fade. Prints what they answer.
void setup() {
  Serial.begin(115200);
  Serial.printf("attach %d\n", ledcAttach(4, 5000, 12));
  ledcWrite(4, 1024);  // a quarter
  Serial.printf("duty %lu at %lu Hz\n", (unsigned long)ledcRead(4), (unsigned long)ledcReadFreq(4));
  analogWrite(5, 64);  // 64 of 256 at 1 kHz
  analogWrite(18, 255);  // always HIGH
  Serial.printf("too fine %d\n", ledcAttach(19, 5000, 16));
  Serial.printf("not attached %d\n", ledcWrite(0, 128));
  delay(20);

  ledcWrite(4, 4096);  // always HIGH
  delay(5);
  ledcWrite(4, 0);  // always LOW
  delay(5);
  Serial.printf("now %lu Hz\n", (unsigned long)ledcChangeFrequency(4, 2000, 8));
  ledcWrite(4, 128);
  delay(5);
  ledcFade(4, 0, 256, 100);
  delay(50);
  Serial.printf("half way %lu\n", (unsigned long)ledcRead(4));
  delay(60);
  Serial.printf("end %lu\n", (unsigned long)ledcRead(4));
  ledcDetach(4);
  digitalWrite(5, LOW);  // does nothing: PWM has the pin
  Serial.println("done");
}

void loop() {
  // Busy, without a delay: the edges must keep their times.
  static unsigned long turns = 0;
  turns++;
}
