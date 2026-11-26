import http.server
import ssl

HTML = b"""<!doctype html>
<html>
<head><meta charset="utf-8"><title>ChatGPT Test Fixture</title></head>
<body>
<main data-mobile-shell="desktop">
  <h1>ChatGPT Test Fixture</h1>
  <div id="prompt-textarea" contenteditable="true" role="textbox"
       style="border:1px solid #888;min-height:120px;padding:8px"></div>
  <textarea data-mobile-composer-prompt style="width:100%;height:80px"></textarea>
  <div data-message-role="assistant">Test reply with [PERSON_1].</div>
</main>
<script>
window.__pgPasteEvents = 0;
window.__pgPastePrevented = null;
window.addEventListener('paste', (event) => {
  window.__pgPasteEvents += 1;
  window.__pgPastePrevented = event.defaultPrevented;
}, true);
</script>
</body>
</html>
"""


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(HTML)))
        self.end_headers()
        self.wfile.write(HTML)

    def log_message(self, *args):
        pass


server = http.server.HTTPServer(('0.0.0.0', 443), Handler)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain('/certs/cert.pem', '/certs/key.pem')
server.socket = context.wrap_socket(server.socket, server_side=True)
server.serve_forever()
