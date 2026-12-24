#!/usr/bin/env python3
"""
Preview images (1200x630) that WhatsApp, LinkedIn and Facebook show for each blog post.

    python3 blog-src/og.py            # only posts that have no image yet
    python3 blog-src/og.py --all      # redraw every image (after a title or design change)

Needs `pip install playwright` with Chromium, and the Unbounded and DM Sans fonts installed.
Writes public/blog/og/<slug>.jpg. Run build.py afterwards: it uses the image when the file exists.
"""
import html
import sys

from playwright.sync_api import sync_playwright

from build import OUT, SRC, read_post

PAGE = """<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}
body{{width:1200px;height:630px;padding:60px 72px;display:flex;flex-direction:column;justify-content:space-between;
background:#0C2A23;color:#fff;font-family:'DM Sans',sans-serif}}
.row{{display:flex;align-items:center;justify-content:space-between}}
.brand{{display:flex;align-items:center;gap:18px;font:600 30px 'Unbounded',sans-serif}}
.tag{{font-size:26px;font-weight:700;color:#0C2A23;background:#F2A900;padding:8px 24px;border-radius:99px}}
h1{{font-family:'Unbounded',sans-serif;font-weight:800;line-height:1.18;letter-spacing:-1px;text-wrap:balance}}
p{{font-size:28px;color:#C9E6DC}}
</style>
<div class="row"><div class="brand"><svg width="60" height="60" viewBox="0 0 56 56"><rect width="56" height="56" rx="14" fill="#173D33"/><rect x="11" y="11" width="15" height="15" rx="4" fill="#F2A900"/><rect x="30" y="11" width="15" height="15" rx="4" fill="#3FC79F"/><rect x="11" y="30" width="15" height="15" rx="4" fill="#3FC79F"/><rect x="30" y="30" width="15" height="15" rx="4" fill="#fff"/></svg>Widgetry Academy</div><span class="tag">{tag}</span></div>
<h1>{title}</h1><p>widgetryacademy.in/blog</p>"""

# Largest size at which the title takes at most 330px of height and no word overflows
FIT = """async () => { await document.fonts.ready; const h = document.querySelector('h1'); let s = 76;
do { h.style.fontSize = s + 'px'; s -= 2 } while (s > 34 && (h.offsetHeight > 330 || h.scrollWidth > h.clientWidth)); return h.offsetHeight }"""


def main():
    folder = OUT / "og"
    folder.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 630})
        for path in sorted(SRC.glob("*.md")):
            target = folder / f"{path.stem}.jpg"
            if target.exists() and "--all" not in sys.argv:
                continue
            post = read_post(path)
            page.set_content(PAGE.format(tag=html.escape(post["tag"]), title=html.escape(post["title"])))
            page.evaluate(FIT)
            page.screenshot(path=str(target), type="jpeg", quality=88)
            print(f"  ✓ blog/og/{target.name}")
        browser.close()


if __name__ == "__main__":
    main()
