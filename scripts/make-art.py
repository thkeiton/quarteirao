# Desenha o ícone (arte original: quadra em blocos com mira) e grava os PNGs.
# Só é preciso rodar de novo se quiser mudar o desenho: python3 scripts/make-art.py
import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent

def shade(c, f):
    return '#' + ''.join('%02x' % max(0, min(255, int(int(c[i:i+2], 16) * f))) for i in (1, 3, 5))

def box(cx, cy, w, h, color, windows=True):
    """prédio em bloco, visto em perspectiva isométrica; (cx, cy) é o canto da frente, no chão"""
    dx, dy = w / 2, w / 4
    left = [(cx - dx, cy - dy), (cx, cy), (cx, cy - h), (cx - dx, cy - dy - h)]
    right = [(cx, cy), (cx + dx, cy - dy), (cx + dx, cy - dy - h), (cx, cy - h)]
    top = [(cx, cy - h), (cx + dx, cy - dy - h), (cx, cy - w / 2 - h), (cx - dx, cy - dy - h)]
    poly = lambda pts, fill: '<polygon points="%s" fill="%s" stroke="#0b0d0f" stroke-width="3" stroke-linejoin="round"/>' % (' '.join('%.1f,%.1f' % p for p in pts), fill)
    out = poly(left, shade(color, .72)) + poly(right, color) + poly(top, shade(color, 1.22))
    if windows:
        for row in range(int((h - 16) // 34)):
            for k in (0.22, 0.60):
                for side, sign in ((-1, 1), (1, -1)):
                    x0 = cx + side * dx * k; x1 = cx + side * dx * (k + .2)
                    y0 = cy - dy * k - 22 - row * 34; y1 = cy - dy * (k + .2) - 22 - row * 34
                    lit = (row * 7 + int(k * 10) + side) % 3 == 0
                    out += '<polygon points="%.1f,%.1f %.1f,%.1f %.1f,%.1f %.1f,%.1f" fill="%s"/>' % (x0, y0, x1, y1, x1, y1 - 17, x0, y0 - 17, '#ffe08a' if lit else '#1d2a3a')
    return out

def city():
    """desenho num quadro de 512x512"""
    g = '<polygon points="256,292 500,414 256,536 12,414" fill="#5a9a3c" stroke="#0b0d0f" stroke-width="4"/>'
    g += '<polygon points="118,361 164,338 440,476 394,499" fill="#3a3f46"/><polygon points="394,361 348,338 72,476 118,499" fill="#3a3f46"/>'
    g += box(256, 372, 120, 196, '#e0b25a') + box(142, 410, 128, 120, '#c8553d') + box(372, 412, 128, 150, '#4f86c6') + box(256, 494, 112, 74, '#e8e1d0')
    return g

def cross(cx=256, cy=250, r=112):
    s = '<circle cx="%d" cy="%d" r="%d" fill="none" stroke="#0b0d0f" stroke-width="30"/><circle cx="%d" cy="%d" r="%d" fill="none" stroke="#ffb000" stroke-width="17"/>' % (cx, cy, r, cx, cy, r)
    for ax, ay in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        x0, y0, x1, y1 = cx + ax * (r - 34), cy + ay * (r - 34), cx + ax * (r + 36), cy + ay * (r + 36)
        s += '<path d="M%d %d L%d %d" stroke="#0b0d0f" stroke-width="30" stroke-linecap="square"/><path d="M%d %d L%d %d" stroke="#ffb000" stroke-width="17" stroke-linecap="square"/>' % (x0, y0, x1, y1, x0, y0, x1, y1)
    return s + '<rect x="%d" y="%d" width="18" height="18" fill="#ff5a3c" stroke="#0b0d0f" stroke-width="4"/>' % (cx - 9, cy - 9)

SKY = '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a4a"/><stop offset="1" stop-color="#e8834a"/></linearGradient></defs>'
def svg(size, body, view='0 0 512 512'):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="{view}">{body}</svg>'
FULL = SKY + '<rect width="512" height="512" fill="url(#s)"/><g transform="translate(0 -22)">' + city() + cross() + '</g>'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = b.new_page()
    def shot(html, w, h, path, transparent=False):
        pg.set_viewport_size({'width': w, 'height': h})
        pg.set_content('<style>html,body{margin:0;background:%s}svg{display:block}</style>%s' % ('transparent' if transparent else '#101418', html))
        pg.screenshot(path=str(path), omit_background=transparent)
    shot(svg(512, FULL), 512, 512, ROOT/'store/icone-512.png')
    shot(svg(192, FULL), 192, 192, ROOT/'resources/ic_launcher.png')
    shot(svg(192, '<defs><clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath></defs><g clip-path="url(#c)">' + FULL + '</g>'), 192, 192, ROOT/'resources/ic_launcher_round.png', True)
    # ícone adaptável: o sistema recorta as bordas, então o desenho fica menor, no meio
    shot(svg(432, city() + cross(), '-128 -112 768 768'), 432, 432, ROOT/'resources/ic_launcher_foreground.png', True)
    shot(svg(432, SKY + '<rect width="512" height="512" fill="url(#s)"/>'), 432, 432, ROOT/'resources/ic_launcher_background.png')
    b.close()
print('arte gravada')
