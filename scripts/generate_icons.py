import math
import os
import struct
import zlib


def write_png(path: str, size: int) -> None:
    """Generate a crisp dark-mode PWA PNG icon with a pulse + barbell geometric mark."""
    w = h = size
    cx = cy = size / 2.0
    bg = (9, 9, 15)
    card = (19, 20, 32)
    indigo = (109, 106, 255)
    emerald = (52, 211, 153)

    def blend(c1, c2, t):
        t = max(0.0, min(1.0, t))
        return (
            int(c1[0] + (c2[0] - c1[0]) * t),
            int(c1[1] + (c2[1] - c1[1]) * t),
            int(c1[2] + (c2[2] - c1[2]) * t),
        )

    def dist_to_seg(px, py, x1, y1, x2, y2):
        dx, dy = x2 - x1, y2 - y1
        l2 = dx * dx + dy * dy
        if l2 == 0:
            return math.hypot(px - x1, py - y1)
        t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
        return math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))

    # Pulse polyline normalized to [0..1]
    pts = [
        (0.16, 0.54),
        (0.32, 0.54),
        (0.40, 0.30),
        (0.50, 0.72),
        (0.60, 0.38),
        (0.68, 0.54),
        (0.84, 0.54),
    ]
    abs_pts = [(x * size, y * size) for x, y in pts]
    stroke_r = size * 0.042
    ring_r = size * 0.37
    ring_thick = size * 0.032

    rows = bytearray()
    for y in range(h):
        rows.append(0)  # filter type 0
        for x in range(w):
            # Subtle radial background glow
            d_center = math.hypot(x - cx, y - cy) / (size * 0.65)
            col = blend(card, bg, min(1.0, d_center * 0.85))

            # Subtle outer ring
            d_ring = abs(math.hypot(x - cx, y - cy) - ring_r)
            if d_ring < ring_thick:
                aa = 1.0 - max(0.0, (d_ring - ring_thick * 0.55) / (ring_thick * 0.45))
                ring_col = blend(indigo, emerald, x / size)
                col = blend(col, ring_col, aa * 0.35)

            # Barbell end plates (left & right vertical pills)
            for bx in (0.20 * size, 0.80 * size):
                d_plate = dist_to_seg(x, y, bx, 0.42 * size, bx, 0.66 * size)
                if d_plate < stroke_r * 1.1:
                    aa = 1.0 - max(0.0, (d_plate - stroke_r * 0.75) / (stroke_r * 0.35))
                    col = blend(col, indigo if bx < cx else emerald, aa * 0.85)

            # Pulse line segments
            min_d = 1e9
            for i in range(len(abs_pts) - 1):
                d = dist_to_seg(x, y, *abs_pts[i], *abs_pts[i + 1])
                if d < min_d:
                    min_d = d
            if min_d < stroke_r:
                aa = 1.0 - max(0.0, (min_d - stroke_r * 0.65) / (stroke_r * 0.35))
                line_col = blend(indigo, emerald, (x - 0.16 * size) / (0.68 * size))
                col = blend(col, line_col, aa)

            rows.extend((col[0], col[1], col[2], 255))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(rows), 9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


if __name__ == "__main__":
    out_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public")
    os.makedirs(out_dir, exist_ok=True)
    write_png(os.path.join(out_dir, "apple-touch-icon.png"), 180)
    write_png(os.path.join(out_dir, "icon-192.png"), 192)
    write_png(os.path.join(out_dir, "icon-512.png"), 512)
    print("Generated icons in", out_dir)
