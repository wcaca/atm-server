#!/usr/bin/env python3
"""
atm.noteverse.space 跳转器 + API 反代
- 静态服务 /var/www/atm/
- /api/figure-suggestion 等 → 反代到 localhost:7781
- SPA 路由支持
"""
import os
import sys
import json
import urllib.request
import urllib.error
import http.server
import socketserver

PORT = 7780
ROOT = "/var/www/atm"
API_UPSTREAM = "http://127.0.0.1:7781"

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, format, *args):
        # 简洁日志
        print(f"[atm] {self.address_string()} - {format % args}")

    def end_headers(self):
        # CORS 头
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        # latest.json 不缓存
        if self.path.startswith("/latest.json"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def proxy_to_api(self, method):
        """代理 /api/* 到 Node 7781"""
        url = API_UPSTREAM + self.path
        # 读 body
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length) if content_length else None
        try:
            req = urllib.request.Request(
                url, data=body, method=method,
                headers={"Content-Type": self.headers.get("Content-Type", "application/json")}
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                data = resp.read()
                self.send_response(resp.status)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/json"))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": False, "error": str(e)}).encode())

    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.proxy_to_api("GET")
        # SPA 路由
        path = self.translate_path(self.path)
        if not os.path.isfile(path) and not self.path.startswith("/latest.json"):
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self.proxy_to_api("POST")
        self.send_response(405)
        self.end_headers()

if __name__ == "__main__":
    os.chdir(ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print(f"[atm] serving {ROOT} on 127.0.0.1:{PORT}")
        print(f"[atm] proxying /api/* → {API_UPSTREAM}")
        httpd.serve_forever()
