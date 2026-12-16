"""Showroom tile photos made from the shop's own product photos (same studio light and backdrop)."""
import cv2, numpy as np, sys
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'seed', 'catalogue', 'images') + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'public', 'static', 'photos') + '/'
BG = 234.0

def cutout(name):
    im = cv2.imread(SRC + name).astype(np.float32)
    h, w = im.shape[:2]
    # The backdrop may darken towards the top: take it row by row from the side edges, and shift
    # every row to the same grey, so all products sit on one even backdrop.
    edges = np.concatenate([im[:, :30], im[:, -30:]], axis=1)
    rows = cv2.GaussianBlur(np.median(edges, axis=1).reshape(h, 1, 3), (1, 0), sigmaX=0.1, sigmaY=25).reshape(h, 1, 3)
    diff = np.abs(im - rows).sum(axis=2)
    im = np.clip(im - rows + BG, 0, 255)
    mask = (diff > 18).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    ys, xs = np.where(mask > 0)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    pad = 30
    y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
    y1, x1 = min(h, y1 + pad), min(w, x1 + pad)
    crop = im[y0:y1, x0:x1]
    a = np.clip((diff[y0:y1, x0:x1] - 22.0) / 38.0, 0, 1)
    a = cv2.GaussianBlur(a, (0, 0), 3)
    # fade to nothing at the crop edges so no seam shows
    fy = np.minimum(np.arange(crop.shape[0]), np.arange(crop.shape[0])[::-1]) / pad
    fx = np.minimum(np.arange(crop.shape[1]), np.arange(crop.shape[1])[::-1]) / pad
    a *= np.clip(np.outer(fy, np.ones_like(fx)), 0, 1) * np.clip(np.outer(np.ones_like(fy), fx), 0, 1)
    return crop, a

def place(canvas, name, cx, bottom, height):
    crop, a = cutout(name)
    s = height / crop.shape[0]
    crop = cv2.resize(crop, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    a = cv2.resize(a, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    h, w = a.shape
    x0, y0 = int(cx - w / 2), int(bottom - h)
    X0, Y0 = max(0, x0), max(0, y0)
    X1, Y1 = min(canvas.shape[1], x0 + w), min(canvas.shape[0], y0 + h)
    sub = canvas[Y0:Y1, X0:X1]
    ca = a[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0][..., None]
    sub[:] = sub * (1 - ca) + crop[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0] * ca

def tile(file, size, items):
    W, H = size
    canvas = np.full((H, W, 3), BG, np.float32)
    # a soft light fall-off, as in the product photos
    yy, xx = np.mgrid[0:H, 0:W]
    v = 1 - 0.06 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H * 0.45) / H) ** 2)
    canvas *= v[..., None]
    for name, cx, bottom, height in items:
        place(canvas, name, cx * W, bottom * H, height * H)
    cv2.imwrite(OUT + file, np.clip(canvas, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 82])

# The name band covers the lowest ~25 %: products stand above it.
tile('col-mobiles.jpg', (1400, 700), [
    ('phone-apple-iphone-17-pro-1.jpg', 0.26, 0.74, 0.62),
    ('phone-samsung-galaxy-s25-ultra-1.jpg', 0.42, 0.76, 0.68),
    ('phone-oneplus-13-1.jpg', 0.58, 0.75, 0.64),
    ('phone-vivo-x200-pro-1.jpg', 0.74, 0.74, 0.62)])
tile('col-tvs.jpg', (1400, 700), [
    ('tv-samsung-55-crystal-uhd-4k-vision-ai-tv-2.jpg', 0.5, 0.78, 0.7)])
tile('col-home.jpg', (1000, 760), [
    ('fridge-samsung-653l-side-by-side-refrigerator-1.jpg', 0.3, 0.76, 0.66),
    ('washer-lg-8kg-5-star-front-load-washing-machine-1.jpg', 0.62, 0.76, 0.46),
    ('kitchen-philips-2000-series-6-2l-air-fryer-1.jpg', 0.84, 0.76, 0.3)])
tile('col-audio.jpg', (1000, 760), [
    ('audio-sony-wh-1000xm5-1.jpg', 0.36, 0.74, 0.5),
    ('audio-apple-watch-ultra-2-1.jpg', 0.68, 0.74, 0.4),
    ('audio-apple-airpods-pro-2-1.jpg', 0.86, 0.76, 0.24)])
tile('col-gadgets.jpg', (1000, 760), [
    ('tablet-apple-ipad-air-11-m3-1.jpg', 0.36, 0.76, 0.6),
    ('acc-apple-pencil-pro-1.jpg', 0.64, 0.76, 0.42),
    ('acc-xiaomi-power-bank-4i-20000-1.jpg', 0.8, 0.77, 0.24)])
