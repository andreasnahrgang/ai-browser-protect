#!/bin/sh
set -e
mkdir -p /etc/chromium/policies/managed
cp /tmp/policy.json /etc/chromium/policies/managed/pg.json
python3 /server.py &
sleep 1
chromium \
  --no-sandbox \
  --headless=new \
  --disable-gpu \
  --user-data-dir=/tmp/profile \
  --load-extension=/ext/dist \
  --disable-extensions-except=/ext/dist \
  --remote-debugging-port=9222 \
  --ignore-certificate-errors \
  --no-first-run \
  --no-default-browser-check \
  --host-resolver-rules="MAP chatgpt.com 127.0.0.1" \
  https://chatgpt.com/ &
socat TCP-LISTEN:9223,fork TCP:127.0.0.1:9222 &
wait
