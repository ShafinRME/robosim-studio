// Fade: an LED on GPIO 4 gets brighter and darker, with PWM at 5 kHz.
const int LED = 4;
const int STEPS = 256;  // 8 bits: 0 is off, 256 is fully on

void setup() {
  ledcAttach(LED, 5000, 8);
}

void loop() {
  for (int duty = 0; duty < STEPS; duty += 4) {
    ledcWrite(LED, duty);
    delay(20);
  }
  for (int duty = STEPS; duty > 0; duty -= 4) {
    ledcWrite(LED, duty);
    delay(20);
  }
}
