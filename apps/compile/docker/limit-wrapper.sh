#!/bin/sh
# Runs one compiler tool under resource limits (ADR 031 §4). @REAL@ is replaced at image build.
# Virtual memory 384 MiB, CPU time 60 s, files written at most 64 MiB (512-byte blocks).
ulimit -v 393216 || exit 125
ulimit -t 60 || exit 125
ulimit -f 131072 || exit 125
# wasm-opt: one thread. More only need memory on a small server.
export BINARYEN_CORES=1
exec "@REAL@" "$@"
