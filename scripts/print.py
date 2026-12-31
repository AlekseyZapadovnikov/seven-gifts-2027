"""Generate and decode the two A4 sheets, individual cards, QR files and host script."""
from pathlib import Path
from io import BytesIO
from urllib.parse import urlsplit
import json
import os

import cairosvg
import pymupdf
import qrcode
import zxingcpp
from fontTools.ttLib import TTFont
from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as PdfFont
from reportlab.pdfgen.canvas import Canvas

root = Path(__file__).resolve().parents[1]
settings = json.loads((root / 'config.json').read_text())
spheres = json.loads((root / 'spheres.json').read_text())
base = os.environ.get('VITE_SITE_URL', settings['site']).rstrip('/') + '/'
url = urlsplit(base)
if url.scheme != 'https' or not url.hostname or url.hostname.endswith('localhost') or url.query or url.fragment:
    raise ValueError('Укажите постоянный HTTPS-адрес опубликованного сайта')
out = root / 'output'
pdf = out / 'pdf'
qr = out / 'qr'
cards = out / 'cards'
preview = out / 'preview'
for folder in [pdf, qr, cards, preview]:
    folder.mkdir(parents=True, exist_ok=True)

def fonts():
    for name, family, style in [('title', 'cormorant-garamond', '600-normal'),
                                ('body', 'eb-garamond', '400-normal'),
                                ('italic', 'eb-garamond', '400-italic')]:
        for language in ('cyrillic','latin'):
            path = root / 'node_modules/@fontsource' / family / 'files' / f'{family}-{language}-{style}.woff2'
            font = TTFont(path)
            font.flavor = None
            # ReportLab identifies fonts by PostScript name, shared by both subsets.
            font['name'].setName(name + language, 6, 3, 1, 1033)
            data = BytesIO()
            font.save(data)
            data.seek(0)
            pdfmetrics.registerFont(PdfFont(name + language, data))

def runs(text, font):
    pieces = []
    for character in text:
        face = font + ('cyrillic' if 'А' <= character <= 'я' or character in 'Ёё' else 'latin')
        if pieces and pieces[-1][0] == face:
            pieces[-1][1] += character
        else:
            pieces.append([face, character])
    return pieces

def width(text, font, size):
    return sum(pdfmetrics.stringWidth(s, face, size) for face, s in runs(text, font))

def line(c, x, y, text, font, size, color, limit, center=True):
    size = min(size, size * limit * mm / width(text, font, size))
    pos = x * mm - (width(text, font, size) / 2 if center else 0)
    c.setFillColor(HexColor(color))
    for face, part in runs(text, font):
        c.setFont(face, size)
        c.drawString(pos, y * mm, part)
        pos += pdfmetrics.stringWidth(part, face, size)

def ornament(c, name, x, y, w, h, color):
    svg = (root / 'public/symbols' / (name + '.svg')).read_text().replace('#d8b875', color)
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=int(w*22), output_height=int(h*22))
    c.drawImage(ImageReader(BytesIO(data)), x*mm, y*mm, w*mm, h*mm, mask='auto')

def check(image, expected):
    found = zxingcpp.read_barcode(image)
    if not found or found.text != expected:
        raise ValueError('QR не читается или ведёт на другой адрес: ' + expected)

def code(s):
    link = base + '#/' + s['id']
    matrix = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=4, box_size=32)
    matrix.add_data(link)
    matrix.make(fit=True)
    pixels = matrix.get_matrix()
    n = len(pixels)
    png = qr / (s['id'] + '.png')
    matrix.make_image().save(png)
    path = ''.join(f'M{x} {y}h1v1h-1z' for y, row in enumerate(pixels) for x, bit in enumerate(row) if bit)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="32mm" height="32mm" viewBox="0 0 {n} {n}" shape-rendering="crispEdges"><rect width="{n}" height="{n}" fill="#fff"/><path d="{path}"/></svg>'
    (qr / (s['id'] + '.svg')).write_text(svg)
    check(Image.open(png), link)
    check(Image.open(BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=n*12, output_height=n*12))), link)
    return pixels

def rectangle(c, x, y, w, h, color):
    c.setFillColor(HexColor(color))
    c.rect(x*mm, y*mm, w*mm, h*mm, fill=1, stroke=0)

def card(c, s, matrix, light):
    gold = s['ink'] if light else '#f3deae'
    text = '#30241d' if light else '#f5ecdd'
    background = '#fffdf8' if light else '#080f1e'
    rectangle(c, 0, 0, 60, 90, background)
    if not light:
        c.drawImage(ImageReader(root / 'public/art/forest.webp'), 0, 0, 60*mm, 90*mm)
        c.setFillColor(HexColor(s['ink']))
        c.setFillAlpha(.50)
        c.rect(0, 0, 60*mm, 90*mm, fill=1, stroke=0)
        c.setFillAlpha(1)
    c.setStrokeColor(HexColor(gold))
    c.setLineWidth(.55)
    for gap in (1.7, 2.6):
        c.rect(gap*mm, gap*mm, (60-2*gap)*mm, (90-2*gap)*mm)
    c.setDash(1, 1)
    c.circle(30*mm, 85.2*mm, 1.45*mm)
    c.setDash()
    line(c, 9, 81.7, s['number'], 'title', 11, gold, 10)
    line(c, 50, 81.7, settings['year'], 'title', 11, gold, 12)
    ornament(c, s['symbol'], 24, 70.7, 12, 12, gold)
    line(c, 30, 65.3, s['name'], 'title', 17, gold, 52)
    lines = s['card'].splitlines()
    for i, part in enumerate(lines):
        line(c, 30, 55 + (len(lines)-1-2*i)*2.1, part, 'italic', 11.5, text, 51)
    ornament(c, 'flourish', 22, 46, 16, 2.4, gold)
    rectangle(c, 14, 12, 32, 32, '#ffffff')
    c.setFillColor(HexColor('#000000'))
    module = 32 * mm / len(matrix)
    for y, row in enumerate(matrix):
        for x, value in enumerate(row):
            if value:
                c.rect(14*mm+x*module, 44*mm-(y+1)*module, module, module, stroke=0, fill=1)
    line(c, 30, 7.7, 'Открой свой дар', 'title', 11, gold, 46)
    ornament(c, 'flourish', 22, 3.8, 16, 2.4, gold)

def sheets(matrices, mode):
    path = pdf / ('cards-' + mode + '.pdf')
    c = Canvas(str(path), pagesize=A4)
    c.setTitle(settings['title'] + ' — ' + settings['year'])
    placements = [(x,y) for y in (201,103.5) for x in (9,75,141)] + [(75,6)]
    for (x,y), s, matrix in zip(placements, spheres, matrices):
        c.saveState()
        c.translate(x*mm,y*mm)
        card(c, s, matrix, mode == 'light')
        c.setStrokeColor(HexColor('#8c8580'))
        c.setLineWidth(.35)
        for cx, sx in [(0,-1), (60,1)]:
            for cy, sy in [(0,-1), (90,1)]:
                c.line((cx+sx*.7)*mm, cy*mm, (cx+sx*2.8)*mm, cy*mm)
                c.line(cx*mm, (cy+sy*.7)*mm, cx*mm, (cy+sy*2.8)*mm)
        c.restoreState()
    c.save()
    with pymupdf.open(path) as doc:
        page = doc[0]
        assert '\x00' not in page.get_text()
        page.get_pixmap(dpi=110).save(preview / (path.stem + '.png'))
        for (x,y), s in zip(placements, spheres):
            clip = pymupdf.Rect(x*mm, (297-y-90)*mm, (x+60)*mm, (297-y)*mm)
            image = page.get_pixmap(clip=clip, dpi=600)
            image.save(cards / (s['id'] + '-' + mode + '.png'))
            check(Image.open(BytesIO(image.tobytes('png'))), base + '#/' + s['id'])
        raster = page.get_pixmap(dpi=200)
        links = [r.text for r in zxingcpp.read_barcodes(Image.open(BytesIO(raster.tobytes('png'))))]
        if sorted(links) != sorted(base + '#/' + s['id'] for s in spheres):
            raise ValueError('Проверьте QR-коды на листе ' + mode)
        print(mode, '— 7 QR, 7 карточек и лист A4 проверены')

def prose(c, text, y, size, leading, maxwidth, font='body'):
    for paragraph in text.split('\n\n'):
        current = ''
        for part in paragraph.split():
            test = (current + ' ' + part).strip()
            if width(test, font, size) > maxwidth * mm:
                line(c, 105, y, current, font, size, '#3a2519', maxwidth)
                current = part
                y -= leading
            else:
                current = test
        line(c, 105, y, current, font, size, '#3a2519', maxwidth)
        y -= leading * 1.55
    return y

def legend():
    story, seven, six, final = (root / 'scripts/legend.txt').read_text().strip().split('\n---\n')
    path = pdf / 'legend.pdf'
    c = Canvas(str(path), pagesize=A4)
    c.setTitle(settings['title'] + ' — текст для ведущего')
    for index in range(2):
        c.drawImage(ImageReader(root / 'public/art/paper.webp'), 7*mm, 7*mm, 196*mm, 283*mm)
        c.setStrokeColor(HexColor('#9e6d32'))
        for gap in (11, 12.5):
            c.rect(gap*mm, gap*mm, (210-gap*2)*mm, (297-gap*2)*mm)
        ornament(c, 'goat', 94, 257, 22, 22, '#9e6d32')
        ornament(c, 'flourish', 70, 235, 70, 10.5, '#a4763d')
        line(c, 105, 247, settings['title'] if index == 0 else 'После написания писем', 'title', 30, '#6d3618', 168)
        if index == 0:
            y = prose(c, story, 226, 15, 6.15, 154)
            for title, ending in [('Если нас семеро', seven), ('Если нас шестеро', six)]:
                line(c, 105, y-2, title, 'title', 19, '#824121', 160)
                y = prose(c, ending, y-11, 14.5, 5.85, 151, 'italic')
        else:
            y = prose(c, final, 216, 19, 9, 138)
            c.drawImage(ImageReader(root / 'public/art/seal.webp'), 89*mm, 34*mm, 32*mm, 32*mm, mask='auto')
        if y < 22 or (index == 1 and y < 68):
            raise ValueError('Текст легенды выходит за поля')
        ornament(c, 'flourish', 76, 17, 58, 8.7, '#a4763d')
        c.showPage()
    c.save()
    with pymupdf.open(path) as doc:
        for i, page in enumerate(doc):
            assert '\x00' not in page.get_text()
            page.get_pixmap(dpi=110).save(preview / f'legend-{i+1}.png')

if __name__ == '__main__':
    fonts()
    matrices = [code(s) for s in spheres]
    for mode in ('color', 'light'):
        sheets(matrices, mode)
    legend()
    print('Печать:', pdf, 'Адрес:', base)
