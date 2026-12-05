#!/usr/bin/env python3
"""生成应用图标：杜伊杰斯廷 21 阶简单完美正方形（边长 112）着色渲染。

输出：
- src/backend/icons/icon-src.png        主图标源图，21 个正方形 21 种不同颜色
- src/backend/icons/icon-alt-3color.png 备用图标，仅用红黄蓝三原色循环着色

用法：python3 script/make-icon.py  （依赖 Pillow，仓库根目录执行）
派生全套尺寸：cd src/backend && pnpm exec tauri icon icons/icon-src.png
（tauri icon 会把 icons/icon.png 重写为 512x512，故源图单独存放）
"""

import colorsys
import os
import sys

from PIL import Image, ImageDraw

# 21 个正方形 (x, y, 边长)，原点左上、y 向下，整体 112x112
# 布局对应 Bouwkamp 码：[50,35,27][8,19][15,17,11][6,24][29,25,9,2][7,18][16,42][4,37][33]
SQUARES = [
    (0, 0, 50), (50, 0, 35), (85, 0, 27),
    (85, 27, 8), (93, 27, 19),
    (50, 35, 15), (65, 35, 17), (82, 35, 11),
    (82, 46, 6), (88, 46, 24),
    (0, 50, 29), (29, 50, 25), (54, 50, 9), (63, 50, 2),
    (63, 52, 7), (70, 52, 18),
    (54, 59, 16),
    (70, 70, 42),
    (29, 75, 4), (33, 75, 37),
    (0, 79, 33),
]

TOTAL = 112
UNIT = 40  # 渲染分辨率：112*40 = 4480，再缩到 1024
INSET = 0.09  # 每个正方形四边内缩（单位），形成深色细分隔线
GAP_COLOR = (24, 27, 34)

PRIMARIES = [(230, 0, 18), (255, 241, 0), (0, 104, 183)]  # 红 / 黄 / 蓝

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_MAIN = os.path.join(ROOT, "src/backend/icons/icon-src.png")
OUT_ALT = os.path.join(ROOT, "src/backend/icons/icon-alt-3color.png")


def check_layout():
    assert len(SQUARES) == 21
    assert len({s for _, _, s in SQUARES}) == 21, "边长必须互不相同"
    assert sum(s * s for _, _, s in SQUARES) == TOTAL * TOTAL, "面积和不等于 112^2"
    grid = [[False] * TOTAL for _ in range(TOTAL)]
    for x, y, s in SQUARES:
        assert 0 <= x and 0 <= y and x + s <= TOTAL and y + s <= TOTAL
        for yy in range(y, y + s):
            for xx in range(x, x + s):
                assert not grid[yy][xx], f"重叠于 ({xx},{yy})"
                grid[yy][xx] = True


def build_adjacency():
    adj = [set() for _ in SQUARES]
    for i, (x1, y1, s1) in enumerate(SQUARES):
        for j, (x2, y2, s2) in enumerate(SQUARES):
            if i >= j:
                continue
            share_v = (x1 + s1 == x2 or x2 + s2 == x1) and min(y1 + s1, y2 + s2) > max(y1, y2)
            share_h = (y1 + s1 == y2 or y2 + s2 == y1) and min(x1 + s1, x2 + s2) > max(x1, x2)
            if share_v or share_h:
                adj[i].add(j)
                adj[j].add(i)
    return adj


def assign_distinct(adj, min_dist):
    """21 色分配：色相均匀分布，约束相邻正方形色相环距离 >= min_dist。"""
    n = len(SQUARES)
    order = sorted(range(n), key=lambda i: -len(adj[i]))
    chosen, used = {}, set()

    def circ(a, b):
        d = abs(a - b) % n
        return min(d, n - d)

    def bt(k):
        if k == n:
            return True
        i = order[k]
        for c in range(n):
            if c in used:
                continue
            if all(circ(c, chosen[j]) >= min_dist for j in adj[i] if j in chosen):
                chosen[i] = c
                used.add(c)
                if bt(k + 1):
                    return True
                used.discard(c)
                del chosen[i]
        return False

    if bt(0):
        return [chosen[i] for i in range(n)]
    return None


def assign_3color(adj):
    """红黄蓝三着色。

    该接触图不存在严格 3-着色（已穷举验证 1 冲突也不可解），
    故枚举删边对求恰好 2 处相邻同色的着色，并优先把同色冲突藏到最小正方形上。
    """
    n = len(SQUARES)
    edges = [(i, j) for i in range(n) for j in adj[i] if i < j]

    def colorable(skip):
        adj2 = [set(s) for s in adj]
        for i, j in skip:
            adj2[i].discard(j)
            adj2[j].discard(i)
        order = sorted(range(n), key=lambda i: -len(adj2[i]))
        chosen = {}

        def bt(k):
            if k == n:
                return dict(chosen)
            i = order[k]
            for c in range(3):
                if all(chosen.get(j) != c for j in adj2[i]):
                    chosen[i] = c
                    r = bt(k + 1)
                    if r:
                        return r
                    del chosen[i]
            return None

        return bt(0)

    strict = colorable(())
    if strict:
        print("三原色着色：找到无相邻同色的 3-着色")
        return [strict[i] for i in range(n)]

    # 冲突可见度 = 冲突边两端正方形边长之和，越小越不显眼
    def visibility(pair):
        return sum(SQUARES[v][2] for e in pair for v in e)

    best = None
    for a in range(len(edges)):
        for b in range(a + 1, len(edges)):
            pair = (edges[a], edges[b])
            r = colorable(pair)
            if r and (best is None or visibility(pair) < best[0]):
                best = (visibility(pair), pair, r)
    if best is None:
        sys.exit("三原色着色失败")
    _, pair, r = best
    print(f"三原色着色：2 处相邻同色（理论最少），冲突边 {pair}")
    return [r[i] for i in range(n)]


def distinct_palette():
    """21 个不同颜色：色相 360/21 均分，明度三档交错进一步区分相邻色。"""
    palette = []
    for i in range(21):
        h = (i * 360.0 / 21 + 8) % 360
        light = (0.50, 0.62, 0.40)[i % 3]
        palette.append(tuple(round(c * 255) for c in colorsys.hls_to_rgb(h / 360, light, 0.72)))
    return palette


def render(colors, path):
    size = TOTAL * UNIT
    g = INSET * UNIT
    img = Image.new("RGB", (size, size), GAP_COLOR)
    draw = ImageDraw.Draw(img)
    for (x, y, s), color in zip(SQUARES, colors):
        draw.rectangle(
            [x * UNIT + g, y * UNIT + g, (x + s) * UNIT - g - 1, (y + s) * UNIT - g - 1],
            fill=color,
        )
    img = img.resize((1024, 1024), Image.LANCZOS)
    img.save(path)
    print(f"写出 {os.path.relpath(path, ROOT)} ({len(set(colors))} 色)")


def main():
    check_layout()
    adj = build_adjacency()

    mapping = None
    for min_dist in (6, 5, 4):
        mapping = assign_distinct(adj, min_dist)
        if mapping:
            print(f"21 色分配成功（相邻色相环距离 >= {min_dist}）")
            break
    if mapping is None:
        sys.exit("21 色分配失败")
    palette = distinct_palette()
    render([palette[c] for c in mapping], OUT_MAIN)

    tri = assign_3color(adj)
    render([PRIMARIES[c] for c in tri], OUT_ALT)


if __name__ == "__main__":
    main()
