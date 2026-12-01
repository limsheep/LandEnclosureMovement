"""生成圈地运动的图标资源：分层应用图标、启动图标、地图上的“我”标记。

用法：python tools/make_icons.py
依赖：Pillow（随工作区提供）。
"""
from __future__ import annotations

import math
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HARMONY = os.path.join(ROOT, "harmony")

PAPER = (244, 241, 234, 255)
INK = (23, 33, 27, 255)
RUN = (226, 61, 43, 255)
WHITE = (255, 255, 255, 255)


def ring_points(cx: float, cy: float, radius: float, sides: int = 7, rotation: float = -0.35):
    points = []
    for i in range(sides):
        angle = rotation + (2 * math.pi * i / sides)
        # 轻微不规则，像一条跑出来的圈
        wobble = 1.0 + 0.06 * math.sin(i * 2.1)
        points.append((cx + math.cos(angle) * radius * wobble, cy + math.sin(angle) * radius * wobble))
    return points


def draw_loop(draw: ImageDraw.ImageDraw, points, width: int, color):
    draw.line(points + [points[0]], fill=color, width=width, joint="curve")
    for p in points:
        draw.ellipse([p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2], fill=color)


def layered_icon(size: int, fg_only: bool):
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if fg_only:
        # 前景：居中的圈 + 一个起点圆点，放在安全区内
        points = ring_points(size / 2, size / 2, size * 0.27, sides=7)
        draw_loop(draw, points, max(8, size // 26), WHITE)
        start = points[0]
        draw.ellipse(
            [start[0] - size * 0.035, start[1] - size * 0.035, start[0] + size * 0.035, start[1] + size * 0.035],
            fill=RUN,
            outline=WHITE,
            width=max(4, size // 80),
        )
    else:
        draw.rectangle([0, 0, size, size], fill=RUN)
        # 背景层只放极淡的等高线，避免和前景抢
        for i in range(1, 5):
            points = ring_points(size / 2, size / 2, size * (0.18 + i * 0.07), sides=7, rotation=-0.35 + i * 0.04)
            draw_loop(draw, points, max(2, size // 200), (255, 255, 255, 26))
    return image


def start_icon(size: int):
    image = Image.new("RGBA", (size, size), PAPER)
    draw = ImageDraw.Draw(image)
    points = ring_points(size / 2, size / 2, size * 0.28, sides=7)
    draw_loop(draw, points, max(8, size // 24), RUN)
    start = points[0]
    draw.ellipse(
        [start[0] - size * 0.034, start[1] - size * 0.034, start[0] + size * 0.034, start[1] + size * 0.034],
        fill=PAPER,
        outline=RUN,
        width=max(4, size // 72),
    )
    return image


def me_marker(size: int):
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    margin = size * 0.06
    draw.ellipse([margin, margin, size - margin, size - margin], fill=WHITE, outline=RUN, width=max(3, size // 18))
    font = load_font(int(size * 0.5))
    text = "我"
    bbox = draw.textbbox((0, 0), text, font=font)
    x = (size - (bbox[2] - bbox[0])) / 2 - bbox[0]
    y = (size - (bbox[3] - bbox[1])) / 2 - bbox[1]
    draw.text((x, y), text, font=font, fill=INK)
    return image


def load_font(size: int):
    candidates = [
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\Deng.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def save(image: Image.Image, relative: str):
    target = os.path.join(HARMONY, relative)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    image.save(target)
    print("wrote", target, image.size)


def main():
    save(layered_icon(1024, True), r"AppScope\resources\base\media\foreground.png")
    save(layered_icon(1024, False), r"AppScope\resources\base\media\background.png")
    save(start_icon(512), r"entry\src\main\resources\base\media\startIcon.png")
    save(me_marker(96), r"entry\src\main\resources\rawfile\map\me.png")


if __name__ == "__main__":
    main()
