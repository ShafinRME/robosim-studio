// Blink: the LED on the board (GPIO 2) and one on GPIO 4, on and off every half second.
const int OUTSIDE = 4;  // GPIO 4

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(OUTSIDE, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(OUTSIDE, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(OUTSIDE, LOW);
  delay(500);
}
