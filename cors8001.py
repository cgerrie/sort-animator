#!/usr/bin/env python3
# encoding: utf-8
"""CORS static file server with /proxy?url= endpoint for cross-origin resources (e.g. GitHub)."""

from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from urllib.request import urlopen, Request
import sys


class CORSRequestHandler(SimpleHTTPRequestHandler):
    # Flag to skip the automatic CORS injection during proxy handling
    _skip_auto_cors = False

    def do_OPTIONS(self):
        self.send_response(200, "ok")
        self._cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == '/proxy':
            self._handle_proxy(parsed)
        else:
            super().do_GET()

    def _handle_proxy(self, parsed):
        qs = parse_qs(parsed.query)
        url = qs.get('url', [None])[0]
        if not url:
            self.send_error(400, "Missing ?url= parameter")
            return
        try:
            print(f"[proxy] Fetching: {url}", file=sys.stderr)
            req = Request(url, headers={'User-Agent': 'SortAnimator/1.0'})
            with urlopen(req, timeout=30) as resp:
                data = resp.read()
                content_type = resp.headers.get('Content-Type', 'application/octet-stream')
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(data)))
            self._cors_headers()
            self.send_header('Cache-Control', 'no-cache')
            self._skip_auto_cors = True
            self.end_headers()
            self._skip_auto_cors = False
            self.wfile.write(data)
            print(f"[proxy] OK {len(data)} bytes ({content_type})", file=sys.stderr)
        except Exception as e:
            print(f"[proxy] Error: {e}", file=sys.stderr)
            self._skip_auto_cors = True
            self.send_response(502)
            self._cors_headers()
            self.send_header('Content-Type', 'text/plain')
            self.end_headers()
            self._skip_auto_cors = False
            self.wfile.write(f"Proxy error: {e}".encode())

    def _cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With')

    def end_headers(self):
        if not self._skip_auto_cors:
            self._cors_headers()
            self.send_header('Cache-Control', 'no-cache')
        return super().end_headers()


httpd = HTTPServer(('0.0.0.0', 8001), CORSRequestHandler)
print("Serving on http://localhost:8001  (proxy: /proxy?url=...)")
httpd.serve_forever()
