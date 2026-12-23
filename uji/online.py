# dua (atau tiga) "HP" dengan ruang tiruan; jeda jaringan disimulasikan
# Jalankan: python3 uji/online.py [jeda_ms]                      jaringan tiruan
#           python3 uji/online.py http://127.0.0.1:8787          server sungguhan (npm run dev)
# Gambar layar masuk ke uji/hasil/.
import pathlib,threading,time,sys
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from playwright.sync_api import sync_playwright
AKAR=pathlib.Path(__file__).resolve().parent.parent; HASIL=AKAR/'uji'/'hasil'; HASIL.mkdir(exist_ok=True)
ARG=sys.argv[1] if len(sys.argv)>1 else '90'; SERVER=ARG.rstrip('/') if ARG.startswith('http') else None; LAG=0 if SERVER else int(ARG)
ALAMAT=(SERVER or 'http://127.0.0.1:8123')+'/index.html'
class Q(SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',8123),partial(Q,directory=str(AKAR))); threading.Thread(target=srv.serve_forever,daemon=True).start()
MOCK='''(()=>{const LAG=%d,me=Math.random().toString(36).slice(2,12),bc=new BroadcastChannel('ad');let mine={},cbs=[],P=new Map(),dirty=false,snap=[];
const mk=(id,pr)=>Object.freeze({peer:id,by:null,isMe:id===me,sameTab:id===me,kind:'viewer',guest:false,presence:Object.freeze(pr),updatedAt:Date.now()});
P.set(me,mk(me,{}));const fire=()=>{snap=Object.freeze([...P.values()]);requestAnimationFrame(()=>cbs.forEach(f=>f({peers:snap,joined:[],left:[],updated:[]})))};
window.__pkt=0;window.__max=0;
setInterval(()=>{if(dirty){dirty=false;const s=JSON.stringify(mine);window.__pkt++;window.__max=Math.max(window.__max,s.length);const d=LAG*(.7+Math.random()*.6);setTimeout(()=>bc.postMessage({id:me,s,n:window.__pkt}),d)}},33);
setInterval(()=>dirty=true,1000);const last={};
bc.onmessage=e=>{const m=e.data;if(m.bye){P.delete(m.bye);return fire()}if(m.n<(last[m.id]||0))return;last[m.id]=m.n;P.set(m.id,mk(m.id,JSON.parse(m.s)));fire()};
addEventListener('pagehide',()=>bc.postMessage({bye:me}));
const room={presence(p){for(const k in p)p[k]===null?delete mine[k]:mine[k]=p[k];mine=JSON.parse(JSON.stringify(mine));P.set(me,mk(me,JSON.parse(JSON.stringify(mine))));dirty=true;fire();return Promise.resolve()},onPeers(f){cbs.push(f);fire();return()=>{}}};
window.claude={use:async n=>n==='room'?room:null}})()'''%LAG
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':720}); SERVER or c.add_init_script(MOCK)
    def hp(n,ram):
        q=c.new_page(); q.on('pageerror',lambda e:print('ERR',n,e.stack)); q.goto(ALAMAT); q.wait_for_timeout(600)
        q.click('#bOnline'); q.click(f'#rams [data-r="{ram}"]'); q.fill('#nama',n); q.wait_for_timeout(100); return q
    A=hp('Asep',0); A.click('#bLanjut'); A.wait_for_timeout(300); A.click('#bBuat'); A.wait_for_timeout(500); A.screenshot(path=str(HASIL/'n1.png'))
    B=hp('Neng',3); B.click('#bLanjut'); B.wait_for_timeout(700); B.screenshot(path=str(HASIL/'n2.png')); B.click('#kandang button'); B.wait_for_timeout(500)
    C=hp('Ujang',5); C.click('#bLanjut'); C.wait_for_timeout(500); C.click('#kandang button'); C.wait_for_timeout(600)
    B.click('#bSiap'); B.wait_for_timeout(500); B.screenshot(path=str(HASIL/'n3.png'))
    for q in (A,): q.bring_to_front(); q.click('#bSiap')
    A.wait_for_timeout(800)
    print('layar',[q.evaluate('__ad.G.layar') for q in (A,B,C)],'peran',[q.evaluate('__ad.Net.role') for q in (A,B,C)])
    BOT='''lv=>{const m={},{G,Ctl,Net}=__ad;window.__log=[];window.__bot=setInterval(()=>{if(!G.S||G.layar!=='laga')return;const i=Net.role;if(i<0)return;const q=Sim.ai(G.S,i,lv,m);const c=Ctl[0].inp;m.inp=c;},16)}'''
    A.evaluate(BOT,1); B.evaluate(BOT,1)
    t=time.time(); beda=[];shot=False
    while time.time()-t<240:
        A.wait_for_timeout(250)
        s=[q.evaluate('(()=>{const S=__ad.G.S;return S&&{ph:S.ph,tk:S.tk,hp:S.r.map(r=>Math.round(r.hp)),x:S.r.map(r=>+r.x.toFixed(2)),st:S.r.map(r=>r.st),w:S.w,rd:S.rd,ev:__ad.G.evAkhir}})()') for q in (A,B,C)]
        if s[0] and s[1] and s[0]['ph']=='fight': beda.append((abs(s[0]['hp'][0]-s[1]['hp'][0])+abs(s[0]['hp'][1]-s[1]['hp'][1]), s[1]['tk']-s[0]['tk']))
        if s[0] and s[0]['ph']=='fight' and not shot and s[0]['hp'][0]<80: shot=True; [q.screenshot(path=str(HASIL/f'n{4+i}.png')) for i,q in enumerate((A,B,C))]
        if A.evaluate('__ad.G.layar')=='ruang': break
    print('durasi',round(time.time()-t),'contoh beda hp',beda[:12],'rata tk',sum(x[1] for x in beda)/max(1,len(beda)),'beda hp rata',sum(x[0] for x in beda)/max(1,len(beda)))
    A.wait_for_timeout(700)
    print([q.evaluate('[__ad.G.layar,document.getElementById("ruangInfo").textContent,[...document.querySelectorAll("#antre .kartu")].map(e=>e.textContent)]') for q in (A,B,C)])
    print('paket terbesar',[q.evaluate('window.__max') for q in (A,B,C)],'offset',A.evaluate('__ad.Net.R&&__ad.Net.R.of'))
    A.screenshot(path=str(HASIL/'n7.png'))
    # tuan rumah pergi
    A.close(); B.bring_to_front(); B.wait_for_timeout(8500)
    print('setelah tuan pergi',[q.evaluate('[__ad.G.layar,__ad.Net.hs!=null,document.getElementById("ruangInfo").textContent]') for q in (B,C)])
    for q in (B,C):
        q.bring_to_front(); q.click('#bSiap'); q.wait_for_timeout(500)
    print('laga baru',[q.evaluate('[__ad.G.layar,__ad.Net.role]') for q in (B,C)])
    b.close()
