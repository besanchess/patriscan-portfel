import os
import sys
import subprocess

def install(pkg):
    subprocess.check_call([sys.executable, "-m", "pip", "install", pkg, "-q"])

try:
    import qrcode
except ImportError:
    print("Instalando qrcode...")
    install("qrcode[pil]")
    import qrcode

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    print("Instalando Pillow...")
    install("Pillow")
    from PIL import Image, ImageDraw, ImageFont

URL    = "https://docs.google.com/document/d/15DSIW6Hcam1yvS3L1kHsIAGzd893DrX4/edit?usp=sharing"
TITULO = "PatriScan — Documentação Técnica"
OUTPUT = "PatriScan_QRCode.png"

COR_QR    = (26,  35,  77)
COR_BORDA = (192, 57,  43)
COR_TEXTO = (26,  35,  77)
COR_SUB   = (140, 140, 140)
COR_FUNDO = (255, 255, 255)

qr = qrcode.QRCode(
    version=None,                                              # tamanho calculado automaticamente
    error_correction=qrcode.constants.ERROR_CORRECT_H,        # 30% de correção — suporta logo sobreposto
    box_size=12,
    border=3,
)
qr.add_data(URL)
qr.make(fit=True)

qr_img = qr.make_image(fill_color=COR_QR, back_color=COR_FUNDO).convert("RGB")
QR_W, QR_H = qr_img.size

PAD     = 40
TEXT_H  = 90
TOTAL_W = QR_W + PAD * 2
TOTAL_H = QR_H + PAD + TEXT_H

canvas = Image.new("RGB", (TOTAL_W, TOTAL_H), COR_FUNDO)
canvas.paste(qr_img, (PAD, PAD))

draw = ImageDraw.Draw(canvas)

def get_font(size, bold=False):
    # tenta fontes do sistema em ordem: Windows → macOS → Linux
    paths = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/Arial Bold.ttf" if bold else "/System/Library/Fonts/Arial.ttf",
        f"/usr/share/fonts/truetype/dejavu/DejaVuSans{'-Bold' if bold else ''}.ttf",
        f"/usr/share/fonts/truetype/liberation/LiberationSans-{'Bold' if bold else 'Regular'}.ttf",
    ]
    for p in paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except:
                continue
    return ImageFont.load_default()

f_titulo = get_font(20, bold=True)
f_sub    = get_font(15)

sub_text = "Escaneie para acessar"
tw = draw.textlength(TITULO,   font=f_titulo)
sw = draw.textlength(sub_text, font=f_sub)

y_base = QR_H + PAD + 14
draw.text(((TOTAL_W - sw) // 2, y_base),      sub_text, fill=COR_SUB,   font=f_sub)
draw.text(((TOTAL_W - tw) // 2, y_base + 30), TITULO,   fill=COR_TEXTO, font=f_titulo)

ESPESSURA = 5
draw.rectangle([PAD, PAD, PAD + ESPESSURA, QR_H + PAD],      fill=COR_BORDA)
draw.rectangle([PAD, PAD, QR_W + PAD,      PAD + ESPESSURA], fill=COR_BORDA)

canvas.save(OUTPUT, "PNG", dpi=(300, 300))
print(f"\n✓ QR Code salvo como '{OUTPUT}'")
print(f"  Resolução: {canvas.size[0]}×{canvas.size[1]} px @ 300dpi")
print(f"  URL: {URL}")
print("\nPronto para usar em slides, impressão ou qualquer material!")
