#!/bin/bash
# LumaMap Studio — One-Click macOS Launcher
# Double-click this file in Finder (first time: right-click -> Open) to start
# LumaMap on http://localhost:8765 so Chrome enables GoPro webcam, Mic, and HDMI sync.

cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:${PORT}"

echo "=============================================="
echo "  LumaMap Studio — Auto-Projection Mapper"
echo "=============================================="
echo "Starting local server on ${URL} ..."
echo "Keep this window open while running your visuals."
echo "Press Ctrl+C to stop."
echo ""

# Open Chrome (preferred for WebRTC + BroadcastChannel) or default browser
(sleep 1 && (open -a "Google Chrome" "${URL}" 2>/dev/null || open "${URL}")) &

if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "${PORT}" --bind 127.0.0.1
elif command -v npx >/dev/null 2>&1; then
  npx -y serve -l "${PORT}" .
else
  echo "Error: Please install Python 3 or Node.js to run the local server."
  exit 1
fi
