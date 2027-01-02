# Снимает портреты для кнопок и складывает их в src/thumbs.ts. Нужны playwright и Pillow, сайт должен быть запущен: npm run dev -- --port 5199
import io, base64, json, sys
from playwright.sync_api import sync_playwright
from PIL import Image
OUT = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]); g = b.new_page(viewport={'width': 300, 'height': 300}); g.set_default_timeout(180000)
    g.goto('http://localhost:5199/'); g.wait_for_function('window.lab && document.querySelector(".wait").hidden'); g.add_style_tag(content='#app>*:not(canvas){display:none!important}')
    def hero(r, t, js=''): g.evaluate("async ([r,t,js])=>{const d=lab.makeHero(r,t,lab.tall);new Function('d',js)(d);d.look.sparks=0;lab.view.posing=true;await lab.finish(d);lab.view.offset(0,0)}", [r, t, js])
    def snap(key, off, pos, size=(132, 132), vp=None):
        g.evaluate("([o,p])=>{const v=lab.view,R=v.rs.find(r=>r.tag=='head'),k=R.len/.21*R.k;v.fly=null;const t=[R.a[0],R.a[1]+o[1]*k,R.a[2]+o[2]*k];t[0]+=o[0]*k;v.ctl.target.set(...t);v.cam.position.set(t[0]+p[0]*k,t[1]+p[1]*k,t[2]+p[2]*k);v.ctl.maxDistance=99;v.ctl.update();v.wake(900,true)}", [off, pos]); g.wait_for_timeout(1300)
        im = Image.open(io.BytesIO(g.screenshot())).convert('RGB'); w, h = size; W, H = im.size; k = max(w / W, h / H); im = im.resize((round(W * k), round(H * k)), Image.LANCZOS); x, y = (im.width - w) // 2, (im.height - h) // 2; im = im.crop((x, y, x + w, y + h)); o = io.BytesIO(); im.save(o, 'WEBP', quality=74); OUT[key] = 'data:image/webp;base64,' + base64.b64encode(o.getvalue()).decode(); print(key, len(o.getvalue()), flush=True)
    def full(key): h = g.evaluate('lab.view.height()/(lab.view.rs.find(r=>r.tag=="head").len/.21*lab.view.rs.find(r=>r.tag=="head").k)'); a = g.evaluate('(R=>R.a[1]/(R.len/.21*R.k))(lab.view.rs.find(r=>r.tag=="head"))'); snap(key, [0, h * .52 - a, 0], [.35, .05, h * 2.1], (132, 176))
    only = sys.argv[1].split(',') if len(sys.argv) > 1 else None
    want = lambda k: not only or k in only
    if only:
        try: OUT.update(json.loads(open('src/thumbs.ts').read().split('= ', 1)[1].rstrip().rstrip(';')))
        except Exception: pass
    H = ([0, .105, .01], [.24, .02, .74])
    if want('race'):
        for i, t in enumerate([0, 3, 4, 7, 5, 5, 1, 3, 4]): hero(i, t); snap(f'race{i}', [0, .12 if i in (3,) else .095, 0], [.26, .02, .92])
    if want('face'):
        for s, t in (('m', 1), ('f', 7)):
            hero(1, t, "d.hero.hair=4;d.colors.hair='#2a1a14'")
            for i in range(8): g.evaluate("async i=>{const d=lab.store.doc;for(const k in d.face)if(!['fem','point','on'].includes(k))d.face[k]=.5;Object.assign(d.face,lab.FACES[i]);lab.rebuild()}", i); snap(f'face{s}{i}', [0, .1, .02], [.17, .01, .5])
    if want('hair'):
        hero(1, 0, "d.colors.hair='#8a4522';d.colors.brow='#5c2f18'")
        for i in range(19): g.evaluate("async i=>{const d=lab.store.doc;d.hero.hair=i;await lab.hairNow()}", i); snap(f'hair{i}', [0, .085, -.02], [.42, .03, .93])
    if want('beard'):
        hero(1, 3, "d.colors.hair='#4a2d1b';d.hero.hair=1")
        for i in range(7): g.evaluate("async i=>{const d=lab.store.doc;d.hero.beard=i;await lab.hairNow()}", i); snap(f'beard{i}', [0, .055, .02], [.24, .0, .56])
    if want('tat') or want('scar'):
        hero(1, 1, "d.hero.hair=1;d.colors.skin='#cf9570'")
        for k, n in (('tat', 10), ('scar', 6)):
            for i in range(n): g.evaluate("([k,i])=>{const d=lab.store.doc;d.marks.tat=0;d.marks.scar=0;d.marks[k]=i;lab.view.style(d)}", [k, i]); snap(f'{k}{i}', [0, .1, .03], [.08, .01, .46], (110, 110))
    if want('horn'):
        hero(3, 1, "d.hero.hair=1")
        for i in range(9): g.evaluate("i=>{const d=lab.store.doc;d.hero.horns=i;lab.view.buildHorns(d)}", i); snap(f'horn{i}', [0, .19, -.02], [.42, .08, .95])
    if want('type'):
        g.set_viewport_size({'width': 300, 'height': 400}); g.wait_for_timeout(300)
        for i in range(12): hero(1, i, "d.hero.hair=%d;d.hero.wear=0;d.hero.pose=1;d.cloth.leg=.95;d.cloth.sleeve=.5" % [13, 2, 14, 4, 10, 1, 4, 16, 5, 11, 7, 15][i]); full(f'type{i}')
    if want('wear'):
        g.set_viewport_size({'width': 300, 'height': 400}); g.wait_for_timeout(300)
        for i in range(6): hero(1, 3, "d.hero.hair=13;d.hero.pose=2;d.hero.wear=%d" % i); full(f'wear{i}')
    b.close()
open('src/thumbs.ts', 'w').write('// Портреты для кнопок. Собраны скриптом tools/thumbs.py\nexport const THUMBS: Record<string, string> = ' + json.dumps(OUT, separators=(',', ':')) + ';\n')
