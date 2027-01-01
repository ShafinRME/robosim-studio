// RoboSim Studio: virtual ESP32 core (ADR 045). Our own work, MIT licence; nothing of Espressif's core is in it.
#pragma once

#include <stdint.h>
#include <string.h>

#include <string>
#include <type_traits>
#include <utility>

// Text in flash memory: on an ESP32 it is read like any other text.
class __FlashStringHelper;
#define PSTR(text) (text)
#define F(text) (reinterpret_cast<const __FlashStringHelper*>(PSTR(text)))

#define DEC 10
#define HEX 16
#define OCT 8
#define BIN 2

/** A whole number as text, in base 2 to 36. */
std::string rs_integer(unsigned long long value, bool negative, int base);
/** A decimal number as text, rounded to this many places. */
std::string rs_decimal(double value, int places);

template <class Value>
using IfInteger = std::enable_if_t<std::is_integral_v<Value> && !std::is_same_v<Value, char> &&
                                       !std::is_same_v<Value, bool>,
                                   int>;

template <class Value>
std::string rs_number(Value value, int base) {
  // As on the real core, only a decimal number has a minus sign; other bases show the bits.
  if constexpr (std::is_signed_v<Value>) {
    if (value < 0 && base == 10) {
      return rs_integer(0ULL - static_cast<unsigned long long>(static_cast<long long>(value)), true, 10);
    }
  }
  return rs_integer(static_cast<std::make_unsigned_t<Value>>(value), false, base);
}

/** The text object of the Arduino language. */
class String {
 public:
  String() {}
  String(const char* text) : text_(text ? text : "") {}
  String(const char* text, size_t length) : text_(text ? std::string(text, length) : "") {}
  String(const __FlashStringHelper* text) : String(reinterpret_cast<const char*>(text)) {}
  String(const std::string& text) : text_(text) {}
  explicit String(char value) : text_(1, value) {}
  explicit String(bool value) : text_(value ? "1" : "0") {}
  template <class Value, IfInteger<Value> = 0>
  explicit String(Value value, int base = 10) : text_(rs_number(value, base)) {}
  explicit String(float value, int places = 2) : text_(rs_decimal(value, places)) {}
  explicit String(double value, int places = 2) : text_(rs_decimal(value, places)) {}

  const char* c_str() const { return text_.c_str(); }
  unsigned int length() const { return text_.size(); }
  bool isEmpty() const { return text_.empty(); }
  void clear() { text_.clear(); }
  bool reserve(unsigned int size) {
    text_.reserve(size);
    return true;
  }
  explicit operator bool() const { return true; }
  const char* begin() const { return text_.data(); }
  const char* end() const { return text_.data() + text_.size(); }

  bool concat(const String& other) {
    text_ += other.text_;
    return true;
  }
  bool concat(const char* text, unsigned int length) {
    if (text) text_.append(text, length);
    return true;
  }
  template <class Value>
  bool concat(const Value& value) {
    return concat(String(value));
  }
  template <class Value>
  String& operator+=(const Value& value) {
    concat(value);
    return *this;
  }

  char charAt(unsigned int index) const { return index < text_.size() ? text_[index] : 0; }
  void setCharAt(unsigned int index, char value) {
    if (index < text_.size()) text_[index] = value;
  }
  char operator[](unsigned int index) const { return charAt(index); }
  char& operator[](unsigned int index) {
    static char nowhere;
    nowhere = 0;
    return index < text_.size() ? text_[index] : nowhere;
  }

  int compareTo(const String& other) const { return text_.compare(other.text_); }
  bool equals(const String& other) const { return text_ == other.text_; }
  bool equalsIgnoreCase(const String& other) const {
    return text_.size() == other.text_.size() && strcasecmp(c_str(), other.c_str()) == 0;
  }
  bool startsWith(const String& part) const { return startsWith(part, 0); }
  bool startsWith(const String& part, unsigned int from) const {
    return from <= text_.size() && text_.compare(from, part.text_.size(), part.text_) == 0;
  }
  bool endsWith(const String& part) const {
    return text_.size() >= part.text_.size() && startsWith(part, text_.size() - part.text_.size());
  }

  int indexOf(char value, unsigned int from = 0) const { return at(text_.find(value, from)); }
  int indexOf(const String& part, unsigned int from = 0) const {
    return at(text_.find(part.text_, from));
  }
  int lastIndexOf(char value) const { return at(text_.rfind(value)); }
  int lastIndexOf(char value, unsigned int from) const { return at(text_.rfind(value, from)); }
  int lastIndexOf(const String& part) const { return at(text_.rfind(part.text_)); }
  int lastIndexOf(const String& part, unsigned int from) const {
    return at(text_.rfind(part.text_, from));
  }
  String substring(unsigned int from) const { return substring(from, text_.size()); }
  String substring(unsigned int from, unsigned int to) const {
    if (from > to) std::swap(from, to);
    return from >= text_.size() ? String() : String(text_.substr(from, to - from));
  }

  void replace(char find, char with) {
    for (char& c : text_) {
      if (c == find) c = with;
    }
  }
  void replace(const String& find, const String& with);
  void remove(unsigned int index) { remove(index, text_.size()); }
  void remove(unsigned int index, unsigned int count) {
    if (index < text_.size()) text_.erase(index, count);
  }
  void toLowerCase();
  void toUpperCase();
  void trim();

  long toInt() const { return atol(c_str()); }
  float toFloat() const { return static_cast<float>(atof(c_str())); }
  double toDouble() const { return atof(c_str()); }
  void toCharArray(char* to, unsigned int size, unsigned int from = 0) const;
  void getBytes(unsigned char* to, unsigned int size, unsigned int from = 0) const {
    toCharArray(reinterpret_cast<char*>(to), size, from);
  }

 private:
  static int at(size_t found) { return found == std::string::npos ? -1 : static_cast<int>(found); }
  std::string text_;
};

// "text" + number, number + "text" and every other order: one side is a String.
template <class Value>
String operator+(const String& left, const Value& right) {
  String sum(left);
  sum += right;
  return sum;
}
template <class Value, std::enable_if_t<!std::is_same_v<Value, String>, int> = 0>
String operator+(const Value& left, const String& right) {
  String sum(left);
  sum += right;
  return sum;
}
inline bool operator==(const String& a, const String& b) { return a.equals(b); }
inline bool operator!=(const String& a, const String& b) { return !a.equals(b); }
inline bool operator<(const String& a, const String& b) { return a.compareTo(b) < 0; }
inline bool operator>(const String& a, const String& b) { return a.compareTo(b) > 0; }
inline bool operator<=(const String& a, const String& b) { return a.compareTo(b) <= 0; }
inline bool operator>=(const String& a, const String& b) { return a.compareTo(b) >= 0; }
