# Imagem de destaque da Play Store (1024x500), montada a partir de uma captura do jogo.
import base64, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
b64 = lambda p: 'data:image/png;base64,' + base64.b64encode((ROOT/p).read_bytes()).decode()
HTML = f"""<style>*{{margin:0;padding:0;box-sizing:border-box;font-family:'Trebuchet MS',Verdana,DejaVu Sans,sans-serif}}
body{{width:1024px;height:500px;overflow:hidden;position:relative;background:#101418}}
.bg{{position:absolute;left:-120px;top:-190px;width:1600px}}
.veil{{position:absolute;inset:0;background:linear-gradient(90deg,#101418 0%,#101418 14%,#101418e8 36%,#10141400 66%)}}
.txt{{position:absolute;left:48px;top:96px;color:#fff}}
img.ico{{width:112px;height:112px;border-radius:24px;border:3px solid #0b0d0f;display:block;margin-bottom:22px}}
h1{{font-size:56px;letter-spacing:2px;color:#ffb000;text-shadow:4px 4px 0 #000}}
p{{font-size:27px;margin-top:12px;line-height:1.35;text-shadow:2px 2px 0 #000}}</style>
<img class=bg src="{b64('store/captura-3-combate.png')}"><div class=veil></div>
<div class=txt><img class=ico src="{b64('store/icone-512.png')}"><h1>QUARTEIRÃO</h1><p>Tiro em blocos<br>nas ruas da sua cidade</p></div>"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = br.new_page(viewport={'width': 1024, 'height': 500})
    pg.set_content(HTML); pg.wait_for_timeout(500)
    pg.screenshot(path=str(ROOT/'store/destaque-1024x500.png'))
    br.close()
