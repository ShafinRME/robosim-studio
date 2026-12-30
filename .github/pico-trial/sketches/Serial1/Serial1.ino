int n = 0;
void setup() {
  Serial.begin(115200);
  pinMode(14, INPUT_PULLUP);
}
void loop() {
  Serial.print("n:");
  Serial.print(n++);
  Serial.print(",button:");
  Serial.println(digitalRead(14));
  while (Serial.available()) { Serial.print("got "); Serial.println((char)Serial.read()); }
  delay(100);
}
