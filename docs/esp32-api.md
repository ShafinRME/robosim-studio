# Virtual ESP32: which functions, and when

The functions of the Arduino-ESP32 core that beginner and intermediate sketches use, and the Day (PLAN, Phase 3)
on which our own core gets them. Names and parameters follow Espressif's documented API, release **4.0**
(2026-11-19), which the 3.x releases share for nearly everything here. This is a map, not a promise: a row is done
when its Day is merged. Decision and accuracy: ADR 045.

## Licences
| What | Licence | What we do |
|---|---|---|
| `espressif/arduino-esp32` (core and its libraries) | LGPL-2.1 | **Not copied, not in the repository, not in the image.** We write our own from the documented function names |
| ESP-IDF, FreeRTOS | Apache-2.0, MIT | Not used: tasks and queues are our own, with the same names |
| Third-party Arduino libraries | see `apps/compile/docker/libraries.txt` | Only those without AVR registers can work; each is tried on its Day |

## Functions
| Group | Functions | Day |
|---|---|---|
| Sketch and time | `setup` `loop` `delay` `delayMicroseconds` `millis` `micros` `yield` | 51–52 |
| Serial (USB) | `begin` `print` `println` `printf` `write` `available` `read` `peek` `flush` `readString` `readStringUntil` `parseInt` `parseFloat` `setTimeout` | 51 (output), 52 |
| Text and numbers | `String`, `F()`, `PROGMEM`, `map` `constrain` `min` `max` `random` `randomSeed` `isDigit`…, bit functions, `B0` to `B11111111`; C++ `std::string`, `vector`, `map`, `function` | 52 |
| Digital pins | `pinMode` (`INPUT` `OUTPUT` `INPUT_PULLUP` `INPUT_PULLDOWN` `OUTPUT_OPEN_DRAIN`) `digitalWrite` `digitalRead` `shiftIn` `shiftOut` `pulseIn`; `LED_BUILTIN` is GPIO 2, as on the common 30-pin board | 52 (functions), 53 (in the circuit; GPIO 34–39 only read, 6–11 and 0/12 warn) |
| PWM | `ledcAttach` `ledcAttachChannel` `ledcWrite` `ledcWriteTone` `ledcWriteNote` `ledcRead` `ledcReadFreq` `ledcChangeFrequency` `ledcFade` `ledcDetach`; `analogWrite` `analogWriteResolution` `analogWriteFrequency` `tone` `noTone`; `ESP32Servo` | 54 |
| Analog and touch | `analogRead` `analogReadMilliVolts` `analogReadResolution` `analogSetAttenuation` `analogSetPinAttenuation`; `dacWrite` `dacDisable`; `touchRead` `touchAttachInterrupt` | 55 |
| More serial ports | `Serial1` `Serial2` `HardwareSerial(n)`, `begin(baud, config, rx, tx)` `setPins` `onReceive` | 56 |
| Buses | `Wire` (`begin(sda, scl)`, `setClock`), `SPI` (`begin(sck, miso, mosi, ss)`, transactions) | 57 |
| FreeRTOS | `xTaskCreate` `xTaskCreatePinnedToCore` `vTaskDelay` `vTaskDelayUntil` `vTaskDelete` `xPortGetCoreID`; queues, semaphores, mutexes, task notifications; `portENTER_CRITICAL` | 58 |
| Interrupts, timers, sleep | `attachInterrupt` `attachInterruptArg` `detachInterrupt`; `timerBegin(frequency)` `timerAttachInterrupt` `timerAlarm` `timerWrite`…; `esp_sleep_enable_…` `esp_deep_sleep_start` `esp_light_sleep_start`, `RTC_DATA_ATTR`; `Ticker` | 59 |
| Wi-Fi | `WiFi.mode` `begin` `status` `localIP` `RSSI` `macAddress` `scanNetworks` `softAP` `onEvent` `disconnect` `reconnect` | 60 |
| Web | `WebServer`, `HTTPClient`, `WiFiClient` / `NetworkClient`, `configTime` `getLocalTime` | 61 |
| MQTT | `PubSubClient` (MIT) | 62 |
| Bluetooth LE | `BLEDevice` `BLEServer` `BLEService` `BLECharacteristic` `BLEAdvertising` | 64 |
| Board and storage | `ESP.restart` `getChipModel` `getChipCores` `getCpuFreqMHz`; `getFreeHeap`; `Preferences` (kept while the studio is open) | 52; 58 (`getFreeHeap`); 67 (`Preferences`) |

## Old sketches (core 2.x)
Much of the internet still shows the 2.x functions. Release 3.0 removed them, and a real board's compiler refuses
them. Ours refuses them too, and **says what to write instead**:

| 2.x | Since 3.0 |
|---|---|
| `ledcSetup(channel, freq, bits)` and `ledcAttachPin(pin, channel)` | `ledcAttach(pin, freq, bits)` |
| `ledcWrite(channel, duty)` | `ledcWrite(pin, duty)` |
| `timerBegin(number, divider, countUp)` | `timerBegin(frequency)` |
| `timerAlarmWrite` and `timerAlarmEnable` | `timerAlarm(timer, value, autoreload, count)` |
| `ledcDetachPin(pin)` | `ledcDetach(pin)` |
| `timerAttachInterrupt(timer, fn, edge)` | `timerAttachInterrupt(timer, fn)` |
| `hallRead()` | removed: no Hall sensor support |
| `adcAttachPin` `analogSetClockDiv` `analogSetVRefPin` | removed: leave them out |

The messages are made in `apps/compile/src/esp32-hints.ts` from what the compiler did not find, so nothing in the
core stands in the way of a sketch's own functions. The same place says *not available on the virtual ESP32 yet* for
functions of a later Day, and explains the registers of other chips. `ledcWrite(channel, duty)` compiles on a real
board and drives the wrong pin: the message for `ledcSetup` mentions it. `ESP_ARDUINO_VERSION` is 4.0.0, so a sketch
that asks for the version takes its new functions.

PWM (Day 54, ADR 046): since 4.0, `ledcWrite` accepts 0 to 2^bits *inclusive* (256 at 8 bits is fully on, more counts as 256);
`analogWrite` keeps 0 to 2^bits − 1.
`ESP32Servo` is our own (`apps/compile/esp32/platform/libraries`), written from the original's README: `Servo` with all its
functions, and of `ESP32PWM` only `allocateTimer`, which does nothing. `ledcFadeWithInterrupt` comes on Day 59.

## Not planned for v1.0
Registers (`GPIO.out_w1ts`, `REG_WRITE`), ESP-IDF driver calls (`gpio_config`, `i2s_…`), inline assembler, the ULP
processor, OTA updates, camera, Matter, Zigbee, ESP-NOW and classic Bluetooth. A sketch that uses one does not
compile, and the message should name the function.
