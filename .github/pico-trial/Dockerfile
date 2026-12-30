FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
ARG ARDUINO_CLI_VERSION=1.6.0
ARG ARDUINO_CLI_SHA256=321ee249f44c78053234fec0f36101092bc6021bf24939e15e0cc2449c5ed250
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl python3 procps time \
 && curl -fsSL -o /tmp/cli.tgz "https://github.com/arduino/arduino-cli/releases/download/v${ARDUINO_CLI_VERSION}/arduino-cli_${ARDUINO_CLI_VERSION}_Linux_64bit.tar.gz" \
 && echo "${ARDUINO_CLI_SHA256}  /tmp/cli.tgz" | sha256sum -c - \
 && tar -xzf /tmp/cli.tgz -C /usr/local/bin arduino-cli \
 && mkdir /opt/pico && curl -fsSL -o /opt/pico/package_rp2040_index.json https://github.com/earlephilhower/arduino-pico/releases/download/6.5.0/package_rp2040_index.json \
 && sha256sum /opt/pico/package_rp2040_index.json \
 && useradd --create-home compiler && chmod -R a+rX /opt/pico
USER compiler
WORKDIR /home/compiler
RUN arduino-cli config init && arduino-cli config set updater.enable_notification false \
 && arduino-cli config set board_manager.additional_urls file:///opt/pico/package_rp2040_index.json \
 && arduino-cli core update-index && arduino-cli core install rp2040:rp2040@6.5.0 \
 && rm -rf .arduino15/staging .arduino15/tmp
COPY sketches/ /home/compiler/sketches/
