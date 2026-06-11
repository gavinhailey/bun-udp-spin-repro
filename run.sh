#!/bin/sh
# Usage: ./run.sh <runtime>   e.g. ./run.sh bun  |  ./run.sh node
set -e
RUNTIME="${1:-bun}"

echo "=== runtime: $($RUNTIME --version 2>&1 | head -1) ==="

$RUNTIME server.mjs &
SERVER_PID=$!
sleep 1

$RUNTIME client.mjs &
CLIENT_PID=$!

echo "--- phase 1: healthy (5s) ---"
sleep 5

echo "--- killing server (pid $SERVER_PID); watch client cpu% ---"
kill "$SERVER_PID"

echo "--- phase 2: server dead (15s) ---"
sleep 15

echo "--- syscall profile of client for 5s (needs strace) ---"
if command -v strace >/dev/null 2>&1; then
  strace -c -f -p "$CLIENT_PID" 2>&1 &
  STRACE_PID=$!
  sleep 5
  kill -INT "$STRACE_PID" 2>/dev/null
  sleep 1
fi

kill "$CLIENT_PID" 2>/dev/null
wait 2>/dev/null || true
