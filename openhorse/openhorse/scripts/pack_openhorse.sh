#!/usr/bin/env bash
# Build web UI and create openhorse.zip for CDN distribution.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT="$(dirname "$ROOT")"
NAME="$(basename "$ROOT")"
VERSION="$(date +%Y.%m.%d)"
OUT="${1:-$HOME/Desktop/openhorse.zip}"

echo "==> Building web dashboard..."
(
  cd "$ROOT/web"
  npm run build
)

echo "==> Writing version stamp..."
echo "$VERSION" > "$ROOT/OPENHORSE_VERSION"

echo "==> Fixing Windows batch CRLF line endings..."
python3 "$ROOT/scripts/fix_bat_crlf.py"

echo "==> Creating archive: $OUT"
rm -f "$OUT"
(
  cd "$PARENT"
  zip -r -q "$OUT" "$NAME" \
    -x "$NAME/.git/*" \
    -x "$NAME/.git/**/*" \
    -x "$NAME/.venv/*" \
    -x "$NAME/.venv/**/*" \
    -x "$NAME/venv/*" \
    -x "$NAME/venv/**/*" \
    -x "$NAME/web/node_modules/*" \
    -x "$NAME/web/node_modules/**/*" \
    -x "$NAME/ui-tui/node_modules/*" \
    -x "$NAME/ui-tui/node_modules/**/*" \
    -x "$NAME/**/__pycache__/*" \
    -x "$NAME/.cursor/*" \
    -x "$NAME/.cursor/**/*" \
    -x "$NAME/.github/*" \
    -x "$NAME/.github/**/*" \
    -x "$NAME/**/*.pyc" \
    -x "$NAME/**/.DS_Store" \
    -x "$NAME/**/node_modules/.cache/*"
)

BYTES="$(wc -c < "$OUT" | tr -d ' ')"
MB=$(( (BYTES + 524288) / 1048576 ))
echo "==> Done: $OUT (${MB} MB, version $VERSION)"
echo "$MB"
