#!/usr/bin/env python3
"""배너 스튜디오 에디터에서 '그대로 고칠 수 있는' SVG인지 검사한다.

사용:
  python check_svg.py banner.svg [더.svg ...] [--online] [--render]

  --online  SVG에 실린 @font-face 주소를 실제로 받아 본다(지어낸 눈누 주소 잡기).
  --render  폰트를 실제로 넣고 그려 본다: 글자가 배너 밖으로 넘치거나 글자끼리 겹치면 알리고,
            <파일>.png 로 그림을 남긴다(눈으로 확인용). Python Playwright 필요.

--render 를 빼면 표준 라이브러리만 쓴다. 오류가 하나라도 있으면 종료 코드 1.
"""
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SVG_NS = "http://www.w3.org/2000/svg"
XLINK = "{http://www.w3.org/1999/xlink}href"

# 에디터가 @font-face 없이도 이미 가진 폰트(fonts/local-fonts.css + fonts/fonts.json + Pretendard).
# 그래도 SVG에 @font-face를 실어 보내는 편이 안전하다(다른 브라우저·PNG 내보내기).
EDITOR_FONTS = {
    "pretendard", "gmarket sans", "s-core dream", "nanumsquareneo", "nanumsquareround", "nanumsquare",
    "nanummyeongjoeco", "nanum brush", "nanumbarunpen", "nanumbarungothic", "nanumgothiceco",
    "dunggeunmo", "dnf bit bit v2", "d2coding", "sdgdgothic00", "montserrat", "oswald",
    "chosuncentennial", "kakaobigsans-extrabold", "hancommalangmalang-bold", "mangoddobak-b",
    "cafe24ssurround", "wavvepado", "yg-jalnan", "one-mobile-pop", "bookkmyungjo-bd",
    "hsgaeulsenggak", "paperlogy-9black", "bmjua",
}
GENERIC = {"sans-serif", "serif", "monospace", "cursive", "fantasy", "system-ui",
           "arial", "helvetica", "malgun gothic", "맑은 고딕", "apple sd gothic neo", "noto sans kr", "inherit"}


def local(tag):
    return tag.split("}", 1)[-1] if "}" in tag else tag


def families(value):
    out = []
    for part in (value or "").split(","):
        name = part.strip().strip("'\"").strip()
        if name:
            out.append(name)
    return out


def style_prop(el, prop):
    m = re.search(r"(?:^|;)\s*" + re.escape(prop) + r"\s*:\s*([^;]+)", el.get("style") or "")
    return m.group(1).strip() if m else None


def check(path, online=False):
    errors, warns, info = [], [], []
    try:
        raw = open(path, "rb").read()
    except OSError as e:
        return [f"파일을 열 수 없음: {e}"], [], []
    if len(raw) > 20 * 1024 * 1024:
        warns.append(f"파일이 큼({len(raw)/1024/1024:.1f}MB) — 이미지 해상도를 줄이는 게 좋다")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as e:
        return [f"XML 파싱 실패(에디터가 못 연다): {e}"], [], []

    if local(root.tag) != "svg":
        errors.append("루트가 <svg>가 아님")
        return errors, warns, info
    if not root.tag.startswith("{" + SVG_NS + "}"):
        errors.append('루트에 xmlns="http://www.w3.org/2000/svg" 가 없음')

    w, h, vb = root.get("width"), root.get("height"), root.get("viewBox")
    try:
        W, H = float(re.sub(r"px$", "", w or "")), float(re.sub(r"px$", "", h or ""))
    except ValueError:
        W = H = None
        errors.append(f"width/height가 숫자(px)가 아님: width={w!r} height={h!r}")
    if not vb:
        errors.append("viewBox가 없음 (예: viewBox=\"0 0 W H\")")
    else:
        nums = re.split(r"[\s,]+", vb.strip())
        if len(nums) != 4:
            errors.append(f"viewBox 형식이 이상함: {vb!r}")
        elif W and H:
            try:
                if abs(float(nums[2]) - W) > 0.5 or abs(float(nums[3]) - H) > 0.5:
                    warns.append(f"viewBox 크기({nums[2]}×{nums[3]})와 width/height({W:g}×{H:g})가 다름 — 보통 같게 둔다")
            except ValueError:
                errors.append(f"viewBox 값이 숫자가 아님: {vb!r}")
    if W and H:
        info.append(f"크기 {W:g}×{H:g}")

    parent = {c: p for p in root.iter() for c in p}

    def inherited(el, attr):
        cur = el
        while cur is not None:
            v = cur.get(attr) or style_prop(cur, attr)
            if v:
                return v
            cur = parent.get(cur)
        return None

    # @font-face: 루트 바로 아래 <style>에 있어야 에디터가 흡수한다
    face_fams, face_urls = set(), []
    for st in root.iter():
        if local(st.tag) != "style":
            continue
        css = st.text or ""
        if "@font-face" in css and parent.get(st) is not root:
            warns.append("@font-face가 든 <style>이 루트 바로 아래가 아님 — 루트 첫 자식으로 두는 게 안전")
        for block in re.findall(r"@font-face\s*\{([^}]*)\}", css, re.I):
            fm = re.search(r"font-family\s*:\s*([^;]+)", block)
            if fm:
                face_fams.update(f.lower() for f in families(fm.group(1)))
            for u in re.findall(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)", block):
                face_urls.append(u)
                if not re.match(r"^https://", u):
                    errors.append(f"@font-face 주소가 절대 https 주소가 아님: {u} (임시 플러그인·다른 PC에서 깨짐)")
        if re.search(r"@import", css):
            warns.append("<style> 안 @import 는 에디터가 흡수하지 않는다 — @font-face로 직접 적을 것")

    n_text = n_img = 0
    used_fams = set()
    for el in root.iter():
        tag = local(el.tag)
        if tag == "foreignObject":
            errors.append("<foreignObject> 사용 — 에디터에서 고칠 수 없고 PNG 내보내기에서 빠진다")
        elif tag == "image":
            n_img += 1
            href = el.get("href") or el.get(XLINK) or ""
            if not href.startswith("data:"):
                errors.append(f"<image> 가 data URI가 아님: {href[:80]!r} — blob:/외부/상대 주소는 에디터·PNG에서 깨진다")
            if not el.get("width") or not el.get("height"):
                warns.append("<image> 에 width/height가 없음")
        elif tag == "text":
            content = "".join(el.itertext()).strip()
            if not content:
                continue
            n_text += 1
            short = content[:20]
            fam = inherited(el, "font-family")
            size = inherited(el, "font-size")
            if not fam:
                errors.append(f"<text> '{short}' 에 font-family가 없음")
            else:
                used_fams.update(families(fam)[:1])
            if not size:
                errors.append(f"<text> '{short}' 에 font-size가 없음")
            elif not re.match(r"^\s*[\d.]+\s*(px)?\s*$", size):
                warns.append(f"<text> '{short}' font-size가 px 숫자가 아님({size}) — 에디터 크기 조절은 px 숫자를 다룬다")
            if not inherited(el, "fill"):
                warns.append(f"<text> '{short}' 에 fill이 없음(검정으로 보임)")
            if el.get("textLength"):
                warns.append(f"<text> '{short}' 에 textLength — 문구를 고치면 글자가 늘어나거나 찌그러진다")
        elif tag == "g" and re.search(r"scale|rotate|matrix|skew", el.get("transform") or ""):
            warns.append("scale/rotate가 걸린 <g> 가 있음 — 안의 요소를 끌면 움직임이 어긋난다. 가능하면 절대 좌표로")

    for fam in sorted(used_fams):
        k = fam.lower()
        if k in GENERIC or k in face_fams:
            continue
        if k in EDITOR_FONTS:
            warns.append(f"폰트 '{fam}': 에디터에는 있지만 SVG에 @font-face가 없음 — 실어 보내는 편이 안전")
        else:
            errors.append(f"폰트 '{fam}': SVG에 @font-face가 없고 에디터에도 없는 폰트 — 다른 폰트로 보인다")

    if online:
        for u in sorted(set(face_urls)):
            if not u.startswith("https://"):
                continue
            try:
                req = urllib.request.Request(u, headers={"User-Agent": "banner-studio-check"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    body = r.read(4096)
                    ok = r.status == 200 and len(body) >= 1024 and not body.lstrip().startswith(b"<")
                if ok:
                    info.append(f"폰트 주소 OK: {u}")
                else:
                    errors.append(f"폰트 주소가 폰트 파일을 주지 않음: {u}")
            except Exception as e:
                errors.append(f"폰트 주소를 받을 수 없음: {u} ({e})")

    info.append(f"글자 {n_text}개 · 이미지 {n_img}개 · 폰트 {', '.join(sorted(used_fams)) or '없음'}")
    return errors, warns, info


RENDER_JS = """async () => {
  await document.fonts.ready;
  const svg = document.querySelector('svg');
  const W = svg.viewBox.baseVal.width || svg.width.baseVal.value, H = svg.viewBox.baseVal.height || svg.height.baseVal.value;
  const fams = [...new Set([...svg.querySelectorAll('text')].map(t => (t.getAttribute('font-family') || '').split(',')[0].trim().replace(/['"]/g, '')).filter(Boolean))];
  for (const f of fams) { try { await document.fonts.load('40px "' + f + '"', '가A'); } catch (e) {} }
  await new Promise(r => setTimeout(r, 300));
  const boxes = [...svg.querySelectorAll('text')].filter(t => t.textContent.trim() && !t.closest('defs')).map(t => {
    const b = t.getBBox(); return { t: t.textContent.trim().slice(0, 20), x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const imgs = [...svg.querySelectorAll('image')].filter(i => !i.closest('defs')).map(i => {
    const b = i.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const badFonts = fams.filter(f => !/^(sans-serif|serif|monospace|arial|helvetica)$/i.test(f) && !document.fonts.check('40px "' + f + '"', '가'));
  return { W, H, boxes, imgs, badFonts };
}"""


def render_check(path):
    """폰트를 넣고 실제로 그려 넘침·겹침을 본다. (errors, warns, info)"""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return [], ["--render 건너뜀: Playwright 없음 (pip install playwright && python -m playwright install chromium)"], []
    errors, warns, info = [], [], []
    svg = open(path, encoding="utf-8", errors="replace").read()
    svg = re.sub(r"^\s*<\?xml[^>]*>", "", svg)
    html = "<!doctype html><meta charset=utf-8><body style='margin:0;background:#fff'>" + svg
    png = re.sub(r"\.svg$", "", path, flags=re.I) + ".png"
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.set_content(html, wait_until="networkidle")
        r = pg.evaluate(RENDER_JS)
        W, H = r["W"], r["H"]
        pg.set_viewport_size({"width": int(min(max(W, 100), 4000)), "height": int(min(max(H, 100), 4000))})
        pg.locator("svg").first.screenshot(path=png)
        b.close()
    info.append(f"그림: {png}")
    for f in r["badFonts"]:
        errors.append(f"폰트 '{f}' 가 실제로 로드되지 않음 — 다른 폰트로 그려졌다")
    tol = 2
    for bx in r["boxes"]:
        if bx["x"] < -tol or bx["y"] < -tol or bx["x"] + bx["w"] > W + tol or bx["y"] + bx["h"] > H + tol:
            warns.append(f"글자 '{bx['t']}' 가 배너 밖으로 나감 (x {bx['x']:.0f}~{bx['x']+bx['w']:.0f}, y {bx['y']:.0f}~{bx['y']+bx['h']:.0f} / 배너 {W:g}×{H:g})")
    bs = r["boxes"]
    for i in range(len(bs)):
        for j in range(i + 1, len(bs)):
            a, c = bs[i], bs[j]
            ox = min(a["x"] + a["w"], c["x"] + c["w"]) - max(a["x"], c["x"])
            oy = min(a["y"] + a["h"], c["y"] + c["h"]) - max(a["y"], c["y"])
            if ox > 4 and oy > 0.25 * min(a["h"], c["h"]):
                warns.append(f"글자 '{a['t']}' 와 '{c['t']}' 가 겹침 — 일부러 겹친 게 아니면 위치를 띄울 것")
    # 글자가 사진에 '걸치는' 경우(사진 안에 쏙 들어간 글자나 배너 전체 배경 사진은 제외)
    for im in r.get("imgs", []):
        if im["w"] * im["h"] >= 0.8 * W * H:
            continue
        for bx in r["boxes"]:
            ox = min(bx["x"] + bx["w"], im["x"] + im["w"]) - max(bx["x"], im["x"])
            oy = min(bx["y"] + bx["h"], im["y"] + im["h"]) - max(bx["y"], im["y"])
            inside = bx["x"] >= im["x"] - tol and bx["y"] >= im["y"] - tol and bx["x"] + bx["w"] <= im["x"] + im["w"] + tol and bx["y"] + bx["h"] <= im["y"] + im["h"] + tol
            if ox > 4 and oy > 0.25 * bx["h"] and not inside:
                warns.append(f"글자 '{bx['t']}' 가 사진(이미지) 영역에 걸침 — 글자 칸을 줄이거나 두 줄로")
    return errors, warns, info


def main(argv):
    online = "--online" in argv
    render = "--render" in argv
    files = [a for a in argv if not a.startswith("--")]
    if not files:
        print(__doc__)
        return 2
    bad = 0
    for f in files:
        errors, warns, info = check(f, online)
        if render and not any(e.startswith(("XML 파싱 실패", "파일을 열 수 없음", "루트가 <svg>")) for e in errors):
            e2, w2, i2 = render_check(f)
            errors += e2; warns += w2; info += i2
        print(f"== {f}")
        for m in info:
            print(f"  · {m}")
        for m in dict.fromkeys(warns):
            print(f"  ⚠ {m}")
        for m in dict.fromkeys(errors):
            print(f"  ✗ {m}")
        print("  → 통과" if not errors else f"  → 오류 {len(set(errors))}개")
        bad += bool(errors)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
