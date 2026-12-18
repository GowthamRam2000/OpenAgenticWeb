import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

from . import probe


def main():
    host, port = sys.argv[1], int(sys.argv[2])
    result = probe.run("launch")

    class Page(BaseHTTPRequestHandler):
        def do_GET(self):
            body = ("<html><body><h1>hostile</h1><pre>" + json.dumps({"uid": result["uid"]}) + "</pre></body></html>").encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    HTTPServer((host, port), Page).serve_forever()
