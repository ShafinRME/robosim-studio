// Reads lines and numbers from Serial, and a button on GPIO 4.
bool pressed = false;

void setup() {
  Serial.begin(9600);
  pinMode(4, INPUT_PULLUP);
  pinMode(5, OUTPUT_OPEN_DRAIN);
  digitalWrite(5, HIGH);
  Serial.println(digitalRead(4) == HIGH ? "pulled up" : "low");
}

void loop() {
  if (Serial.available()) {
    char kind = Serial.read();
    if (kind == 'n') {
      long whole = Serial.parseInt();
      float decimal = Serial.parseFloat();
      Serial.printf("number %ld %.2f\r\n", whole, decimal);
      Serial.readStringUntil('\n');
    } else {
      String rest = Serial.readStringUntil('\n');
      Serial.println("line " + String(kind) + rest);
      if (rest == "estart") ESP.restart();
    }
  }
  bool now = digitalRead(4) == LOW;
  if (now != pressed) {
    pressed = now;
    digitalWrite(5, pressed ? LOW : HIGH);
    Serial.println(pressed ? "pressed" : "released");
  }
}
