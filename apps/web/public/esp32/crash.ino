// A function that calls itself without end uses up the stack.
int deeper(int n) {
  volatile int here[64];
  here[n % 64] = n;
  return deeper(n + 1) + here[n % 64];
}

void setup() {
  Serial.begin(115200);
  Serial.println("before the crash");
  Serial.println(deeper(0));
}

void loop() {}
