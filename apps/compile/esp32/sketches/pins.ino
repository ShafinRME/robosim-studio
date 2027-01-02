// Asks pins for what they cannot do: GPIO 34 and 35 only read, and GPIO 6 belongs to the flash memory.
void setup() {
  pinMode(34, OUTPUT);
  digitalWrite(34, HIGH);
  pinMode(35, INPUT_PULLUP);
  pinMode(6, OUTPUT);
}

void loop() {
  delay(100);
}
