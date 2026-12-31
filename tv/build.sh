#!/bin/sh
# Build android/out/grotto-tv.apk with the SDK tools from setup-toolchain.sh.
set -eu

cd "$(dirname "$0")"
cp ../aquarium.js assets/
test -f assets/creatures.js || { echo "assets/creatures.js missing: python3 snapshot.py"; exit 1; }
root=$HOME/toolchain
export JAVA_HOME="$root/jdk" PATH="$root/jdk/bin:$PATH"
tools=$root/android/build-tools/34.0.0
jar_android=$root/android/platforms/android-28/android.jar
# Updates must be signed with the same key: losing it means uninstalling first.
keystore=$root/grotto-tv.keystore

rm -rf out
mkdir -p out/classes out/dex
"$tools/aapt2" compile --dir res -o out/res.zip
"$tools/aapt2" link -I "$jar_android" --manifest AndroidManifest.xml \
    --min-sdk-version 25 --target-sdk-version 28 -A assets -o out/unsigned.apk out/res.zip
javac --release 8 -classpath "$jar_android" -d out/classes src/xyz/ravenscrest/grotto/*.java
"$tools/d8" --min-api 25 --lib "$jar_android" --output out/dex $(find out/classes -name '*.class')
if command -v zip >/dev/null; then
    zip -qj out/unsigned.apk out/dex/classes.dex
else
    jar uf out/unsigned.apk -C out/dex classes.dex
fi
"$tools/zipalign" -f 4 out/unsigned.apk out/aligned.apk
if [ ! -f "$keystore" ]; then
    keytool -genkeypair -keystore "$keystore" -storepass android -keypass android \
        -alias grotto -keyalg RSA -keysize 2048 -validity 10000 -dname CN=grotto-tv
fi
"$tools/apksigner" sign --ks "$keystore" --ks-pass pass:android --out out/grotto-tv.apk out/aligned.apk
echo "built $PWD/out/grotto-tv.apk"
