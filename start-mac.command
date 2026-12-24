#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
if [ ! -d "dist" ]; then
  echo "בונה את הממשק בפעם הראשונה..."
  npm run build || exit 1
fi
echo "מפעיל את נטסטיק האב בכתובת http://127.0.0.1:4177 ..."
node server/index.js &
SERVER_PID=$!
sleep 1
open "http://127.0.0.1:4177"
wait $SERVER_PID
