#!/usr/bin/env bash
set -euo pipefail

# Install crisp-script-vo and hybrid-code-video skills into ~/.agents/skills or a custom target directory.
# Usage:
#   ./install.sh
#   ./install.sh /path/to/workspace/.agents/skills

TARGET="${1:-$HOME/.agents/skills}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILLS_SRC="$SCRIPT_DIR/skills"

mkdir -p "$TARGET"

for skill in crisp-script-vo hybrid-code-video; do
  rm -rf "$TARGET/$skill"
  cp -R "$SKILLS_SRC/$skill" "$TARGET/$skill"
  COUNT=$(find "$TARGET/$skill" -type f | wc -l | tr -d ' ')
  echo "[OK] Installed $skill -> $TARGET/$skill ($COUNT files)"
done

echo ""
echo "Done! Restart or refresh your Agent client to pick up crisp-script-vo & hybrid-code-video."
