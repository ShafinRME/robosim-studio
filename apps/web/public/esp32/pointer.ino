// Reads far outside the memory.
volatile uint32_t far_away = 0x7FFFFF00;

void setup() {
  Serial.begin(115200);
  Serial.println("before the crash");
  Serial.println(*(volatile int*)far_away);
}

void loop() {}
