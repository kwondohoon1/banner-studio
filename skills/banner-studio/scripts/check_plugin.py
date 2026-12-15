#!/usr/bin/env python3
"""배너 스튜디오 플러그인(단일 HTML)이 에디터 계약을 지키는지 검사한다.

사용:
  python check_plugin.py my-banner.html                 # 정적 검사(임시 플러그인 기준)
  python check_plugin.py plugins/my-banner.html --repo  # 레포에 정식 등록할 플러그인(상대 경로 허용)
  python check_plugin.py https://kwondohoon1.github.io/banner-studio/plugins/gift.html --run --image 사진.jpg --out 폴더
                                                        # 사이트에 있는 플러그인을 그대로 돌려 결과 SVG 받기
  python check_plugin.py my-banner.html --run           # 실제로 띄워 '에디터로 보내기'를 누르고 SVG까지 검사
                                                        # (받은 SVG는 폰트 넣고 그려 넘침·겹침도 본다 + PNG 저장)
      --click "버튼 글자"   보낼 때 누를 버튼(기본: '에디터로 보내기')
      --width 430           플러그인 패널 폭(px). 에디터 오른쪽 패널 폭이 대략 430
      --out 폴더            받은 SVG·스크린샷 저장 위치(기본: 플러그인 옆 _check/)
      --online              SVG에 실린 폰트 주소를 실제로 받아 본다
      --image 사진.jpg       보내기 전에 이 사진을 첫 번째 이미지 입력에 넣는다(사진 배치까지 시험)
                            여러 번 쓰면 이미지 입력 순서대로 들어간다
      --fill "#id=값"        보내기 전에 입력칸을 채운다(여러 번 가능, 긴 문구로 넘침 시험, 줄바꿈은 \n)

--run 은 Python Playwright 가 있어야 한다:  pip install playwright && python -m playwright install chromium
임시 플러그인은 에디터에서 blob: 주소로 열리므로 --run 도 똑같이 blob: 으로 연다(상대 경로가 깨지는지 그대로 드러난다).
오류가 하나라도 있으면 종료 코드 1.
"""
import json
import os
import re
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import check_svg  # noqa: E402

ABS = re.compile(r"^(https?:|data:|blob:|about:|mailto:|javascript:|#|//)", re.I)


def arg(argv, name, default=None):
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return argv[i + 1]
    return default


def is_url(path):
    return bool(re.match(r"^https?://", path, re.I))


def read_source(path):
    if is_url(path):
        import urllib.request
        req = urllib.request.Request(path, headers={"User-Agent": "banner-studio-check", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode("utf-8", errors="replace")
    return open(path, encoding="utf-8", errors="replace").read()


def static_check(path, repo):
    errors, warns = [], []
    html = read_source(path)
    size = len(html.encode("utf-8"))
    if size > 5 * 1024 * 1024:
        warns.append(f"파일이 큼({size/1024/1024:.1f}MB) — 브라우저 저장소(임시 플러그인)에 부담")

    code = html
    if "save-svg" not in code or "pluginMessage" not in code or "postMessage" not in code:
        errors.append("에디터 브리지가 없음: parent.postMessage({pluginMessage:{type:'save-svg', filename, svg}}, '*')")
    if not re.search(r"(window\.)?parent\s*!==?\s*window|window\s*!==?\s*(window\.)?parent|self\s*!==?\s*top|top\s*!==?\s*self", code):
        warns.append("iframe 안인지 확인하는 코드(inFrame = window.parent !== window)가 안 보임")
    if "에디터로 보내기" not in html:
        warns.append("버튼 글자 '에디터로 보내기'가 없음 — 에디터 안에서는 이 글자로 바꿔 주는 게 약속")
    if re.search(r"<input[^>]+type=[\"']?file", html, re.I) and "ImageDrop" not in code:
        warns.append("이미지 입력이 있는데 ImageDrop(웹 이미지 끌어다 놓기)이 연결되지 않음")
    if "document.fonts" not in code:
        warns.append("폰트 자가진단(document.fonts.load/check)이 없음 — 폰트 주소가 틀려도 조용히 넘어간다")
    if re.search(r"https?://(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)", code):
        warns.append("내부망/로컬 주소 호출이 있음 — 다른 PC·GitHub Pages에서는 안 된다")
    if re.search(r"(api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis)", code):
        errors.append("AI 서버 호출이 있음 — 플러그인은 브라우저만으로 돌아야 한다(키 노출)")

    refs = []
    refs += re.findall(r"<script[^>]+src=[\"']([^\"']+)", html, re.I)
    refs += re.findall(r"<link[^>]+href=[\"']([^\"']+)", html, re.I)
    refs += re.findall(r"<img[^>]+src=[\"']([^\"'$]+)", html, re.I)
    refs += re.findall(r"url\(\s*[\"']?([^\"')$`{]+)[\"']?\s*\)", code)
    refs += re.findall(r"fetch\(\s*[\"']([^\"']+)[\"']", code)
    base = os.path.dirname(os.path.abspath(path))
    for r in dict.fromkeys(x.strip() for x in refs):
        if not r or ABS.match(r):
            if r.lower().startswith("http://"):
                warns.append(f"http:// 주소 {r} — GitHub Pages(https)에서 막힌다. https로")
            continue
        if is_url(path):
            continue  # 사이트에 올라간 플러그인: 상대 경로는 사이트 기준으로 풀린다
        if repo:
            if not os.path.exists(os.path.normpath(os.path.join(base, r.split("?")[0].split("#")[0]))):
                errors.append(f"상대 경로 {r} 가 레포에 없음")
        else:
            errors.append(f"상대 경로 {r} — 임시 플러그인(＋ 플러그인)은 blob: 주소로 열려 상대 경로가 깨진다. 절대 https 주소로"
                          " (예: https://kwondohoon1.github.io/banner-studio/plugins/image-drop.js)")
    return errors, warns


HARNESS = """<!doctype html><meta charset=utf-8><body style="margin:0;background:#ccc">
<script>
window.received = [];
window.addEventListener('message', e => { const m = e.data && e.data.pluginMessage; if (m) window.received.push(m); });
const fr = document.createElement('iframe');
fr.style.cssText = 'width:__W__px;height:900px;border:0;background:#fff;display:block';
const MODE = __MODE__;
fr.src = MODE.temp ? URL.createObjectURL(new Blob([MODE.html], {type: 'text/html'})) : MODE.url;
document.body.appendChild(fr);
</script>"""


def run_check(path, repo, width, click, out, online, images=(), fills=()):
    errors, warns, notes = [], [], []
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return [], ["--run 을 건너뜀: Playwright 없음 (pip install playwright && python -m playwright install chromium)"], []

    remote = is_url(path)
    if remote:
        serve_dir, rel, html = os.getcwd(), "", ""
    else:
        path = os.path.abspath(path)
        serve_dir = os.path.dirname(os.path.dirname(path)) if repo else os.path.dirname(path)
        rel = os.path.relpath(path, serve_dir).replace(os.sep, "/")
        html = open(path, encoding="utf-8", errors="replace").read()

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.startswith("/__harness__"):
                mode = {"temp": not (repo or remote), "html": html if not (repo or remote) else "",
                        "url": path if remote else "/" + rel}
                body = HARNESS.replace("__W__", str(width)).replace("__MODE__", json.dumps(mode).replace("</", "<\\/")).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            return super().do_GET()

    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=serve_dir))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    os.makedirs(out, exist_ok=True)
    received = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            page = b.new_page(viewport={"width": width + 40, "height": 940})
            console_err, failed = [], []
            page.on("pageerror", lambda e: console_err.append(str(e)[:200]))
            page.on("console", lambda m: m.type == "error" and console_err.append(m.text[:200]))
            page.on("requestfailed", lambda r: failed.append(r.url[:120]))
            page.on("response", lambda r: r.status >= 400 and failed.append(f"{r.status} {r.url[:120]}"))
            page.goto(f"http://127.0.0.1:{port}/__harness__.html")
            page.wait_for_timeout(1500)
            frame = next((f for f in page.frames if f != page.main_frame), None)
            if frame is None:
                return ["플러그인 iframe이 열리지 않음"], warns, notes
            frame.wait_for_load_state("load")
            page.wait_for_timeout(2500)  # 폰트·이미지 로드, 자가진단 대기

            if images:
                inputs = frame.locator("input[type=file]")
                n_in = inputs.count()
                if n_in == 0:
                    errors.append("--image 를 줬지만 이미지 입력(input type=file)이 없음")
                for k, img in enumerate(images[:n_in]):
                    inputs.nth(k).set_input_files(os.path.abspath(img))
                    page.wait_for_timeout(1500)
            for f in fills:
                sel, _, val = f.partition("=")
                loc = frame.locator(sel)
                if loc.count() == 0:
                    errors.append(f"--fill: '{sel}' 입력칸이 없음")
                    continue
                loc.first.fill(val.replace("\\n", "\n"))
                loc.first.dispatch_event("input")
                loc.first.dispatch_event("change")
            if images or fills:
                page.wait_for_timeout(1200)

            # 플러그인 화면 전체가 캡처되도록 iframe 높이를 내용 높이에 맞춘다
            full_h = frame.evaluate("() => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)")
            full_h = min(int(full_h) + 20, 12000)
            page.evaluate("h => { document.querySelector('iframe').style.height = h + 'px'; }", full_h)
            page.set_viewport_size({"width": width + 40, "height": full_h + 20})
            page.wait_for_timeout(400)

            ov = frame.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if ov > 1:
                errors.append(f"패널 폭 {width}px에서 가로 스크롤이 생김(+{ov}px) — 에디터 오른쪽 패널에서 잘린다")
            body_text = frame.evaluate("() => document.body ? document.body.innerText : ''")
            if "폰트 로드 실패" in body_text:
                errors.append("플러그인이 '폰트 로드 실패'를 띄움 — FONT_CSS 주소를 확인")
            page.screenshot(path=os.path.join(out, "plugin.png"), full_page=True)
            notes.append(f"화면 캡처: {os.path.join(out, 'plugin.png')}")

            btn = frame.get_by_role("button", name=re.compile(re.escape(click)))
            if btn.count() == 0:
                btn = frame.get_by_text(click, exact=False)
            if btn.count() == 0:
                errors.append(f"'{click}' 버튼을 찾지 못함 — iframe 안에서 저장 버튼 글자가 바뀌는지 확인(--click 으로 지정 가능)")
            else:
                btn.first.click()
                for _ in range(40):
                    if page.evaluate("() => window.received.filter(m => m.type === 'save-svg').length"):
                        break
                    page.wait_for_timeout(250)
                page.wait_for_timeout(800)  # 여러 장을 보내는 플러그인
                msgs = page.evaluate("() => window.received")
                svgs = [m for m in msgs if m.get("type") == "save-svg"]
                if not svgs:
                    warns.append("버튼을 눌렀지만 save-svg 가 오지 않음 — 이미지 등 입력이 꼭 필요한 플러그인이면 정상일 수 있다")
                for i, m in enumerate(svgs):
                    name = re.sub(r"[\\/:*?\"<>|]", "_", m.get("filename") or f"out-{i+1}.svg")
                    if not name.lower().endswith(".svg"):
                        name += ".svg"
                    fp = os.path.join(out, f"{i+1:02d}-{name}")
                    open(fp, "w", encoding="utf-8").write(m.get("svg") or "")
                    received.append((i + 1, fp))
                    e2, w2, i2 = check_svg.check(fp, online)
                    notes.append(f"받은 SVG {i+1}: {fp} ({'; '.join(i2)})")
                    errors += [f"[SVG {i+1}] {x}" for x in dict.fromkeys(e2)]
                    warns += [f"[SVG {i+1}] {x}" for x in dict.fromkeys(w2)]
                    if not m.get("filename"):
                        warns.append(f"[SVG {i+1}] filename 이 비었음 — 에디터 페이지 탭 이름이 된다")
            for e in dict.fromkeys(console_err):
                errors.append(f"화면 오류: {e}")
            for f in dict.fromkeys(failed):
                if "favicon" not in f:
                    errors.append(f"불러오지 못한 파일: {f}")
            b.close()
    finally:
        srv.shutdown()
    for n, fp in received:  # 폰트를 넣고 그려 넘침·겹침 확인 + PNG 남기기
        e3, w3, i3 = check_svg.render_check(fp)
        errors += [f"[SVG {n}] {x}" for x in e3]
        warns += [f"[SVG {n}] {x}" for x in w3]
        notes += [f"[SVG {n}] {x}" for x in i3]
    return errors, warns, notes


def main(argv):
    valued = {"--click", "--width", "--out", "--image", "--fill"}
    files = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i > 0 and argv[i - 1] in valued)]
    if not files:
        print(__doc__)
        return 2
    path = files[0]
    repo = "--repo" in argv
    errors, warns = static_check(path, repo)
    notes = []
    if "--run" in argv:
        out = arg(argv, "--out") or (os.path.join(os.getcwd(), "_check") if is_url(path)
                                      else os.path.join(os.path.dirname(os.path.abspath(path)), "_check"))
        images = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == "--image"]
        fills = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == "--fill"]
        e2, w2, notes = run_check(path, repo, int(arg(argv, "--width", "430")), arg(argv, "--click", "에디터로 보내기"),
                                  out, "--online" in argv, images, fills)
        errors += e2
        warns += w2
    kind = "사이트의 플러그인" if is_url(path) else ("레포 등록" if repo else "임시 플러그인")
    print(f"== {path} ({kind} 기준)")
    for m in notes:
        print(f"  · {m}")
    for m in dict.fromkeys(warns):
        print(f"  ⚠ {m}")
    for m in dict.fromkeys(errors):
        print(f"  ✗ {m}")
    print("  → 통과" if not errors else f"  → 오류 {len(set(errors))}개")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
