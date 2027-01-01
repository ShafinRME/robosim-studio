// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
// Sketches ask for the version to choose between the functions of 2.x and those since 3.0.
#pragma once

#define ESP_ARDUINO_VERSION_MAJOR 4
#define ESP_ARDUINO_VERSION_MINOR 0
#define ESP_ARDUINO_VERSION_PATCH 0
#define ESP_ARDUINO_VERSION_VAL(major, minor, patch) (((major) << 16) | ((minor) << 8) | (patch))
#define ESP_ARDUINO_VERSION \
  ESP_ARDUINO_VERSION_VAL(ESP_ARDUINO_VERSION_MAJOR, ESP_ARDUINO_VERSION_MINOR, ESP_ARDUINO_VERSION_PATCH)
#define ESP_ARDUINO_VERSION_STR "4.0.0"
