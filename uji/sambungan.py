# Tes link undangan dan putus sambung di tengah laga, memakai server sungguhan.
# Jalankan `npm run dev` dulu, lalu: python3 uji/sambungan.py [alamat]
import pathlib,sys,threading
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ALAMAT=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8787').rstrip('/')+'/'
HASIL=pathlib.Path(__file__).resolve().parent/'hasil'; HASIL.mkdir(exist_ok=True); gagal=0
def cek(nama,ok,info=''):
    global gagal; print(('lolos  ' if ok else 'GAGAL  ')+nama+('' if ok else f'  {info}')); gagal+=not ok
BOT='''()=>{const m={},{G,Ctl,Net}=__ad;window.__kirim=0;setInterval(()=>{if(!G.S||G.layar!=='laga'||Net.role<0)return;m.inp=Ctl[0].inp;Sim.ai(G.S,Net.role,1,m)},16)}'''
HITUNG='''(()=>{const k=WebSocket.prototype.send;window.__kirim=0;WebSocket.prototype.send=function(d){if(d!=='ping')window.__kirim++;return k.call(this,d)}})()'''
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':720}); c.grant_permissions(['clipboard-read','clipboard-write']); c.add_init_script(HITUNG)
    def hp(url):
        q=c.new_page(); q.on('pageerror',lambda e:(cek('tanpa galat',False,str(e)))); q.goto(url); q.wait_for_timeout(700); return q
    A=hp(ALAMAT); A.click('#bOnline'); A.fill('#nama','Asep'); A.click('#bLanjut'); A.click('#bBuat'); A.wait_for_timeout(500)
    A.click('#bUndang'); A.wait_for_timeout(200); link=A.evaluate('navigator.clipboard.readText()'); A.screenshot(path=str(HASIL/'u1.png'))
    rm=A.evaluate('__ad.Net.rm'); cek('tombol undang menyalin link kandang',link==ALAMAT+'#'+rm.lower().replace(' ','-'),link)
    B=hp(link); cek('link membuka layar pilih domba',B.evaluate('__ad.G.layar')=='pilih'); B.click('#rams [data-r="3"]'); B.fill('#nama','Neng'); B.click('#bLanjut'); B.wait_for_timeout(700)
    cek('langsung masuk kandang yang diundang',B.evaluate('[__ad.G.layar,__ad.Net.rm]')==['ruang',rm],B.evaluate('[__ad.G.layar,__ad.Net.rm]')); B.screenshot(path=str(HASIL/'u2.png'))
    B.click('#bSiap'); A.bring_to_front(); A.wait_for_timeout(300); A.click('#bSiap'); A.wait_for_timeout(2800)
    cek('laga mulai',[q.evaluate('__ad.G.layar') for q in (A,B)]==['laga','laga'])
    for q in (A,B): q.evaluate(BOT)
    A.wait_for_timeout(3000)
    for nama,q in (('tamu',B),('tuan rumah',A)):
        m=q.evaluate('__ad.Net.m'); q.evaluate('__ad.Net.room.putuskan()'); q.wait_for_timeout(100); mati=q.evaluate('__ad.Net.room.tersambung()'); q.wait_for_timeout(2500)
        S=[x.evaluate('(()=>{const S=__ad.G.S;return S&&[__ad.G.layar,__ad.Net.m,S.tk,S.rd]})()') for x in (A,B)]
        cek(f'{nama} putus sebentar: laga yang sama berlanjut',not mati and all(s and s[0]=='laga' and s[1]==m for s in S) and abs(S[0][2]-S[1][2])<60,[mati,S])
    A.evaluate('window.__t0=performance.now(),window.__kirim=0'); B.evaluate('window.__kirim=0'); A.wait_for_timeout(10000)
    print('pesan per detik: tuan rumah',A.evaluate('__kirim')/10,'tamu',B.evaluate('__kirim')/10)
    B.close(); A.wait_for_timeout(6500); cek('lawan pergi: kembali ke kandang',A.evaluate('__ad.G.layar')=='ruang',A.evaluate('__ad.G.layar'))
    # sesi yang sama dibuka di tab lain: tab lama berhenti dan memberi tahu
    E=hp(ALAMAT); E.click('#bOnline'); E.fill('#nama','E'); E.click('#bLanjut'); E.wait_for_timeout(400); k=E.evaluate("sessionStorage.getItem('db-kunci')")
    F=c.new_page(); F.add_init_script(f"sessionStorage.setItem('db-kunci','{k}')"); F.goto(ALAMAT); F.wait_for_timeout(1200); E.bring_to_front(); E.wait_for_timeout(500)
    cek('dibuka di tab lain: tab lama memberi tahu','tab lain' in E.inner_text('#netInfo'),E.inner_text('#netInfo'))
    # hosting statis tanpa server, misalnya GitHub Pages
    class Q(SimpleHTTPRequestHandler):
        def log_message(s,*a): pass
    srv=ThreadingHTTPServer(('127.0.0.1',8124),partial(Q,directory=str(HASIL.parent.parent))); threading.Thread(target=srv.serve_forever,daemon=True).start()
    D=c.new_page(); D.goto('http://127.0.0.1:8124/'); D.click('#bOnline'); D.fill('#nama','X'); D.click('#bLanjut'); D.wait_for_timeout(9000)
    cek('tanpa server: pesan jelas','tidak ditemukan' in D.inner_text('#netInfo'),D.inner_text('#netInfo'))
    b.close()
print(f'\n{gagal} tes gagal' if gagal else '\nSemua tes lolos'); sys.exit(bool(gagal))
