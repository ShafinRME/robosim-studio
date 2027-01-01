// A global object that waits and measures before setup() runs.
struct Early {
  unsigned long before, after;
  Early() {
    before = micros();
    delay(5);
    after = micros();
  }
} early;

void setup() {
  Serial.begin(115200);
  Serial.printf("%lu us\r\n", after());
  unsigned long start = micros();
  delayMicroseconds(250);
  Serial.printf("%lu us\r\n", micros() - start);
  std::string text(300, 'x');
  Serial.printf("%s|%.3f\r\n", text.c_str(), 3.14159);
}

unsigned long after() { return early.after - early.before; }

void loop() { delay(1000); }
