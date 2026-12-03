"""Carevigate 9:16 promo for TikTok / Instagram Reels. Renders frames with PIL and pipes to ffmpeg."""
import math, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 30
import json
LANG = os.environ.get("LANG_AD", "ru")
TX = {
 "ru": dict(h1="Записались\nк врачу…", h2="а где\nкабинет 201?", sub="Запись, подготовка и путь\nдо кабинета — в одном месте",
  step="ШАГ", t1="Выберите\nчастную клинику", t2="Клиника подтвердит\nвремя приёма", t3="Календарь визитов\nдля всей семьи", t4="Маршрут до кабинета\nв 2D и 3D",
  c_head="ЗАЯВКА НА ПРИЁМ", c_doc="Стоматолог-терапевт", c_cl="Частная клиника · пример", c_st="Статус", c_wait="Ждём подтверждения", c_ok="✓ Подтверждено",
  c_time="Время", c_tbd="согласуется…", c_tm="Пятница, 10:30", b1="Подтверждаю, что приду", b2="✓ Вы придёте — клиника знает",
  cta="К врачу —\nпонятным путём", cta2="Для пациентов и частных клиник.\nКлиникам — пилот: пишите в Direct", disc="Медицинские решения принимает врач"),
 "kk": dict(h1="Дәрігерге\nжазылдыңыз…", h2="ал 201-кабинет\nқайда?", sub="Жазылу, дайындық және\nкабинетке дейінгі жол — бір жерде",
  step="ҚАДАМ", t1="Жеке клиниканы\nтаңдаңыз", t2="Клиника қабылдау\nуақытын растайды", t3="Бүкіл отбасыға\nортақ күнтізбе", t4="Кабинетке дейінгі\nжол 2D және 3D",
  c_head="ҚАБЫЛДАУҒА ӨТІНІМ", c_doc="Терапевт-стоматолог", c_cl="Жеке клиника · мысал", c_st="Мәртебе", c_wait="Растау күтілуде", c_ok="✓ Расталды",
  c_time="Уақыты", c_tbd="келісілуде…", c_tm="Жұма, 10:30", b1="Келетінімді растаймын", b2="✓ Келесіз — клиника біледі",
  cta="Дәрігерге —\nтүсінікті жолмен", cta2="Пациенттер мен жеке клиникаларға.\nКлиникаларға — пилот: Direct-ке жазыңыз", disc="Медициналық шешімді дәрігер қабылдайды"),
}[LANG]
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = "/home/user/carevigate"
F = "/usr/share/fonts/opentype/inter/"
def font(w, s): return ImageFont.truetype(F + f"Inter-{w}.otf", s)

NAVY = (11, 19, 35); BLUE = (22, 104, 227); BLUE2 = (10, 70, 170); SKY = (232, 240, 255); WHITE = (255, 255, 255)
GREEN = (22, 163, 106); AMBER = (217, 140, 20)

def ease(t): t = max(0, min(1, t)); return 1 - (1 - t) ** 3
def ease_io(t): t = max(0, min(1, t)); return t * t * (3 - 2 * t)
def spring(t):
    t = max(0, min(1, t)); return 1 - math.exp(-6 * t) * math.cos(9 * t)

# ---------- assets ----------
logo = Image.open(f"{REPO}/demo/carevigate-logo.png").convert("RGBA")
bbox = logo.getbbox(); logo = logo.crop(bbox)

def gradient(top, bottom):
    g = Image.new("RGB", (1, H))
    for y in range(H):
        k = y / (H - 1); g.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3)))
    return g.resize((W, H))

BG_DARK = gradient((9, 16, 32), (16, 42, 96))
BG_LIGHT = gradient((238, 244, 255), (205, 222, 252))

def glow(img, cx, cy, r, color, alpha):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse((cx - r, cy - r, cx + r, cy + r), fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(r * 0.45))
    img.alpha_composite(layer)

def phone(screen_path, crop_top=0):
    """Phone mockup: 560x1180 outer, rounded screen."""
    PW, PH, B = 600, 1250, 22
    scr = Image.open(screen_path).convert("RGB")
    sw = PW - 2 * B; sh = PH - 2 * B
    k = sw / scr.width
    scr = scr.resize((sw, int(scr.height * k)), Image.LANCZOS)
    ct = int(crop_top * k)
    canvas = Image.new("RGB", (sw, sh), (240, 245, 255)); canvas.paste(scr.crop((0, ct, sw, min(scr.height, ct + sh))), (0, 0))
    out = Image.new("RGBA", (PW + 80, PH + 80), (0, 0, 0, 0))
    sh_l = Image.new("RGBA", out.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh_l).rounded_rectangle((40, 60, 40 + PW, 60 + PH), 90, fill=(0, 10, 40, 120))
    out.alpha_composite(sh_l.filter(ImageFilter.GaussianBlur(26)))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle((40, 40, 40 + PW, 40 + PH), 88, fill=(20, 24, 32))
    d.rounded_rectangle((44, 44, 36 + PW, 36 + PH), 84, outline=(70, 78, 92), width=3)
    mask = Image.new("L", (sw, sh), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), 68, fill=255)
    out.paste(canvas, (40 + B, 40 + B), mask)
    d.rounded_rectangle((40 + PW // 2 - 85, 40 + B + 16, 40 + PW // 2 + 85, 40 + B + 64), 24, fill=(8, 8, 10))
    return out

def text_center(d, y, s, f, fill, maxw=900, spacing=12):
    lines = [];
    for para in s.split("\n"):
        words = para.split(); cur = ""
        for w_ in words:
            t = (cur + " " + w_).strip()
            if d.textlength(t, font=f) <= maxw: cur = t
            else: lines.append(cur); cur = w_
        lines.append(cur)
    lh = f.size + spacing
    for i, ln in enumerate(lines):
        d.text(((W - d.textlength(ln, font=f)) / 2, y + i * lh), ln, font=f, fill=fill)
    return y + len(lines) * lh

def caption(img, t, step, title, dark=False):
    """Step caption in the safe top zone with slide-in."""
    a = ease(t / 0.35)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    y0 = 200 + int((1 - a) * 40)
    # step pill
    f1 = font("Bold", 34); lbl = f"{TX['step']} {step}"
    tw = d.textlength(lbl, font=f1)
    d.rounded_rectangle(((W - tw) / 2 - 26, y0, (W + tw) / 2 + 26, y0 + 60), 30, fill=BLUE + (int(255 * a),))
    d.text(((W - tw) / 2, y0 + 10), lbl, font=f1, fill=(255, 255, 255, int(255 * a)))
    col = (WHITE if dark else NAVY) + (int(255 * a),)
    text_center(d, y0 + 92, title, font("ExtraBold", 66), col, maxw=900, spacing=8)
    img.alpha_composite(layer)

def place(img, el, cx, cy, scale=1.0, alpha=1.0, rot=0):
    if scale != 1.0: el = el.resize((max(1, int(el.width * scale)), max(1, int(el.height * scale))), Image.BILINEAR)
    if rot: el = el.rotate(rot, resample=Image.BICUBIC, expand=True)
    if alpha < 1: el = el.copy(); el.putalpha(el.getchannel("A").point(lambda v: int(v * alpha)))
    img.alpha_composite(el, (int(cx - el.width / 2), int(cy - el.height / 2)))

# phones
P_HOME = phone(f"{HERE}/" + ("K-home.png" if LANG == "kk" else "S-home.png"))
P_CAL = phone(f"{REPO}/docs/presentation/carevigate/screens/calendar-phone.png")
P_ROUTE = phone(f"{HERE}/" + ("K-route3d.png" if LANG == "kk" else "S-route3d.png"), crop_top=200)

# ---------- scenes ----------
_names = ["hook", "brand", "clinic", "confirm", "calendar", "route", "cta"]
_vo = json.load(open(os.path.join(HERE, f"vo-{LANG}.json")))
SCENES = [(n, round(max(2.2, d + 0.45) * FPS) / FPS) for n, d in zip(_names, _vo)]
SCENES[-1] = ("cta", SCENES[-1][1] + 1.0)
TOTAL = sum(s[1] for s in SCENES)

def s_hook(t, d_):
    img = BG_DARK.convert("RGBA"); glow(img, 540, 900, 420, (40, 110, 255), 90)
    d = ImageDraw.Draw(img)
    a1 = spring(t / 0.5); a2 = spring((t - 1.3) / 0.5)
    f = font("Black", 118 if LANG == "ru" else 100)
    l1 = Image.new("RGBA", (W, 420), (0, 0, 0, 0)); text_center(ImageDraw.Draw(l1), 0, TX["h1"], f, WHITE)
    place(img, l1, 540, 800, 0.6 + 0.4 * a1, min(1, t / 0.25))
    if t > 1.3:
        l2 = Image.new("RGBA", (W, 420), (0, 0, 0, 0)); text_center(ImageDraw.Draw(l2), 0, TX["h2"], f, (120, 180, 255))
        place(img, l2, 540, 1160, 0.6 + 0.4 * a2, min(1, (t - 1.3) / 0.25), rot=(1 - ease(t - 1.3)) * -4)
    return img

def s_brand(t, d_):
    img = BG_LIGHT.convert("RGBA"); glow(img, 540, 820, 380, (150, 190, 255), 55)
    a = spring(t / 0.7)
    lg = logo.resize((440, int(360 * logo.height / logo.width)), Image.LANCZOS)
    place(img, lg, 540, 760 - (1 - a) * 60, 0.7 + 0.3 * a, min(1, t / 0.3))
    d = ImageDraw.Draw(img); al = int(255 * ease((t - 0.35) / 0.4))
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); dl = ImageDraw.Draw(layer)
    text_center(dl, 1000, "Carevigate", font("ExtraBold", 110), NAVY + (al,))
    text_center(dl, 1150, TX["sub"], font("SemiBold", 50), (40, 60, 100, al), spacing=10)
    img.alpha_composite(layer)
    return img

def phone_scene(t, d_, ph, step, title, pan=0):
    img = BG_LIGHT.convert("RGBA"); glow(img, 540, 1150, 420, (110, 160, 255), 90)
    a = ease(t / 0.55)
    y = 1180 + (1 - a) * 500 - pan * ease_io(t / d_)
    place(img, ph, 540, y, 0.9 + 0.02 * ease_io(t / d_), min(1, t / 0.2))
    caption(img, t, step, title)
    return img

def s_clinic(t, d_):
    img = phone_scene(t, d_, P_HOME, 1, TX["t1"])
    # tap ripple on the first card ("Частные клиники") around phone coords
    if 1.6 < t < 2.6:
        k = (t - 1.6); layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
        cx, cy, r = 540, 1240, 30 + 90 * k
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(255, 255, 255, int(220 * (1 - k))), width=8)
        d.ellipse((cx - 26, cy - 26, cx + 26, cy + 26), fill=(255, 255, 255, int(200 * (1 - k))))
        img.alpha_composite(layer)
    return img

def card(d, box, r=44, fill=WHITE, outline=(205, 218, 245)):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=3)

def s_confirm(t, d_):
    img = BG_LIGHT.convert("RGBA"); glow(img, 540, 1150, 420, (110, 160, 255), 90)
    caption(img, t, 2, TX["t2"])
    a = ease(t / 0.5)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    x0, x1 = 110, 970; y0 = 640 + int((1 - a) * 160)
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((x0 + 10, y0 + 30, x1 + 10, y0 + 860), 56, fill=(10, 40, 110, 70))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(30)))
    card(d, (x0, y0, x1, y0 + 840), 56)
    d.text((x0 + 56, y0 + 50), TX["c_head"], font=font("Bold", 32), fill=BLUE)
    d.text((x0 + 56, y0 + 100), TX["c_doc"], font=font("ExtraBold", 54), fill=NAVY)
    d.text((x0 + 56, y0 + 172), TX["c_cl"], font=font("Medium", 38), fill=(90, 105, 135))
    d.line((x0 + 56, y0 + 245, x1 - 56, y0 + 245), fill=(220, 228, 245), width=3)
    CONF = d_ * 0.42; BTN = d_ * 0.6
    confirmed = t > CONF
    d.text((x0 + 56, y0 + 280), TX["c_st"], font=font("Medium", 36), fill=(90, 105, 135))
    if not confirmed:
        dots = "." * (1 + int(t * 3) % 3)
        d.rounded_rectangle((x0 + 56, y0 + 335, x0 + 640, y0 + 415), 40, fill=(255, 244, 222))
        d.text((x0 + 90, y0 + 352), TX["c_wait"] + dots, font=font("Bold", 40), fill=AMBER)
    else:
        k = spring((t - CONF) / 0.45)
        w = int(560 * min(1, 0.5 + 0.5 * k))
        d.rounded_rectangle((x0 + 56, y0 + 335, x0 + 56 + w, y0 + 415), 40, fill=(220, 246, 233))
        d.text((x0 + 90, y0 + 352), TX["c_ok"], font=font("Bold", 40), fill=GREEN)
    d.text((x0 + 56, y0 + 460), TX["c_time"], font=font("Medium", 36), fill=(90, 105, 135))
    tm = TX["c_tbd"] if not confirmed else TX["c_tm"]
    d.text((x0 + 56, y0 + 510), tm, font=font("ExtraBold", 60), fill=NAVY if confirmed else (150, 160, 180))
    # attendance button
    bt = t - BTN
    by0 = y0 + 650
    if bt > 0:
        pressed = bt > 0.7
        col = GREEN if pressed else BLUE
        sc = 1 - 0.04 * math.sin(min(1, max(0, (bt - 0.5) / 0.25)) * math.pi)
        bw = (x1 - x0 - 112) * sc; cx = (x0 + x1) / 2
        d.rounded_rectangle((cx - bw / 2, by0, cx + bw / 2, by0 + 120), 60, fill=col + (int(255 * ease(bt / 0.3)),))
        label = TX["b2"] if pressed else TX["b1"]
        f = font("Bold", 42); d.text((cx - d.textlength(label, font=f) / 2, by0 + 36), label, font=f, fill=(255, 255, 255, int(255 * ease(bt / 0.3))))
        if 0.35 < bt < 1.1:
            k = (bt - 0.35) / 0.75; r = 30 + 80 * k
            d.ellipse((cx + 150 - r, by0 + 60 - r, cx + 150 + r, by0 + 60 + r), outline=(255, 255, 255, int(230 * (1 - k))), width=8)
    img.alpha_composite(layer)
    return img

def s_calendar(t, d_): return phone_scene(t, d_, P_CAL, 3, TX["t3"], pan=120)
def s_route(t, d_): return phone_scene(t, d_, P_ROUTE, 4, TX["t4"], pan=160)

def s_cta(t, d_):
    img = BG_DARK.convert("RGBA"); glow(img, 540, 800, 440, (40, 110, 255), 110)
    a = spring(t / 0.6)
    lg = logo.resize((330, int(260 * logo.height / logo.width)), Image.LANCZOS)
    place(img, lg, 540, 560, 0.7 + 0.3 * a, min(1, t / 0.3))
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    al = int(255 * ease((t - 0.2) / 0.4))
    text_center(d, 760, TX["cta"], font("Black", 96), (255, 255, 255, al), spacing=6)
    # url pill
    al2 = int(255 * ease((t - 0.6) / 0.4)); f = font("ExtraBold", 64); u = "carevigate.com"
    tw = d.textlength(u, font=f); pulse = 1 + 0.03 * math.sin(t * 6) if t > 1.2 else 1
    pw = (tw + 100) * pulse
    d.rounded_rectangle((540 - pw / 2, 1050, 540 + pw / 2, 1170), 60, fill=(255, 255, 255, al2))
    d.text((540 - tw / 2, 1075), u, font=f, fill=BLUE2 + (al2,))
    al3 = int(255 * ease((t - 1.0) / 0.4))
    text_center(d, 1230, TX["cta2"], font("SemiBold", 42), (200, 215, 245, al3), spacing=10)
    text_center(d, 1450, TX["disc"], font("Medium", 30), (150, 170, 210, al3))
    img.alpha_composite(layer)
    return img

FUN = {"hook": s_hook, "brand": s_brand, "clinic": s_clinic, "confirm": s_confirm, "calendar": s_calendar, "route": s_route, "cta": s_cta}

def frame(i):
    t = i / FPS; acc = 0
    for k, (name, dur) in enumerate(SCENES):
        if t < acc + dur or k == len(SCENES) - 1:
            lt = t - acc; img = FUN[name](lt, dur)
            # crossfade from previous scene in first 0.25s
            if k > 0 and lt < 0.25:
                pn, pd = SCENES[k - 1]; prev = FUN[pn](pd + lt, pd)
                img = Image.blend(prev, img, ease(lt / 0.25))
            return img.convert("RGB")
        acc += dur

if __name__ == "__main__":
    out = sys.argv[1]
    if len(sys.argv) > 2:  # preview stills
        for s in sys.argv[2:]: frame(int(float(s) * FPS)).save(f"{out}-{s}.png")
        sys.exit()
    n = int(TOTAL * FPS)
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    for i in range(n): p.stdin.write(frame(i).tobytes())
    p.stdin.close(); p.wait(); print("frames", n, "seconds", TOTAL)
