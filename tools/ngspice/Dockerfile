# ngspice as a TEST REFERENCE only (ADR 024 §2): it never ships to users. Built from the official
# ngspice-47 release, checked against the SHA-256 that SourceForge publishes, on a pinned Debian.
# Standard configuration (KLU on: ngspice-47 does not compile with --disable-klu). Licences do not
# matter here because this image is never distributed.
FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e

ARG NGSPICE_VERSION=47
ARG NGSPICE_SHA256=894e649651f1838a14095e5a5439e7d3aa63e87ede14d283173fda4fcdef675f

RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential bison flex ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/ngspice.tar.gz \
      "https://master.dl.sourceforge.net/project/ngspice/ng-spice-rework/${NGSPICE_VERSION}/ngspice-${NGSPICE_VERSION}.tar.gz" \
 && echo "${NGSPICE_SHA256}  /tmp/ngspice.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/ngspice.tar.gz -C /tmp \
 && cd /tmp/ngspice-${NGSPICE_VERSION} \
 && ./configure --with-x=no --with-readline=no --disable-debug --disable-openmp \
      --disable-osdi \
 && make -j"$(nproc)" \
 && make install \
 && cd / && rm -rf /tmp/ngspice*

# Non-root, no network needed at run time.
RUN useradd --create-home spice
USER spice
WORKDIR /work
ENTRYPOINT ["ngspice"]
