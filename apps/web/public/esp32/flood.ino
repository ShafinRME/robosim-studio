// Prints without any pause: the serial port is the brake, as on the real board.
unsigned long count = 0;

void setup() {
  Serial.println("before begin: not sent");
  Serial.begin(115200);
}

void loop() {
  Serial.println(count++);
}
