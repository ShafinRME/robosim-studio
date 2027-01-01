# The WebAssembly toolchain of the virtual ESP32 (ADR 045): clang from wasi-sdk 35 and Binaryen's wasm-opt,
# official releases checked by SHA-256. Used by `pnpm esp32:build`; Day 52 makes it a part of the service.
# Licences: Apache-2.0 (LLVM with its exception); the C library in the result is MIT / BSD / Apache-2.0.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS get
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
RUN mkdir -p /w /b && cd /tmp \
 && (curl -fsSL -o w.tgz https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-x86_64-linux.tar.gz & \
     curl -fsSL -o b.tgz https://github.com/WebAssembly/binaryen/releases/download/version_134.a/binaryen-version_134.a-x86_64-linux.tar.gz & wait) \
 && echo "92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72  w.tgz" | sha256sum -c - \
 && echo "1d36402f83ccef82f7d53ed5cc4a1f55b73b4e9e141e469397cdcdc33d46f6dd  b.tgz" | sha256sum -c - \
 && tar xzf w.tgz -C /w --strip-components=1 && tar xzf b.tgz -C /b --strip-components=1 && rm *.tgz

FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
COPY --from=get /w /opt/wasm
COPY --from=get /b/bin/wasm-opt /opt/wasm/bin/
COPY build.sh /opt/robosim/
USER node
ENTRYPOINT ["sh", "/opt/robosim/build.sh"]
