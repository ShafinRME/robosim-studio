// tone() with and without a duration, and a note of the ledc functions.
void setup() {
  Serial.begin(115200);
  tone(4, 440);
  delay(100);
  noTone(4);
  delay(50);
  tone(4, 1000, 50);  // plays by itself
  delay(100);
  ledcAttach(5, 1000, 10);
  Serial.printf("a note: %lu Hz\n", (unsigned long)ledcWriteNote(5, NOTE_C, 5));
  delay(50);
  ledcWriteTone(5, 0);
}

void loop() {
  delay(1000);
}
