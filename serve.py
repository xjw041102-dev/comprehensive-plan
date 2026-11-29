"""Serve the static app and an optional, single-user, versioned backup over loopback."""
import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
import sqlite3
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parent / "site"
MAX_BYTES = 8 * 1024 * 1024


class PlanHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def reply(self, status, obj):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def authorized(self):
        raw = self.headers.get("Authorization", "").encode()
        if not hmac.compare_digest(hashlib.sha256(raw).digest(), self.server.token_hash):
            self.reply(HTTPStatus.UNAUTHORIZED, {"error": "访问码无效"})
            return False
        return True

    def do_GET(self):
        if urlsplit(self.path).path != "/api/public-backup":
            return super().do_GET()
        if self.authorized():
            with sqlite3.connect(self.server.database) as db:
                row = db.execute("SELECT revision, body FROM snapshot WHERE id=1").fetchone()
            self.reply(200, {"revision": row[0], "backup": json.loads(row[1])} if row else {"revision": 0, "backup": None})

    def do_POST(self):
        if self.path != "/api/public-backup":
            return self.reply(404, {})
        if not self.authorized():
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BYTES:
                return self.reply(413, {"error": "备份超过大小限制或为空"})
            packet = json.loads(self.rfile.read(size))
            expected, backup = packet["revision"], packet["backup"]
            if type(expected) is not int or expected < 0 or backup["format"] != "comprehensive-plan-public" or backup["version"] != 1:
                raise ValueError()
            tables = backup["data"]
            for key in ("daily_records", "weekly_plans", "monthly_plans", "special_records", "config"):
                if not isinstance(tables[key], dict):
                    raise ValueError()
            for key in ("annual_goals", "reward_log"):
                if not isinstance(tables[key], list):
                    raise ValueError()
        except (KeyError, TypeError, ValueError, RecursionError):
            return self.reply(400, {"error": "备份格式无效"})
        body = json.dumps(backup, ensure_ascii=False, separators=(",", ":"))
        with sqlite3.connect(self.server.database) as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT revision FROM snapshot WHERE id=1").fetchone()
            if expected != (current[0] if current else 0):
                return self.reply(409, {"error": "其他设备已有更新。请先下载本地 JSON，再读取服务端版本。"})
            revision = expected + 1
            db.execute("INSERT OR REPLACE INTO snapshot VALUES (1,?,?)", (revision, body))
        self.reply(200, {"revision": revision})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18437)
    parser.add_argument("--data-dir", type=Path, required=True)
    args = parser.parse_args()
    key = os.environ.get("PLAN_SYNC_KEY", "")
    if len(key) < 32:
        parser.error("请设置至少 32 个字符的 PLAN_SYNC_KEY")
    directory = args.data_dir.resolve()
    if directory == SITE or SITE in directory.parents:
        parser.error("数据目录须位于 site 之外")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    database = directory / "plan.sqlite3"
    with sqlite3.connect(database) as db:
        db.execute("CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL)")
    server = ThreadingHTTPServer(("127.0.0.1", args.port), PlanHandler)
    server.database = database
    server.token_hash = hashlib.sha256(("Bearer " + key).encode()).digest()
    server.serve_forever()


if __name__ == "__main__":
    main()
