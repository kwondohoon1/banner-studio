#!/usr/bin/env python3
"""배너 스튜디오에 지금 등록된 플러그인 목록을 보여 준다(새로 만들기 전에 있는 것부터 찾기).

사용:
  python list_plugins.py                 # 전체 목록
  python list_plugins.py 출시 모니터       # 낱말이 이름·설명·카테고리에 많이 걸리는 순으로 정렬
  python list_plugins.py --json          # 기계용

목록은 사이트(GitHub Pages)의 plugins/plugins.json 을 받아 온다 → 안 되면 jsDelivr → 그래도 안 되면
지금 폴더나 상위 폴더의 plugins/plugins.json(레포 안에서 실행할 때). 표준 라이브러리만 쓴다.
낱말 점수는 참고용이다 — 최종 판단은 설명을 읽고 한다.
"""
import json
import os
import sys
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SITE = "https://kwondohoon1.github.io/banner-studio/"
SOURCES = [
    SITE + "plugins/plugins.json",
    "https://cdn.jsdelivr.net/gh/kwondohoon1/banner-studio@main/plugins/plugins.json",
]


def load():
    for url in SOURCES:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "banner-studio-skill", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.loads(r.read().decode("utf-8")), url
        except Exception:
            continue
    d = os.getcwd()
    for _ in range(6):
        p = os.path.join(d, "plugins", "plugins.json")
        if os.path.exists(p):
            return json.load(open(p, encoding="utf-8")), p
        d = os.path.dirname(d)
    return None, None


def main(argv):
    as_json = "--json" in argv
    words = [w.lower() for w in argv if not w.startswith("--")]
    plugins, src = load()
    if plugins is None:
        print("플러그인 목록을 받지 못했다(인터넷 연결 확인). 사이트 상단 카테고리·플러그인 드롭다운에서 직접 볼 수 있다: " + SITE)
        return 1

    def score(p):
        hay = " ".join([p.get("title", ""), p.get("description", ""), " ".join(p.get("category", [])), p.get("id", "")]).lower()
        return sum(hay.count(w) for w in words)

    rows = sorted(plugins, key=lambda p: -score(p)) if words else plugins
    if as_json:
        print(json.dumps([dict(p, score=score(p)) if words else p for p in rows], ensure_ascii=False, indent=1))
        return 0
    print(f"플러그인 {len(plugins)}개 (출처: {src})")
    print(f"열기: {SITE} → 상단 카테고리 드롭다운 → 플러그인 드롭다운에서 이름 선택\n")
    for p in rows:
        s = score(p) if words else None
        mark = f"[{s}] " if words else ""
        cats = "·".join(p.get("category", [])) or "카테고리 없음(전체에만 보임)"
        print(f"{mark}{p.get('title')}  ({cats})  id={p.get('id')}")
        print(f"    {p.get('description', '')}")
        print(f"    파일: {SITE}{p.get('file', '')}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
