"""Check one personal deployment. Optionally start a single Codex CLI session."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def check(origin, key):
    opener = urllib.request.build_opener(NoRedirect)

    def call(tool, args):
        doc = json.dumps({'tool': tool, 'arguments': args}).encode('utf-8')
        req = urllib.request.Request(origin + '/api/assistant', data=doc, headers={
            'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key})
        with opener.open(req, timeout=20) as response:
            return json.load(response)

    status = call('plan_status', {})
    day = status['planDay']
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
        raise ValueError()
    result = call('plan_read', {'date': day})
    if result['revision'] != status['revision']:
        sys.exit('核对期间记录发生变化，请重新检查。')
    print('权限', {'read': '只读', 'draft': '可提交草案'}[status['scope']],
          '· 计划日', day, '· 版本', int(result['revision']),
          '· 任务数', int(result['days'][day]['total']))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--codex', action='store_true', help='核对后启动一次 Codex CLI 会话')
    args = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        sys.exit('请本人打开终端运行，不要把助手码发进聊天。')
    origin = input('个人 Cloudflare 网址（不含 /mcp）：').strip().rstrip('/')
    if not re.fullmatch(r'https://[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev', origin):
        sys.exit('请填自己的 https://项目名.子域名.workers.dev 根地址。')
    if input('核实由本人控制的地址 ' + origin + '，同意读取今日计划请输 YES：') != 'YES':
        return
    key = getpass.getpass('助手码（输入不显示）：').strip()
    if not re.fullmatch(r'cpa_[0-9a-f]{64}', key):
        sys.exit('请使用软件中生成的助手码，勿用同步访问码。')
    try:
        check(origin, key)
    except (OSError, ValueError, TypeError, KeyError):
        sys.exit('读取未核实。请检查网址、云端版本、网络与助手码。')
    if not args.codex:
        return
    exe = shutil.which('codex')
    if not exe:
        sys.exit('请按官方文档安装 Codex CLI 后重试。')
    print('将为本次 Codex 会话连接 comprehensive_plan，并提供计划助手提示词。')
    print('此终端会将助手码提供给客户端进程。请仅在受信任电脑上操作，核对账号与用量。')
    if input('确认启动 ' + exe + ' ？输入 YES：') != 'YES':
        return
    prompt = (Path(__file__).resolve().parents[1] / 'site' / 'assistant-prompt.txt').read_text('utf-8')
    prompt += '\n本次已安装并已选择连接。现在只调用 plan_status 和 plan_read，核对计划日、权限、云端版本和任务数。不要提交草案。'
    cmd = [exe, '-c', 'mcp_servers.comprehensive_plan.url=' + json.dumps(origin + '/mcp'),
           '-c', 'mcp_servers.comprehensive_plan.bearer_token_env_var="PLAN_ASSISTANT_KEY"',
           '-c', 'shell_environment_policy.exclude=["PLAN_ASSISTANT_KEY"]', prompt]
    sys.exit(subprocess.call(cmd, env=dict(os.environ, PLAN_ASSISTANT_KEY=key)))


if __name__ == '__main__':
    main()
