import { describe, expect, it } from "vitest";

import { toolchainEnv } from "./runner.ts";

describe("toolchainEnv", () => {
  it("passes only the path, home and arduino-cli folder settings to the compiler", () => {
    const env = toolchainEnv({
      PATH: "/usr/bin",
      HOME: "/home/compiler",
      ALLOWED_ORIGINS: "https://robosim.app",
      DATABASE_URL: "postgres://secret",
      RENDER_SERVICE_ID: "srv-1",
      ARDUINO_DIRECTORIES_DATA: "/data",
      ARDUINO_BUILD_CACHE_PATH: "/cache",
      ARDUINO_NETWORK_PROXY: "http://proxy",
      TOOLCHAIN_CLI_VERSION: "1.6.0",
    });
    expect(env).toEqual({
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      GOMAXPROCS: "1",
      PATH: "/usr/bin",
      HOME: "/home/compiler",
      ARDUINO_DIRECTORIES_DATA: "/data",
      ARDUINO_BUILD_CACHE_PATH: "/cache",
    });
  });
});
