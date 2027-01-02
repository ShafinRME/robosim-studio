// Button: a push button from GPIO 13 to GND lights the LED on GPIO 4 while it is pressed.
const int BUTTON = 13;
const int LED = 4;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);  // HIGH until the button joins it to GND
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, digitalRead(BUTTON) == LOW ? HIGH : LOW);
  delay(10);  // 100 looks a second are plenty, and the chip rests in between
}
