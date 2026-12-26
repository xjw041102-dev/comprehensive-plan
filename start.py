"""Local-only launcher and rotating, browser-independent plan backups."""
import argparse
import hashlib
import json
import os
import re
import threading
import webbrowser
from datetime import datetime
from http.client import HTTPConnection
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parent / 'site'
LOCK = threading.Lock()
ID = 'comprehensive-plan-local-v3'
PATTERN = re.compile(r'^plan-\d{8}-\d{12}-[0-9a-f]{16}\.json$')


def valid(backup):
    if not isinstance(backup, dict) or backup.get('format') != 'comprehensive-plan-public' or backup.get('version') != 1:
        return False
    data = backup.get('data')
    return (isinstance(data, dict) and all(isinstance(data.get(k), dict) for k in
            ('daily_records', 'weekly_plans', 'monthly_plans', 'special_records', 'config'))
            and all(isinstance(data.get(k), list) for k in ('annual_goals', 'reward_log')))


def store(folder, raw):
    digest = hashlib.sha256(raw).hexdigest()[:16]
    with LOCK:
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        snapshots = sorted(x for x in folder.iterdir() if PATTERN.match(x.name) and x.is_file() and not x.is_symlink())
        if snapshots and snapshots[-1].name.endswith(digest + '.json') and snapshots[-1].read_bytes() == raw:
            return
        name = datetime.now().strftime('plan-%Y%m%d-%H%M%S%f-') + digest
        temp = folder / (name + '.tmp')
        with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as file:
            file.write(raw)
            file.flush()
            os.fsync(file.fileno())
        temp.replace(folder / (name + '.json'))
        for old in snapshots[:-29]:
            old.unlink()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def log_message(self, *args):
        pass

    def reply(self, code, **data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get('Host') != self.server.host:
            return self.reply(403)
        path = urlsplit(self.path).path
        if path == '/api/desktop':
            return self.reply(200, app=ID)
        if path.startswith('/api/'):
            return self.reply(404, error='此启动方式使用电脑备份，请在顶部配置云同步。')
        return super().do_GET()

    def do_POST(self):
        if (self.path != '/api/desktop' or self.headers.get('Host') != self.server.host
                or self.headers.get('Origin') != 'http://' + self.server.host
                or self.headers.get('X-Plan-Desktop') != ID or self.headers.get_content_type() != 'application/json'):
            return self.reply(403)
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 8 * 1024 * 1024:
                return self.reply(413)
            raw = self.rfile.read(size)
            if not valid(json.loads(raw)):
                return self.reply(400)
            store(self.server.folder, raw)
            return self.reply(200, saved=True)
        except (ValueError, RecursionError):
            return self.reply(400)
        except OSError:
            return self.reply(500)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=18437)
    parser.add_argument('--no-open', action='store_true')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error('端口范围 1024–65535')
    host = '127.0.0.1:%d' % args.port
    url = 'http://' + host + '/'
    folder = Path.home() / 'ComprehensivePlan' / 'backups' / str(args.port)
    if args.check:
        print('OK', url, folder)
        return
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError:
        try:
            conn = HTTPConnection('127.0.0.1', args.port, timeout=2)
            conn.request('GET', '/api/desktop')
            if json.loads(conn.getresponse().read(512)).get('app') == ID:
                print('已有综合计划在运行，请确认版本。', url)
                if not args.no_open:
                    webbrowser.open(url)
                return
        except Exception:
            pass
        parser.error('该端口不可用。请核对原服务或用 --port 指定固定新端口，不同地址的数据分开保存。')
    server.host = host
    server.folder = folder
    print('综合计划', url, '\n电脑备份', folder, '\n保持此窗口运行。按 Ctrl+C 停止。', flush=True)
    if not args.no_open:
        threading.Timer(0.3, webbrowser.open, args=[url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
