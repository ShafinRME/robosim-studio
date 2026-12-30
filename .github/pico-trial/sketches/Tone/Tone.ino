void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello from setup");
  tone(17, 440);
}
void loop() {
  static float x = 0;
  x += 0.1;
  Serial.println(sin(x), 3);
  delay(100);
}
