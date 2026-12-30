#!/usr/bin/env bash
# Reprodukovateľná príprava offline engína TinyASR (Apache-2.0) pre Android.
#
# Zdroj: https://github.com/dkaraush/tinyasr (pinnutý commit nižšie)
# Licencia: Apache License 2.0 (vrátane modelových súborov v models/,
# overené v README a LICENSE daného commitu; trénovacie dáta YODAS v3 CC BY 3.0,
# Silero VAD MIT). Vlastná JNI vrstva v app/src/main/cpp je tiež Apache-2.0.
#
# Požiadavky: git, curl/gzip, rustup + cieľe aarch64-linux-android a x86_64-linux-android,
# Android NDK (premjenná ANDROID_NDK_HOME alebo ANDROID_HOME/ndk/...).
# Výstupy: app/src/main/jniLibs/<abi>/libtinyasr_jni.so a app/src/main/assets/tinyasr/*
set -euo pipefail

REV="c2e03f26442ab2e4b9e14c3919a85eede2f86d84"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${TMPDIR:-/tmp}/opencode/tinyasr-build"
SRC="$WORK/tinyasr"
NDK="${ANDROID_NDK_HOME:-${ANDROID_HOME:-/usr/local/lib/android/sdk}/ndk/27.3.13750724}"
BIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"

if [ ! -d "$SRC/.git" ]; then
    mkdir -p "$WORK"
    git clone --depth 1 https://github.com/dkaraush/tinyasr.git "$SRC"
fi
git -C "$SRC" fetch -q --depth 1 origin "$REV"
git -C "$SRC" checkout -q --detach FETCH_HEAD

rustup target add aarch64-linux-android x86_64-linux-android

for ABI in arm64-v8a x86_64; do
    case "$ABI" in
        arm64-v8a) RUST_TARGET="aarch64-linux-android" ;;
        x86_64) RUST_TARGET="x86_64-linux-android" ;;
    esac
    export CARGO_TARGET_${RUST_TARGET^^//-/_}_LINKER="$BIN/${RUST_TARGET}23-clang"
    cargo build --manifest-path "$SRC/Cargo.toml" --release --features c-api --target "$RUST_TARGET"
    mkdir -p "$ROOT/app/src/main/jniLibs/$ABI"
    "$BIN/${RUST_TARGET}23-clang++" -shared -O2 -fPIC -std=c++17 \
        -I "$SRC/include" \
        "$ROOT/app/src/main/cpp/tinyasr_jni.cpp" \
        "$SRC/target/$RUST_TARGET/release/libtinyasr.a" \
        -o "$ROOT/app/src/main/jniLibs/$ABI/libtinyasr_jni.so" -llog -lm
    "$BIN/llvm-strip" "$ROOT/app/src/main/jniLibs/$ABI/libtinyasr_jni.so"
done

mkdir -p "$ROOT/app/src/main/assets/tinyasr" "$ROOT/LICENSES"
# Model pl-cs-sk obsahuje slovenčinu (kód sk), overené cez tinyasr_lang(): pl, cs, sk.
gzip -dc "$SRC/models/pl-cs-sk.tzf.gz" > "$ROOT/app/src/main/assets/tinyasr/pl-cs-sk.tzf"
gzip -dc "$SRC/models/silero_vad.onnx.gz" > "$ROOT/app/src/main/assets/tinyasr/silero_vad.onnx"
cp "$SRC/LICENSE" "$ROOT/LICENSES/TinyASR-APACHE-2.0.txt"

echo "TinyASR $REV pripravený (Apache-2.0, jazyky: pl, cs, sk)."
