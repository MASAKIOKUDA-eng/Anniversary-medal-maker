#!/bin/sh
# medal.wasm を作り、web/ に置く
set -eu
cd "$(dirname "$0")"
cargo build --locked --release --target wasm32-unknown-unknown -p medal-wasm
cp target/wasm32-unknown-unknown/release/medal_wasm.wasm web/medal.wasm
