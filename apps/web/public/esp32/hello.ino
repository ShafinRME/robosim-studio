int turns = 0;

void setup() {
  Serial.begin(115200);
  Serial.println("Hello from the ESP32");
}

void loop() {
  Serial.printf("loop %d at %lu ms\r\n", turns, millis());
  turns = turns + 1;
  delay(1000);
}
