# RoboSim Studio compile service (ADR 031). Build from this folder:
#   docker build -t robosim-compile apps/compile
#   docker run --rm -p 3200:3200 robosim-compile
#
# Toolchain licences: arduino-cli, avr-gcc and arm-none-eabi-gcc (GPL-3.0), the Arduino AVR core and
# arduino-pico (LGPL-2.1, with the BSD-3 Pico SDK) are downloaded into this image at build time and run as separate programs. None of them is part
# of the repository or linked into our MIT code; the HEX files they produce belong to the user.
# Arduino libraries: docker/libraries.txt, with their versions and licences (MIT, BSD, Apache-2.0,
# and LGPL-2.1 for Arduino's own, on the same terms as the core).

# The virtual ESP32 (ADR 045): clang from wasi-sdk and Binaryen's wasm-opt (Apache-2.0), and our own core.
# Official releases, checked by SHA-256. Only what a compile needs goes on.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS wasm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
RUN mkdir -p /w /b && cd /tmp \
 && (curl -fsSL -o w.tgz https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-x86_64-linux.tar.gz & \
     curl -fsSL -o b.tgz https://github.com/WebAssembly/binaryen/releases/download/version_134.a/binaryen-version_134.a-x86_64-linux.tar.gz & wait) \
 && echo "92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72  w.tgz" | sha256sum -c - \
 && echo "1d36402f83ccef82f7d53ed5cc4a1f55b73b4e9e141e469397cdcdc33d46f6dd  b.tgz" | sha256sum -c - \
 && tar xzf w.tgz -C /w --strip-components=1 && tar xzf b.tgz -C /b --strip-components=1 && rm *.tgz
RUN mkdir -p /o/bin /o/lib /o/share/wasi-sysroot/lib \
 && cp -L /w/bin/clang /w/bin/clang.cfg /w/bin/clang++.cfg /w/bin/wasm-ld /w/bin/llvm-ar /b/bin/wasm-opt /o/bin/ \
 && ln -s clang /o/bin/clang++ \
 && cp -L /w/lib/libLLVM.so.23.1-wasi-sdk /w/lib/libclang-cpp.so.23.1-wasi-sdk /w/lib/libxml2.so.16 \
      /w/lib/libedit.so.0 /o/lib/ \
 && cp -a /w/lib/clang /o/lib/ \
 && cp -a /w/share/wasi-sysroot/include /o/share/wasi-sysroot/ \
 && cp -a /w/share/wasi-sysroot/lib/wasm32-wasip1 /o/share/wasi-sysroot/lib/ \
 && /o/bin/clang --version && /o/bin/wasm-opt --version

# node 22.24.0, Debian bookworm, pinned by digest (Dependabot keeps it current).
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214

ARG ARDUINO_CLI_VERSION=1.6.0
ARG ARDUINO_CLI_SHA256=321ee249f44c78053234fec0f36101092bc6021bf24939e15e0cc2449c5ed250
ARG AVR_CORE_VERSION=1.8.8
ARG PICO_CORE_VERSION=6.5.0
ARG PICO_INDEX_SHA256=b1cd07530bce33ee556c91f2ebc1d47eedd540e9ac6a8bc099e984c400d11d1f

# tini reaps the compiler processes a timeout kills (node as PID 1 would leave zombies).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl tini \
 && curl -fsSL -o /tmp/cli.tgz \
      "https://github.com/arduino/arduino-cli/releases/download/v${ARDUINO_CLI_VERSION}/arduino-cli_${ARDUINO_CLI_VERSION}_Linux_64bit.tar.gz" \
 && echo "${ARDUINO_CLI_SHA256}  /tmp/cli.tgz" | sha256sum -c - \
 && tar -xzf /tmp/cli.tgz -C /usr/local/bin arduino-cli \
 && rm /tmp/cli.tgz \
 && mkdir -p /opt/robosim/pico \
 && curl -fsSL -o /opt/robosim/package_rp2040_index.json \
      "https://github.com/earlephilhower/arduino-pico/releases/download/${PICO_CORE_VERSION}/package_rp2040_index.json" \
 && echo "${PICO_INDEX_SHA256}  /opt/robosim/package_rp2040_index.json" | sha256sum -c - \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 --shell /usr/sbin/nologin compiler \
 && chown compiler /opt/robosim/pico

COPY docker/limit-wrapper.sh docker/libraries.txt docker/pico-index.mjs docker/pico-core.sh /opt/robosim/
RUN node /opt/robosim/pico-index.mjs /opt/robosim/package_rp2040_index.json "${PICO_CORE_VERSION}"

USER compiler
WORKDIR /home/compiler

# The Pico core (ADR 042) comes from its own index, checked by its SHA-256 above; the index holds the
# checksums of the core and of its compiler, which arduino-cli checks. Trimmed in the same layer.
# 125 MHz is the speed of the studio's Pico, and of MicroPython on it.
ENV PICO_FQBN=rp2040:rp2040:rpipico:freq=125
RUN arduino-cli config init \
 && arduino-cli config set updater.enable_notification false \
 && arduino-cli config set board_manager.additional_urls file:///opt/robosim/package_rp2040_index.json \
 && arduino-cli core update-index \
 && arduino-cli core install "rp2040:rp2040@${PICO_CORE_VERSION}" \
 && sh /opt/robosim/pico-core.sh \
 && rm -rf /home/compiler/.arduino15/staging /home/compiler/.arduino15/tmp

# The AVR core comes from Arduino's signed package index (archives checked against its checksums).
# Afterwards: the downloaded archives go, and the 62 MB library index is replaced by an empty one.
# arduino-cli parses that index on every compile (and downloads it again if the file is missing).
# Libraries come from the same signed index, at pinned versions and without pulling in others.
# A dropped connection: each download is tried again, and what has arrived is kept.
RUN again() { for try in 1 2 3 4 5 6; do "$@" && return 0; sleep 5; done; return 1; } \
 && again arduino-cli core update-index \
 && again arduino-cli core install "arduino:avr@${AVR_CORE_VERSION}" \
 && again arduino-cli lib update-index \
 && sed -n 's/^\([^#|]*@[^ |]*\) *|.*/\1/p' /opt/robosim/libraries.txt > /tmp/libraries \
 && while IFS= read -r library; do \
      again arduino-cli lib install --no-deps "$library" < /dev/null || exit 1; \
    done < /tmp/libraries \
 && rm /tmp/libraries \
 && rm -rf /home/compiler/Arduino/libraries/*/examples \
 && rm -rf /home/compiler/.arduino15/staging /home/compiler/.arduino15/tmp \
 && echo '{"libraries":[]}' > /home/compiler/.arduino15/library_index.json \
 && rm -f /home/compiler/.arduino15/library_index.json.sig

USER root
COPY --from=wasm /o /opt/robosim/wasm
COPY esp32/platform /home/compiler/Arduino/hardware/robosim/esp32
COPY docker/esp32.sh /opt/robosim/
RUN sh /opt/robosim/esp32.sh && rm /opt/robosim/esp32.sh
# Limit wrappers: every compiler tool arduino-cli starts runs under ulimit (memory, CPU, file size).
RUN real="$(ls -d /home/compiler/.arduino15/packages/arduino/tools/avr-gcc/*/bin)" \
 && mkdir -p /opt/robosim/limits \
 && for tool in avr-gcc avr-g++ avr-gcc-ar avr-objcopy avr-size; do \
      sed "s|@REAL@|${real}/${tool}|" /opt/robosim/limit-wrapper.sh > "/opt/robosim/limits/${tool}"; \
      chmod 755 "/opt/robosim/limits/${tool}"; \
    done \
 && real="$(ls -d /home/compiler/.arduino15/packages/rp2040/tools/pqt-gcc/*/bin)" \
 && for tool in gcc g++ ar objcopy size; do \
      sed "s|@REAL@|${real}/arm-none-eabi-${tool}|" /opt/robosim/limit-wrapper.sh \
        > "/opt/robosim/limits/arm-none-eabi-${tool}"; \
      chmod 755 "/opt/robosim/limits/arm-none-eabi-${tool}"; \
    done \
 && for tool in clang clang++ llvm-ar wasm-opt; do \
      sed "s|@REAL@|/opt/robosim/wasm/bin/${tool}|" /opt/robosim/limit-wrapper.sh > "/opt/robosim/limits/${tool}"; \
      chmod 755 "/opt/robosim/limits/${tool}"; \
    done \
 && chown -R root:root /opt/robosim/pico \
 && rm /opt/robosim/limit-wrapper.sh /opt/robosim/pico-core.sh /opt/robosim/pico-index.mjs

ENV NODE_ENV=production \
    PORT=3200 \
    COMPILE_WORK_DIR=/tmp \
    COMPILER_BUILD_PROPERTIES="compiler.path=/opt/robosim/limits/" \
    TOOLCHAIN_CLI_VERSION=${ARDUINO_CLI_VERSION} \
    TOOLCHAIN_CORES="arduino:avr@${AVR_CORE_VERSION} rp2040:rp2040@${PICO_CORE_VERSION} robosim:esp32@1.0.0"

USER compiler
# Warm the core cache of each board with exactly the service's flags: every later compile links it
# (≈ 4 s instead of 25.6 s on a 0.1-CPU instance).
RUN mkdir -p /tmp/warm/warm \
 && printf 'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, !digitalRead(13)); delay(500); }\n' \
      > /tmp/warm/warm/warm.ino \
 && for fqbn in arduino:avr:uno arduino:avr:nano:cpu=atmega328 arduino:avr:mega:cpu=atmega2560 \
      "${PICO_FQBN}" robosim:esp32:devkit; do \
      GOMAXPROCS=1 arduino-cli compile --fqbn "$fqbn" --warnings default \
        --build-property "compiler.path=/opt/robosim/limits/" /tmp/warm/warm || exit 1; \
    done \
 && rm -rf /tmp/warm /home/compiler/.cache/arduino/sketches \
 && test "$(ls /home/compiler/.cache/arduino/cores/*/core.a | wc -l)" = 5
COPY docker/precompile-libraries.sh docker/pico-trim.sh /opt/robosim/
RUN sh /opt/robosim/precompile-libraries.sh && sh /opt/robosim/pico-trim.sh
# A sketch's compile only reads the libraries.
USER root
RUN chown -R root:root /home/compiler/Arduino && rm /opt/robosim/precompile-libraries.sh /opt/robosim/pico-trim.sh
USER compiler

# Service code: owned by root, read-only for the compiler user. No npm dependencies at run time.
COPY --chown=root:root package.json /app/package.json
COPY --chown=root:root src/ /app/src/
WORKDIR /app

EXPOSE 3200
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.ts"]
