FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium python3 openssl ca-certificates socat \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /certs \
 && openssl req -x509 -newkey rsa:2048 -nodes \
      -keyout /certs/key.pem -out /certs/cert.pem -days 2 \
      -subj "/CN=chatgpt.com" \
      -addext "subjectAltName=DNS:chatgpt.com"
COPY server.py /server.py
COPY policy/pg.json /tmp/policy.json
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
# nosemgrep: dockerfile.security.missing-user-entrypoint.missing-user-entrypoint -- test fixture; root is required to bind 443 and run Chromium with --no-sandbox, not a production image.
ENTRYPOINT ["/entrypoint.sh"]
