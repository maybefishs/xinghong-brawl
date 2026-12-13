"""Run from a team checkout. No production targets, credentials, or remote bindings."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
import io, os, re, shutil, socket, subprocess, sys, time, urllib.request
from layout import ROOT, current, lab, ports

seat = current()
front, back, inspector = ports(seat)
origin = f'http://localhost:{front}'
base = f'http://127.0.0.1:{back}'
data = lab(seat)
data.mkdir(parents=True, exist_ok=True)

class Web(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',f"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' {base} ws://127.0.0.1:{back} data: blob:")
        super().end_headers()

    def send_head(self):
        name = unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
        path = (ROOT/name).resolve()
        allowed = {'index.html','app.webmanifest','style.css','robots.txt'}
        if (self.headers.get('Host') not in (f'localhost:{front}',f'127.0.0.1:{front}')
            or not path.is_relative_to(ROOT) or not path.is_file()
            or '..' in name or '\\' in name or ':' in name
            or (name not in allowed and name.split('/')[0] not in
                {'js','css','art','assets','vendor','maps','bgm','cine'})
            or any(part.startswith('.') for part in name.split('/'))):
            self.send_error(404)
            return None
        if name in ('index.html','js/data.js'):
            body = path.read_text(encoding='utf-8')
            if name == 'js/data.js':
                body,n = re.subn(r"Q\.NET = \{ relay: .*? \};",
                    "Q.NET = { relay: 'ws://127.0.0.1:%d' };" % back,body,flags=re.S)
                if n != 1 or 'workers.dev' in body:
                    self.send_error(503,'Unknown relay config')
                    return None
            else:
                body = re.sub(r'<base href="[^"]+">','<base href="/">',body)
            raw = body.encode()
            self.send_response(200)
            self.send_header('Content-Type',self.guess_type(name)+'; charset=utf-8')
            self.send_header('Content-Length',str(len(raw)))
            self.end_headers()
            return io.BytesIO(raw)
        self.send_response(200)
        self.send_header('Content-Type',self.guess_type(name))
        self.send_header('Content-Length',str(path.stat().st_size))
        self.end_headers()
        return path.open('rb')

class Local(ThreadingHTTPServer):
    # 兩個視窗同時預載圖檔時，Windows 預設只排 5 個連線，會拒絕其餘請求。
    request_queue_size = 128
    allow_reuse_address = False

def serve():
    for port in (back, inspector):
        with socket.socket() as check:
            check.bind(('127.0.0.1',port))
    os.chdir(ROOT)
    with Local(('127.0.0.1',front),Web) as server:
        server.timeout = 0.4
        cmd = [shutil.which('npx.cmd') or 'npx','--offline','--yes','wrangler@4','dev',
               '../dev/team/local.mjs','--config','wrangler.toml','--local','--ip','127.0.0.1','--port',str(back),
               '--inspector-port',str(inspector),'--persist-to',str(data/'state'),
               '--var','LAB_ORIGIN:'+origin]
        env = dict(os.environ, WRANGLER_SEND_METRICS='false',WRANGLER_HIDE_BANNER='true',
                   WRANGLER_LOAD_DEV_VARS_FROM_DOT_ENV='false')
        win = os.name=='nt'
        worker = subprocess.Popen(cmd,cwd=ROOT/'relay-worker',env=env,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if win else 0)
        try:
            for _ in range(120):
                if worker.poll() is not None: raise SystemExit('Worker stopped')
                try:
                    with urllib.request.urlopen(urllib.request.Request(base+'/api/config',
                        headers={'Origin':origin}),timeout=1) as r:
                        if r.headers.get('Access-Control-Allow-Origin') == origin: break
                except OSError: pass
                time.sleep(.5)
            else: raise SystemExit('Local Worker did not become ready')
            print('READY',seat,origin+'/?relay=local',base,data,flush=True)
            while worker.poll() is None: server.handle_request()
            raise SystemExit('Worker stopped')
        except KeyboardInterrupt: pass
        finally:
            if worker.poll() is None:
                if win:
                    subprocess.run(['taskkill','/PID',str(worker.pid),'/T','/F'],capture_output=True)
                else: worker.terminate()
                worker.wait(timeout=12)

if __name__=='__main__':
    mode = sys.argv[1] if len(sys.argv)>1 else 'serve'
    if mode == 'serve': serve()
    elif mode in ('town','api'):
        raise SystemExit(subprocess.call(['node','relay-worker/test-'+mode+'.mjs'],cwd=ROOT,
            env=dict(os.environ,BASE=base)))
    elif mode == 'info': print(seat,origin+'/?relay=local',base,inspector,data)
    else: raise SystemExit('serve | info | town | api')
