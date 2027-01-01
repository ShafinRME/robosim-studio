// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include <stdint.h>
#include <string.h>

// An ESP32 reads its flash like other memory, so these do nothing special.
#define PROGMEM
#define PGM_P const char*
#define PGM_VOID_P const void*
#define pgm_read_byte(at) (*reinterpret_cast<const uint8_t*>(at))
#define pgm_read_word(at) (*reinterpret_cast<const uint16_t*>(at))
#define pgm_read_dword(at) (*reinterpret_cast<const uint32_t*>(at))
#define pgm_read_float(at) (*reinterpret_cast<const float*>(at))
#define pgm_read_ptr(at) (*reinterpret_cast<const void* const*>(at))
#define memcpy_P memcpy
#define strcpy_P strcpy
#define strncpy_P strncpy
#define strcat_P strcat
#define strcmp_P strcmp
#define strncmp_P strncmp
#define strlen_P strlen
#define strstr_P strstr
#define sprintf_P sprintf
#define snprintf_P snprintf
