// The Arduino language's text and number functions; each line is checked by a unit test.
#include <map>
#include <vector>

void line(const String& text) { Serial.println(text); }

void setup() {
  Serial.begin(115200);
  line(String("Hello ") + 42 + " " + 3.14159 + ' ' + 'x');
  line(String(255, HEX) + "," + String(5, BIN) + "," + String(-7) + "," + String(2.5, 3));
  String t = "  The quick brown fox  ";
  t.trim();
  line(t + "|" + t.length() + "|" + t.indexOf("quick") + "|" + t.indexOf('z') + "|" + t.lastIndexOf('o'));
  line(t.substring(4, 9) + "|" + t.substring(16) + "|" + t.charAt(0) + "|" + t[1]);
  t.replace("quick", "slow");
  t.toUpperCase();
  line(t);
  t.remove(3, 5);
  line(t + "|" + t.startsWith("THE") + t.endsWith("FOX") + t.equalsIgnoreCase("the brown fox"));
  line(String("12abc").toInt() + String("|") + String("-3.25").toFloat() + "|" + String("x").toInt());
  if (String("a") == "a" && String("a") != "b" && String("a") < String("b")) line("compared");

  Serial.print(3.14159);
  Serial.print(' ');
  Serial.print(3.14159, 4);
  Serial.print(' ');
  Serial.print(200, HEX);
  Serial.print(' ');
  Serial.print(-1, HEX);
  Serial.print(' ');
  Serial.print(true);
  Serial.print(' ');
  Serial.print('A');
  Serial.print(' ');
  Serial.println(F("flash"));
  Serial.println((uint8_t)65);
  Serial.println(4000000000UL);
  Serial.println(-9000000000LL);
  Serial.println(NAN);
  printf("printf %s %05.1f\n", "works", 2.25);

  Serial.printf("%ld %ld %ld\n", map(512, 0, 1023, 0, 255), map(-5, -10, 0, 0, 100), map(1, 0, 10, 100, 0));
  Serial.printf("%d %d %.3f %d\n", constrain(300, 0, 255), max(3, 7), radians(180), sq(5));
  Serial.printf("%d %lu %d %d\n", bitRead(5, 2), bit(10), highByte(0x1234), lowByte(0x1234));
  char buffer[20];
  Serial.println(dtostrf(3.14159, 8, 2, buffer));
  Serial.println(itoa(-255, buffer, 10));
  Serial.println(itoa(255, buffer, 16));
  randomSeed(7);
  bool inside = true;
  for (int i = 0; i < 1000; i++) {
    long value = random(10, 20);
    if (value < 10 || value > 19) inside = false;
  }
  Serial.println(inside ? "random ok" : "random wrong");

  std::map<std::string, std::vector<int>> lists;
  for (int i = 5; i > 0; i--) lists["a"].push_back(i);
  std::sort(lists["a"].begin(), lists["a"].end());
  Serial.printf("%d%d%d\n", lists["a"][0], lists["a"][1], lists["a"][4]);
  Serial.printf("%s %d %lu\n", ESP.getChipModel(), ESP.getChipCores(), (unsigned long)ESP.getCpuFreqMHz());
}

void loop() { delay(1000); }
