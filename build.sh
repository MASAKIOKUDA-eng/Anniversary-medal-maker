#!/bin/sh
# medal.wasm を作り、配信するファイルだけを dist/ に集める
set -eu
cd "$(dirname "$0")"
cargo build --locked --release --target wasm32-unknown-unknown -p medal-wasm
cp target/wasm32-unknown-unknown/release/medal_wasm.wasm web/medal.wasm
rm -rf dist
mkdir -p dist/fonts
cp web/index.html web/style.css web/app.js web/medal.wasm dist/
cp web/fonts/*.css web/fonts/*.woff2 web/fonts/LICENSE.txt dist/fonts/
