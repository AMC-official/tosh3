#!/bin/sh
# Builds the FreeBSD amd64 release asset for Tosh3.
#
# tauri-bundler has no FreeBSD package type, so `tauri build` must run with
# --no-bundle. This script builds the bare binary, wraps it in a tar.gz with
# the licence and the README, and writes a SHA-256 line next to it.
#
# Run it from anywhere on a FreeBSD amd64 machine:
#   sh scripts/release-freebsd.sh
#
# Environment:
#   SKIP_INSTALL=1   reuse node_modules instead of running npm ci
#   OUT_DIR=path     where the archive goes (default: release/)
#   UPLOAD_TAG=vX.Y  also attach the archive to that GitHub release with gh

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

OUT_DIR=${OUT_DIR:-release}
NAME=tosh3-freebsd-amd64
BIN=src-tauri/target/release/tosh3

fail() {
	printf 'error: %s\n' "$*" >&2
	exit 1
}

[ "$(uname -s)" = FreeBSD ] ||
	fail "run this on FreeBSD, not $(uname -s): the binary must be built natively"
[ "$(uname -m)" = amd64 ] ||
	fail "run this on FreeBSD amd64, not $(uname -m)"

for tool in node npm cargo; do
	command -v "$tool" >/dev/null 2>&1 || fail "$tool is not installed"
done

VERSION=$(node -p "require('./package.json').version")
printf 'Building Tosh3 %s for FreeBSD amd64\n' "$VERSION"

if [ "${SKIP_INSTALL:-0}" != 1 ]; then
	npm ci
fi

if command -v pkg-config >/dev/null 2>&1 || command -v pkgconf >/dev/null 2>&1; then
	# FreeBSD ships bzip2 without a pkg-config file, but freetype2 requires
	# bzip2.pc. Write the file for the installed library.
	if [ ! -f /usr/local/libdata/pkgconfig/bzip2.pc ]; then
		mkdir -p /usr/local/libdata/pkgconfig
		cat >/usr/local/libdata/pkgconfig/bzip2.pc <<'EOF'
prefix=/usr/local
exec_prefix=${prefix}
libdir=${exec_prefix}/lib
includedir=${prefix}/include

Name: bzip2
Description: bzip2 compression library
Version: 1.0.8
Libs: -L${libdir} -lbz2
Cflags: -I${includedir}
EOF
	fi
fi

# tauri build runs beforeBuildCommand (npm run build:tauri) and then cargo.
# The npm CLI has no FreeBSD binary, so on a machine without one the same two
# steps run directly. The custom-protocol feature is required: without it the
# binary is a dev build and opens devUrl (localhost) instead of dist/.
if npx --yes @tauri-apps/cli@2 build --no-bundle; then
	:
else
	npm run build:tauri
	( cd src-tauri && cargo build --release --features tauri/custom-protocol )
fi

[ -f "$BIN" ] || fail "the build finished but $BIN is missing"

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/$NAME"
cp "$BIN" "$STAGE/$NAME/tosh3"
cp LICENSE README.md "$STAGE/$NAME/"

cat >"$STAGE/$NAME/INSTALL.txt" <<EOF
Tosh3 $VERSION for FreeBSD amd64
================================

Install:

  doas cp tosh3 /usr/local/bin/tosh3
  doas chmod 755 /usr/local/bin/tosh3

Run:

  tosh3

The binary needs GTK 3 and WebKitGTK 4.1 at run time:

  doas pkg install gtk3 webkit2-gtk_41 librsvg2 libxdo libayatana-appindicator

The app keeps its projects in the browser storage of its own profile, so
nothing else is needed to start.
EOF

mkdir -p "$OUT_DIR"
tar -C "$STAGE" -czf "$OUT_DIR/$NAME.tar.gz" "$NAME"

if command -v sha256sum >/dev/null 2>&1; then
	HASH=$(sha256sum "$OUT_DIR/$NAME.tar.gz" | cut -d' ' -f1)
else
	HASH=$(sha256 -q "$OUT_DIR/$NAME.tar.gz")
fi

# Keep one line per file when the script runs more than once.
if [ -f "$OUT_DIR/SHA256SUMS" ]; then
	grep -v " $NAME.tar.gz\$" "$OUT_DIR/SHA256SUMS" >"$OUT_DIR/SHA256SUMS.tmp" || true
	mv "$OUT_DIR/SHA256SUMS.tmp" "$OUT_DIR/SHA256SUMS"
fi
printf '%s  %s\n' "$HASH" "$NAME.tar.gz" >>"$OUT_DIR/SHA256SUMS"

printf '\n%s\n' "$OUT_DIR/$NAME.tar.gz"
ls -lh "$OUT_DIR/$NAME.tar.gz" | awk '{print $5}'
cat "$OUT_DIR/SHA256SUMS"

if [ -n "${UPLOAD_TAG:-}" ]; then
	command -v gh >/dev/null 2>&1 || fail "UPLOAD_TAG is set but gh is not installed"
	gh release upload "$UPLOAD_TAG" "$OUT_DIR/$NAME.tar.gz" --clobber
	printf 'Uploaded %s to %s\n' "$NAME.tar.gz" "$UPLOAD_TAG"
fi
