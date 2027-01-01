volatile bool ready = false;

void setup() {
  Serial.begin(115200);
  Serial.println("waiting for something that never comes");
  while (!ready) {
  }
  Serial.println("never printed");
}

void loop() {}
