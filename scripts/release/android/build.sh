#!/usr/bin/env bash
# The release APK of apps/native for android.yml (#3077), with Android's test
# signature: sign.sh puts the real one on it. Needs `bun install` before it and
# a GitHub Ubuntu runner (it removes tools to make room).
#   build.sh <folder for the APK>
# Push notifications (#6347) need EAS_PROJECT_ID (the Expo project) and
# GOOGLE_SERVICES_BASE64 (Firebase's google-services.json in base64). With
# neither, the app says that push is not available; only one is an error.
set -euo pipefail
out="${1:?usage: build.sh <out>}"
mkdir -p "$out"

if [ -n "${EAS_PROJECT_ID:-}${GOOGLE_SERVICES_BASE64:-}" ]; then
	if ! grep -qxE '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}' <<< "${EAS_PROJECT_ID:-}"; then
		echo "::error::EAS_PROJECT_ID is missing or not a project id"
		exit 1
	fi
	export GOOGLE_SERVICES_FILE="$RUNNER_TEMP/google-services.json"
	if ! base64 -d <<< "${GOOGLE_SERVICES_BASE64:-}" > "$GOOGLE_SERVICES_FILE" ||
		! jq -es 'any(.[].client[]; .client_info.android_client_info.package_name == "tf.titan.hype")' \
			"$GOOGLE_SERVICES_FILE" > /dev/null; then
		echo "::error::GOOGLE_SERVICES_BASE64 is missing or not for tf.titan.hype"
		exit 1
	fi
fi

# React Native 0.88 builds with Java 17.
export JAVA_HOME="${JAVA_HOME_17_X64:-$JAVA_HOME}"
sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/.ghcup
(yes || true) | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses > /dev/null

version=$(jq -r .expo.version apps/native/app.json)
(
	cd apps/native
	export NODE_ENV=production
	export EXPO_PUBLIC_SERVER_URL=https://titan.tf
	export EXPO_PUBLIC_SITE_URL=https://titan.tf
	# The app is not in a store: "Update" opens our own page.
	export EXPO_PUBLIC_ANDROID_STORE_URL=https://titan.tf/downloads
	bunx expo prebuild --platform android --no-install
	cd android
	# Phones (64 and 32 bit), and x86_64 for Chromebooks and the emulator, which
	# must test the very file that players get.
	./gradlew --no-daemon --console=plain \
		-PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64 \
		-Dorg.gradle.jvmargs="-Xmx4g -XX:MaxMetaspaceSize=1g" \
		:app:assembleRelease
)
apk="$out/titan-tf-$version.apk"
cp apps/native/android/app/build/outputs/apk/release/app-release.apk "$apk"

tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -n 1)
info=$("$tools/aapt2" dump badging "$apk")
grep -E '^(package|sdkVersion|targetSdkVersion|native-code)' <<< "$info" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
grep -q "^package: name='tf.titan.hype' .*versionName='$version'" <<< "$info"
if grep -q '^application-debuggable' <<< "$info"; then
	echo "::error::this is a debug build"
	exit 1
fi
push=off
if [ -n "${GOOGLE_SERVICES_FILE:-}" ]; then
	# Without either, the app starts and no push ever arrives.
	"$tools/aapt2" dump resources "$apk" > "$RUNNER_TEMP/resources.txt"
	grep -q 'string/google_app_id' "$RUNNER_TEMP/resources.txt"
	unzip -p "$apk" assets/app.config |
		jq -e --arg id "$EAS_PROJECT_ID" '.extra.eas.projectId == $id' > /dev/null
	push=on
fi
echo "Push notifications: $push" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
ls -l "$apk"
