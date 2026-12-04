# -*- coding: utf-8 -*-
"""构建《全国跑步市场洞察（用户篇）》PPT。

用法：python build_deck.py [输出路径]
"""

import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + "/src")

from theme import new_prs, save          # noqa: E402
import deck_a                            # noqa: E402
import deck_b                            # noqa: E402
import deck_c                            # noqa: E402


def build(path):
    prs = new_prs()
    deck_a.s01(prs)
    deck_a.s02(prs, 2)
    deck_a.s03(prs, 3)
    deck_a.s04(prs, 4)
    deck_a.s05(prs, 5)
    deck_a.s06(prs, 6)
    deck_b.s07(prs, 7)
    deck_b.s08(prs, 8)
    deck_b.s09(prs, 9)
    deck_b.s10(prs, 10)
    deck_b.s11(prs, 11)
    deck_b.s12(prs, 12)
    deck_c.s13(prs, 13)
    deck_c.s14(prs, 14)
    deck_c.s15(prs, 15)
    deck_c.s16(prs, 16)
    deck_c.s17(prs, 17)
    deck_c.s18(prs, 18)
    save(prs, path)
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "build/deck.pptx"
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    print(build(out))
