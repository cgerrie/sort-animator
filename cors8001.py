#!/usr/bin/env python3
# encoding: utf-8
"""CORS static file server with /proxy?url= endpoint for cross-origin resources (e.g. GitHub)."""

from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from urllib.request import urlopen, Request


class CORSRequestHandler(SimpleHTTPRequestHandler):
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
            req = Request(url, headers={'User-Agent': 'SortAnimator/1.0'})
            with urlopen(req) as resp:
                data = resp.read()
                content_type = resp.headers.get('Content-Type', 'application/octet-stream')
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(data)))
            self._cors_headers()
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_error(502, f"Proxy error: {e}")

    def _cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With')

    def end_headers(self):
        self._cors_headers()
        self.send_header('Cache-Control', 'no-cache')
        return super().end_headers()


httpd = HTTPServer(('0.0.0.0', 8001), CORSRequestHandler)
print("Serving on http://localhost:8001  (proxy: /proxy?url=...)")
httpd.serve_forever()
