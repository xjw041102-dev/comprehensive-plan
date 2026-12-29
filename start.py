"""Local-only launcher and rotating, browser-independent plan backups."""
import argparse
import base64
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
INFERENCE = threading.Lock()
ID = 'comprehensive-plan-local-v3'
PATTERN = re.compile(r'^plan-\d{8}-\d{12}-[0-9a-f]{16}\.json$')


def valid(backup):
    if not isinstance(backup, dict) or backup.get('format') != 'comprehensive-plan-public' or backup.get('version') != 1:
        return False
    data = backup.get('data')
    return (isinstance(data, dict) and all(isinstance(data.get(k), dict) for k in
            ('daily_records', 'weekly_plans', 'monthly_plans', 'special_records', 'config'))
            and all(isinstance(data.get(k), list) for k in ('annual_goals', 'reward_log')))


def binary(value, size=None):
    if not isinstance(value, str):
        return False
    data = base64.b64decode(value, validate=True)
    return (len(data) == size if size else len(data) >= 16) and base64.b64encode(data).decode() == value


def packet(obj, size=None):
    return (isinstance(obj, dict) and set(obj) == {'iv', 'body'} and
            binary(obj['iv'], 12) and binary(obj['body'], size))


def valid_header(h):
    return (isinstance(h, dict) and set(h) == {'format','version','rounds','salt','check'} and
            h['format'] == 'comprehensive-plan-encrypted' and h['version'] == 1 and
            h['rounds'] == 600000 and binary(h['salt'], 16) and packet(h['check'], 18))


def current(folder):
    vault = folder / 'encrypted'
    if not vault.exists() and not vault.is_symlink():
        return None
    if vault.is_symlink():
        raise ValueError('Bad backup location')
    h = json.loads((vault / 'header').read_bytes())
    if not valid_header(h):
        raise ValueError('Invalid backup configuration')
    return h


def write_new(path, raw):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as file:
        file.write(raw)
        file.flush()
        os.fsync(file.fileno())


def store(folder, raw):
    obj = json.loads(raw)
    h = obj.get('header') if isinstance(obj, dict) else None
    if h is None:
        if len(raw) > 8*1024*1024 or not valid(obj):
            raise ValueError()
    elif set(obj) != {'header','payload'} or not valid_header(h) or not packet(obj['payload']):
        raise ValueError()
    digest = hashlib.sha256(raw).hexdigest()[:16]
    with LOCK:
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        saved = current(folder)
        if saved and saved != h:
            raise PermissionError('Encryption required')
        if h:
            folder = folder / 'encrypted'
            if not saved:
                import tempfile
                with tempfile.TemporaryDirectory(dir=folder.parent) as td:
                    temp = Path(td) / 'encrypted'
                    temp.mkdir(mode=0o700)
                    write_new(temp / 'header', json.dumps(h).encode())
                    write_new(temp / ('plan-' + datetime.now().strftime('%Y%m%d-%H%M%S%f-') + digest + '.json'), raw)
                    temp.rename(folder)
                return
        snapshots = sorted(x for x in folder.iterdir() if PATTERN.match(x.name) and x.is_file() and not x.is_symlink())
        if snapshots and snapshots[-1].name.endswith(digest + '.json') and snapshots[-1].read_bytes() == raw:
            return
        name = datetime.now().strftime('plan-%Y%m%d-%H%M%S%f-') + digest
        temp = folder / (name + '.tmp')
        write_new(temp, raw)
        temp.replace(folder / (name + '.json'))
        for old in snapshots[:-29]:
            old.unlink()


class LocalHandler(SimpleHTTPRequestHandler):
    timeout = 15

    def end_headers(self):
        path = getattr(self, 'path', '').partition('?')[0]
        if path == '/service-worker.js':
            self.send_header('Cache-Control', 'no-store')
        elif not path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-cache')
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://*.workers.dev")
        super().end_headers()

    def parse_request(self):
        if not super().parse_request():
            return False
        if self.headers.get_all('Host') != ['127.0.0.1:%d' % self.server.server_port]:
            self.send_error(403)
            return False
        return True

    def list_directory(self, path):
        self.send_error(404)

    def send_head(self):
        path = Path(self.translate_path(self.path))
        try:
            if path.is_dir():
                path = path / 'index.html'
            path.resolve().relative_to(SITE)
        except (OSError, ValueError, RuntimeError):
            self.send_error(404)
            return None
        return super().send_head()


class Handler(LocalHandler):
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
        try:
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # The tab closed during the reply. Do not retry it as a backup failure.
            self.close_connection = True

    def do_GET(self):
        if self.headers.get('Host') != self.server.host:
            return self.reply(403)
        path = urlsplit(self.path).path
        if path == '/api/desktop':
            try:
                with LOCK:
                    header = current(self.server.folder)
                return self.reply(200, app=ID, vault=header, supportsEncryption=True,
                                  localModel=getattr(self.server, 'local_model', None))
            except (OSError, ValueError):
                return self.reply(503, error='请检查电脑加密备份目录')
        if path.startswith('/api/'):
            return self.reply(404, error='此启动方式使用电脑备份，请在顶部配置云同步。')
        return super().do_GET()

    def suggest(self):
        model = getattr(self.server, 'local_model', None)
        if not model:
            return self.reply(404, error='本次启动未开启本机 AI。')
        import history_ai
        if not INFERENCE.acquire(blocking=False):
            return self.reply(429, error='上一条建议还在生成，请稍后再试。')
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 16384:
                return self.reply(413, error='请选择最多 5 条来源。')
            raw = self.rfile.read(size)
            if len(raw) != size:
                return self.reply(400)
            result = history_ai.generate(model, json.loads(raw))
            return self.reply(200, **result)
        except (ValueError, RecursionError):
            return self.reply(400, error='请重新搜索并选择来源。')
        except history_ai.Unavailable:
            return self.reply(503, error='本机模型不可用。请检查 Ollama 和已下载的模型，或复制给助手。')
        except history_ai.Ungrounded:
            return self.reply(422, error='模型回复未通过原文引用校验，请调整所选记录后再试。')
        finally:
            INFERENCE.release()

    def do_POST(self):
        if (self.path not in ('/api/desktop', '/api/history/suggest') or self.headers.get('Host') != self.server.host
                or self.headers.get('Origin') != 'http://' + self.server.host
                or self.headers.get('X-Plan-Desktop') != ID or self.headers.get_content_type() != 'application/json'):
            return self.reply(403)
        if self.path == '/api/history/suggest':
            return self.suggest()
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 12 * 1024 * 1024:
                return self.reply(413)
            raw = self.rfile.read(size)
            if len(raw) != size:
                return self.reply(400)
            store(self.server.folder, raw)
            return self.reply(200, saved=True)
        except PermissionError:
            return self.reply(409)
        except (ValueError, RecursionError):
            return self.reply(400)
        except OSError:
            return self.reply(500)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=18437)
    parser.add_argument('--no-open', action='store_true')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--local-ai', metavar='MODEL:TAG', help='仅在点生成时调用本机 Ollama，例如 qwen3.5:4b')
    args = parser.parse_args()
    if args.local_ai is not None:
        import history_ai
        try:
            history_ai.local_model(args.local_ai)
        except ValueError as exc:
            parser.error(str(exc))
    if not 1024 <= args.port <= 65535:
        parser.error('端口范围 1024–65535')
    host = '127.0.0.1:%d' % args.port
    # Keep the same browser storage while requesting this release's entry page.
    url = 'http://' + host + '/?v=0.4.2'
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
            if json.loads(conn.getresponse().read(2048)).get('app') == ID:
                print('已有综合计划在运行，请确认版本。', url)
                if not args.no_open:
                    webbrowser.open(url)
                return
        except Exception:
            pass
        parser.error('该端口不可用。请核对原服务或用 --port 指定固定新端口，不同地址的数据分开保存。')
    server.host = host
    server.folder = folder
    server.local_model = args.local_ai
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
