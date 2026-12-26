"""Run in a user's own terminal. Do not capture credentials from browser profiles."""
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
CLI = ['node', 'node_modules/wrangler/bin/wrangler.js']
CONFIG = ROOT / 'local.json'


def run(*args, secret=None):
    subprocess.run(CLI + list(args), check=True, cwd=ROOT, text=True, input=secret)


def main():
    os.chdir(ROOT)
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        sys.exit('请在自己的交互式终端运行，访问码不要发到聊天里。')
    print('将用你的 Cloudflare 账号部署公开版网页和个人 D1 数据库。网页可公开访问，计划内容需访问码。')
    print('此步骤不会读取你的计划。之后在软件里连接才会传输。请先核对账户、用量与套餐。')
    if input('同意使用 Cloudflare 并继续？输入 YES 确认，其他键退出：').strip()!='YES':
        return
    run('whoami')
    if CONFIG.exists():
        config=json.loads(CONFIG.read_text('utf-8'))
    else:
        config=json.loads((ROOT/'wrangler.json').read_text('utf-8'))
        config['name']='my-plan-'+secrets.token_hex(6)
        config.pop('d1_databases')
    name=config['name']
    if not re.fullmatch('my-plan-[0-9a-f]{12}', name):
        sys.exit('请核对本机项目配置。')
    if input('确认使用以上本人账号和项目 '+name+'？输入项目名继续：').strip()!=name:
        return
    if not CONFIG.exists():
        CONFIG.write_text(json.dumps(config,indent=2),encoding='utf-8')
        run('d1','create',name,'--binding','DB','--update-config','-c',CONFIG.name)
    db=json.loads(CONFIG.read_text('utf-8')).get('d1_databases',[])
    if len(db)!=1 or db[0].get('binding')!='DB' or db[0].get('database_name')!=name or not db[0].get('database_id'):
        sys.exit('未找到匹配的 DB。请先核对 D1 创建结果与 cloud/local.json，勿创建第二个库。')
    print('请用密码管理器生成并保存 32–128 位随机字母数字访问码，可含 - 和 _。升级请输入原码。')
    key=getpass.getpass('粘贴访问码（不显示）：')
    if not re.fullmatch('[A-Za-z0-9_-]{32,128}',key) or key!=getpass.getpass('再次输入：'):
        sys.exit('格式错误或两次不同，未发布。请重新运行。')
    current=json.loads(CONFIG.read_text('utf-8'))
    limits=current.setdefault('ratelimits',[])
    if not any(x['name']=='LIMITER' for x in limits):
        limits.extend(json.loads((ROOT/'wrangler.json').read_text('utf-8'))['ratelimits'])
        CONFIG.write_text(json.dumps(current,indent=2),encoding='utf-8')
    run('d1','execute','DB','--remote','--file=schema.sql','--yes','-c',CONFIG.name)
    run('deploy','-c',CONFIG.name)
    result=subprocess.run(CLI+['secret','list','--format','json','-c',CONFIG.name],
                          check=True,capture_output=True,text=True,cwd=ROOT)
    names={item['name'] for item in json.loads(result.stdout)}
    if 'PLAN_STORAGE_KEY' not in names:
        folder=Path.home() / 'ComprehensivePlan' / 'keys'
        folder.mkdir(mode=0o700,exist_ok=True,parents=True)
        path=folder / (name+'.key')
        known=subprocess.run(CLI+['d1','execute','DB','--remote','--json','--command',
                'SELECT fingerprint FROM plan_vault WHERE id=1','-c',CONFIG.name],
                check=True,capture_output=True,text=True,cwd=ROOT)
        records=json.loads(known.stdout)[0]['results']
        if not path.exists():
            if records:
                sys.exit('云端已有加密数据，请先恢复原来的存储密钥。')
            with os.fdopen(os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'w') as out:
                out.write(secrets.token_hex(32))
        storage=path.read_text().strip()
        if not re.fullmatch('[0-9a-f]{64}',storage):
            sys.exit('请检查原存储密钥文件。')
        if records and records[0]['fingerprint']!=hashlib.sha256(bytes.fromhex(storage)).hexdigest():
            sys.exit('密钥文件与云端数据不匹配，未更改云端密钥。')
        run('secret','put','PLAN_STORAGE_KEY','-c',CONFIG.name,secret=storage+'\n')
        print('请把这个密钥文件另存到安全位置，勿分享：',path)
    run('secret','put','PLAN_SYNC_KEY','-c',CONFIG.name,secret=key+'\n')
    print('请使用部署结果中的 https://…workers.dev 网址。电脑继续使用本地启动器。')


if __name__=='__main__':
    main()
