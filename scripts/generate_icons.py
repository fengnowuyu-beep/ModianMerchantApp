"""纯代码绘制「摩点·听枫商家版」极简现代几何图标（枫叶-M 标志）。

同时生成：
- res/drawable/ic_launcher_bg.xml (Adaptive Icon 背景 VectorDrawable)
- res/drawable/ic_launcher_fg.xml (Adaptive Icon 前景 VectorDrawable)
- res/drawable/ic_brand_badge.xml (应用内 48dp 品牌徽标 VectorDrawable)
- docs/logo.png (512x512 圆角矩形版)
- res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
- res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_round.png

采用同一套数学坐标与 8x 超采样抗锯齿下采样，保证矢量 XML 与位图完全一致。
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent

# 品牌薄荷翡翠渐变
GRAD_TOP_LEFT = (0x14, 0xDF, 0xB8)    # #14DFB8
GRAD_MID = (0x00, 0xC4, 0xA1)         # #00C4A1
GRAD_BOTTOM_RIGHT = (0x00, 0x99, 0x82)  # #009982

# 极简几何「枫叶-M」路径定义（基于 108x108 Adaptive Icon 坐标系，安全圆半径 33）
CENTER_LEAF = [
    ((54.0, 29.0), 2.6),   # 顶峰
    ((63.8, 46.8), 2.5),   # 右肩
    ((54.0, 64.2), 2.4),   # 底汇
    ((44.2, 46.8), 2.5),   # 左肩
]

LEFT_WING = [
    ((31.2, 41.2), 2.4),   # 外顶峰
    ((47.6, 48.6), 2.3),   # 内肩
    ((54.0, 64.2), 2.6),   # 底汇
    ((38.6, 57.6), 2.6),   # 外下角
]

RIGHT_WING = [
    ((108.0 - x, y), r) for ((x, y), r) in reversed(LEFT_WING)
]

STEM_RECT = (52.2, 62.0, 55.8, 77.6)  # x1, y1, x2, y2
STEM_RADIUS = 1.8


def _vec_len(vx: float, vy: float) -> float:
    return math.hypot(vx, vy)


def _rounded_polygon_segments(vertices: list[tuple[tuple[float, float], float]]):
    """返回 [(start_pt, ctrl_pt, end_pt), ...] 每个顶点对应一段二次贝塞尔圆角。"""
    n = len(vertices)
    segs = []
    for i in range(n):
        prev_pt = vertices[(i - 1) % n][0]
        cur_pt, radius = vertices[i]
        next_pt = vertices[(i + 1) % n][0]

        v1x, v1y = prev_pt[0] - cur_pt[0], prev_pt[1] - cur_pt[1]
        v2x, v2y = next_pt[0] - cur_pt[0], next_pt[1] - cur_pt[1]
        l1 = _vec_len(v1x, v1y)
        l2 = _vec_len(v2x, v2y)
        r = min(radius, l1 * 0.45, l2 * 0.45)

        p_start = (cur_pt[0] + v1x / l1 * r, cur_pt[1] + v1y / l1 * r)
        p_end = (cur_pt[0] + v2x / l2 * r, cur_pt[1] + v2y / l2 * r)
        segs.append((p_start, cur_pt, p_end))
    return segs


def polygon_to_svg_path(
    vertices: list[tuple[tuple[float, float], float]],
    scale: float = 1.0,
    tx: float = 0.0,
    ty: float = 0.0,
) -> str:
    segs = _rounded_polygon_segments(vertices)

    def fmt(pt: tuple[float, float]) -> str:
        return f"{pt[0] * scale + tx:.2f},{pt[1] * scale + ty:.2f}"

    parts = [f"M{fmt(segs[0][0])}"]
    for i, (ps, pc, pe) in enumerate(segs):
        if i > 0:
            parts.append(f"L{fmt(ps)}")
        parts.append(f"Q{fmt(pc)} {fmt(pe)}")
    parts.append("Z")
    return " ".join(parts)


def sample_rounded_polygon(
    vertices: list[tuple[tuple[float, float], float]],
    scale: float = 1.0,
    tx: float = 0.0,
    ty: float = 0.0,
    steps_per_corner: int = 24,
) -> list[tuple[float, float]]:
    segs = _rounded_polygon_segments(vertices)
    pts: list[tuple[float, float]] = []
    for ps, pc, pe in segs:
        for k in range(steps_per_corner + 1):
            t = k / steps_per_corner
            omt = 1.0 - t
            x = omt * omt * ps[0] + 2 * omt * t * pc[0] + t * t * pe[0]
            y = omt * omt * ps[1] + 2 * omt * t * pc[1] + t * t * pe[1]
            pts.append((x * scale + tx, y * scale + ty))
    return pts


def stem_svg_path(scale: float = 1.0, tx: float = 0.0, ty: float = 0.0) -> str:
    x1, y1, x2, y2 = STEM_RECT
    r = STEM_RADIUS * scale
    cx1 = x1 * scale + tx
    cy1 = y1 * scale + ty
    cx2 = x2 * scale + tx
    cy2 = y2 * scale + ty
    mx = (cx1 + cx2) / 2.0
    return (
        f"M{mx:.2f},{cy1:.2f} "
        f"A{r:.2f},{r:.2f} 0 0,1 {cx2:.2f},{cy1 + r:.2f} "
        f"L{cx2:.2f},{cy2 - r:.2f} "
        f"A{r:.2f},{r:.2f} 0 0,1 {mx:.2f},{cy2:.2f} "
        f"A{r:.2f},{r:.2f} 0 0,1 {cx1:.2f},{cy2 - r:.2f} "
        f"L{cx1:.2f},{cy1 + r:.2f} "
        f"A{r:.2f},{r:.2f} 0 0,1 {mx:.2f},{cy1:.2f} Z"
    )


def write_vector_drawables() -> None:
    drawable_dir = ROOT / "res" / "drawable"
    drawable_dir.mkdir(parents=True, exist_ok=True)

    bg_xml = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">

    <!-- 现代薄荷翡翠线性渐变底 -->
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="0"
                android:startY="0"
                android:endX="108"
                android:endY="108">
                <item android:offset="0.0" android:color="#14DFB8" />
                <item android:offset="0.52" android:color="#00C4A1" />
                <item android:offset="1.0" android:color="#009982" />
            </gradient>
        </aapt:attr>
    </path>

    <!-- 左上极淡柔光提升层次 -->
    <path android:pathData="M26,20 m-56,0 a56,56 0 1,0 112,0 a56,56 0 1,0 -112,0">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="radial"
                android:centerX="26"
                android:centerY="20"
                android:gradientRadius="56">
                <item android:offset="0.0" android:color="#28FFFFFF" />
                <item android:offset="0.65" android:color="#0AFFFFFF" />
                <item android:offset="1.0" android:color="#00FFFFFF" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
"""
    (drawable_dir / "ic_launcher_bg.xml").write_text(bg_xml, encoding="utf-8")

    left_path = polygon_to_svg_path(LEFT_WING)
    right_path = polygon_to_svg_path(RIGHT_WING)
    center_path = polygon_to_svg_path(CENTER_LEAF)
    stem_path = stem_svg_path()

    fg_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">

    <!-- 极简几何「枫叶-M」左翼 -->
    <path
        android:fillColor="#CCFFFFFF"
        android:pathData="{left_path}" />

    <!-- 极简几何「枫叶-M」右翼 -->
    <path
        android:fillColor="#CCFFFFFF"
        android:pathData="{right_path}" />

    <!-- 极简圆角叶柄（置于中冠下方以获得利落交接） -->
    <path
        android:fillColor="#FFFFFF"
        android:pathData="{stem_path}" />

    <!-- 极简几何中冠主叶 -->
    <path
        android:fillColor="#FFFFFF"
        android:pathData="{center_path}" />
</vector>
"""
    (drawable_dir / "ic_launcher_fg.xml").write_text(fg_xml, encoding="utf-8")

    # 48x48 应用内徽标：同款渐变圆角底 + 居中缩放后的白色标志
    # 将 108 视口中 safe zone [20..88] (跨度 68) 等比映射到 48 视口 [4..44] (跨度 40)
    b_scale = 40.0 / 68.0
    b_tx = 24.0 - 54.0 * b_scale
    b_ty = 24.0 - 53.5 * b_scale
    b_left = polygon_to_svg_path(LEFT_WING, b_scale, b_tx, b_ty)
    b_right = polygon_to_svg_path(RIGHT_WING, b_scale, b_tx, b_ty)
    b_center = polygon_to_svg_path(CENTER_LEAF, b_scale, b_tx, b_ty)
    b_stem = stem_svg_path(b_scale, b_tx, b_ty)

    badge_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="48dp"
    android:height="48dp"
    android:viewportWidth="48"
    android:viewportHeight="48">

    <path android:pathData="M11,0 L37,0 A11,11 0 0,1 48,11 L48,37 A11,11 0 0,1 37,48 L11,48 A11,11 0 0,1 0,37 L0,11 A11,11 0 0,1 11,0 Z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="0"
                android:startY="0"
                android:endX="48"
                android:endY="48">
                <item android:offset="0.0" android:color="#14DFB8" />
                <item android:offset="0.52" android:color="#00C4A1" />
                <item android:offset="1.0" android:color="#009982" />
            </gradient>
        </aapt:attr>
    </path>

    <path
        android:fillColor="#CCFFFFFF"
        android:pathData="{b_left}" />
    <path
        android:fillColor="#CCFFFFFF"
        android:pathData="{b_right}" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="{b_stem}" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="{b_center}" />
</vector>
"""
    (drawable_dir / "ic_brand_badge.xml").write_text(badge_xml, encoding="utf-8")


def _lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(c1[0] + (c2[0] - c1[0]) * t)),
        int(round(c1[1] + (c2[1] - c1[1]) * t)),
        int(round(c1[2] + (c2[2] - c1[2]) * t)),
    )


def render_gradient_background(size: int) -> Image.Image:
    """用线性渐变 + 左上角径向柔光生成 RGBA 背景图。"""
    # 在 256x256 内插值计算后平滑放大，速度快且完全无色带
    gsize = min(size, 256)
    small = Image.new("RGBA", (gsize, gsize))
    px = small.load()
    cx, cy = 26.0 / 108.0 * gsize, 20.0 / 108.0 * gsize
    rad = 56.0 / 108.0 * gsize
    denom = max(1, 2 * (gsize - 1))
    for y in range(gsize):
        for x in range(gsize):
            t = (x + y) / denom
            if t <= 0.52:
                r, g, b = _lerp_color(GRAD_TOP_LEFT, GRAD_MID, t / 0.52)
            else:
                r, g, b = _lerp_color(GRAD_MID, GRAD_BOTTOM_RIGHT, (t - 0.52) / 0.48)
            d = math.hypot(x - cx, y - cy) / rad
            if d < 1.0:
                if d <= 0.65:
                    a = 0.157 + (0.039 - 0.157) * (d / 0.65)
                else:
                    a = 0.039 * (1.0 - (d - 0.65) / 0.35)
                r = int(round(r + (255 - r) * a))
                g = int(round(g + (255 - g) * a))
                b = int(round(b + (255 - b) * a))
            px[x, y] = (r, g, b, 255)
    if gsize != size:
        return small.resize((size, size), Image.Resampling.BICUBIC)
    return small


def render_icon(out_size: int, shape: str) -> Image.Image:
    """渲染指定尺寸与外轮廓（rounded_square / circle）的图标 PNG。"""
    ss = 4 if out_size >= 256 else 8
    s = out_size * ss

    bg = render_gradient_background(s)

    # 图标标志坐标系映射到画布：取 Adaptive Icon 中央 72x72 区域铺满，保持舒展比例
    view_span = 72.0
    scale = s / view_span
    tx = s / 2.0 - 54.0 * scale
    ty = s / 2.0 - 53.5 * scale

    # 单独图层画半透明侧翼，确保与底色混合自然且与 VectorDrawable 叠层一致
    wings_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wings_layer)
    wing_color = (255, 255, 255, int(round(255 * 0xCC / 255.0)))
    wd.polygon(sample_rounded_polygon(LEFT_WING, scale, tx, ty), fill=wing_color)
    wd.polygon(sample_rounded_polygon(RIGHT_WING, scale, tx, ty), fill=wing_color)

    canvas = Image.alpha_composite(bg, wings_layer)

    front_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    fd = ImageDraw.Draw(front_layer)
    x1, y1, x2, y2 = STEM_RECT
    fd.rounded_rectangle(
        [x1 * scale + tx, y1 * scale + ty, x2 * scale + tx, y2 * scale + ty],
        radius=STEM_RADIUS * scale,
        fill=(255, 255, 255, 255),
    )
    fd.polygon(sample_rounded_polygon(CENTER_LEAF, scale, tx, ty), fill=(255, 255, 255, 255))

    canvas = Image.alpha_composite(canvas, front_layer)

    # 外轮廓蒙版
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if shape == "circle":
        md.ellipse([0, 0, s - 1, s - 1], fill=255)
    else:
        md.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.225, fill=255)

    out = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    out.paste(canvas, (0, 0), mask)
    return out.resize((out_size, out_size), Image.Resampling.LANCZOS)


def main() -> None:
    write_vector_drawables()

    docs_logo = ROOT / "docs" / "logo.png"
    docs_logo.parent.mkdir(parents=True, exist_ok=True)
    render_icon(512, "rounded_square").save(docs_logo, "PNG", optimize=True)

    densities = {
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    for name, size in densities.items():
        d = ROOT / "res" / f"mipmap-{name}"
        d.mkdir(parents=True, exist_ok=True)
        render_icon(size, "rounded_square").save(d / "ic_launcher.png", "PNG", optimize=True)
        render_icon(size, "circle").save(d / "ic_launcher_round.png", "PNG", optimize=True)

    print("Generated vector drawables, docs/logo.png, and all mipmap PNG icons.")


if __name__ == "__main__":
    main()
