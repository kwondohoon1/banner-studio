# 플러그인 계약 · 에디터 연결 · 등록

목차: 1. 에디터가 플러그인을 여는 방식 · 2. 메시지 약속 · 3. 이미지 넣기 · 4. 정식 등록 · 5. 로컬에서 확인 · 6. 기존 플러그인 고칠 때

## 1. 에디터가 플러그인을 여는 방식

에디터(`index.html`) 오른쪽 패널에 플러그인을 **iframe**으로 띄운다. 패널 폭은 대략 430px(화면이 넓어도 이 정도)이라, 플러그인 화면은 이 폭에서 가로 스크롤 없이 보여야 한다.

| 방식 | iframe 주소 | 상대 경로(`image-drop.js`, `../fonts/…`) |
|---|---|---|
| 정식 등록 (`plugins.json`) | `plugins/<id>.html` (같은 사이트) | 동작함 |
| 임시 플러그인 (상단 `＋ 플러그인` → HTML 파일 선택) | `blob:https://…` (파일 내용을 브라우저 저장소(IndexedDB)에 넣고 blob으로 엶) | **깨짐** → 절대 https 주소만 |

임시 플러그인은 그 브라우저에만 저장되고, 열었을 때 드롭다운 옆 `✕ 임시 플러그인 제거`로 지운다.
처음부터 절대 주소로 만들면 두 방식 모두에서 그대로 돈다. 그래서 새 플러그인은 절대 주소로 만든다.

자주 쓰는 절대 주소:
- 이미지 끌어다 놓기 헬퍼: `https://kwondohoon1.github.io/banner-studio/plugins/image-drop.js`
- 레포 폰트: `https://cdn.jsdelivr.net/gh/kwondohoon1/banner-studio@main/fonts/<파일>.woff2`
- UI 폰트(Pretendard CSS): `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css`

## 2. 메시지 약속

플러그인 ↔ 에디터는 `postMessage` 하나로만 이어진다. 그래서 서로 독립적으로 고칠 수 있다.

### 플러그인 → 에디터: 결과 보내기 (필수)

```js
const inFrame = window.parent !== window;
function outputSVG(filename, svg) {
  if (inFrame) parent.postMessage({ pluginMessage: { type: "save-svg", filename, svg } }, "*");
  else { /* 단독으로 열었을 때는 .svg 다운로드 */ }
}
saveBtn.textContent = inFrame ? "에디터로 보내기" : "SVG 다운로드";
```

- 받을 때마다 에디터에 **새 페이지 탭**이 생기고 탭 이름 = `filename`에서 확장자를 뺀 것. 기존 작업은 그대로 남는다.
- **여러 장**(PC/모바일 세트, 10종 세트 등)은 장마다 `save-svg`를 한 번씩 보낸다. 파일명은 장마다 다르게.
- `svg`는 SVG 문자열 전체(`<svg …>…</svg>`). 규칙은 `svg-rules.md`.

### 에디터 → 플러그인: 결과 알림 (선택)

에디터는 받은 뒤 `{pluginMessage:{type:'toast', message}}`(성공) 또는 `{type:'error', message}`(실패)를 돌려준다. 상태줄에 띄우면 사용자가 보냈는지 안다.

```js
window.addEventListener("message", e => {
  const m = e.data && e.data.pluginMessage;
  if (m && (m.type === "toast" || m.type === "error")) setStatus(m.message, m.type === "error");
});
```

### 에디터에서 고친 결과 돌려받기 (고급, 선택)

플러그인이 결과를 ZIP 등으로 한꺼번에 저장할 때, 사용자가 에디터에서 손본 페이지를 반영하고 싶으면:

```js
const requestId = String(Date.now());
parent.postMessage({ pluginMessage: { type: "request-edits", requestId } }, "*");
// 에디터 응답: {type:'edits-ack', requestId} 를 먼저, 이어서 {type:'edits', requestId, items:[{filename, svg, width, height}]}
// items = 이 플러그인이 보낸 페이지 중 사용자가 실제로 고친 것만(파일명 기준, 폰트 임베드된 SVG)
```
`edits-ack`가 1.5초 안에 안 오면(단독 실행·구버전 에디터) 기다리지 말고 플러그인 결과만 저장한다. 실제 사용 예: `plugins/gmarket-event.html`.

## 3. 이미지 넣기

- 입력은 `<input type="file" accept="image/*">` + 클릭할 상자(`<label for=…>`).
- **웹페이지 이미지 끌어다 놓기는 필수 기능**(다나와·스마트스토어 제품 사진을 바로 끌어다 쓰는 게 주 사용법). `image-drop.js`가 파일이든 웹 이미지 주소든 `File`로 만들어 그 input에 넣고 `change`를 일으켜 주므로, 플러그인은 평소 파일 처리 코드만 있으면 된다.
  ```html
  <script src="https://kwondohoon1.github.io/banner-studio/plugins/image-drop.js"></script>
  <script>window.addEventListener("load", () => ImageDrop.wire("imgFile", ["#preview"], setStatus));</script>
  ```
  `wire(inputId, 추가로 드롭받을 셀렉터들, 상태콜백)` — `label[for=inputId]`는 자동으로 드롭 영역이 된다. CORS로 막힌 이미지는 헬퍼가 `images.weserv.nl` 프록시로 받아 온다.
- 출력 SVG에는 `FileReader.readAsDataURL`로 읽은 **data URI**를 그대로 `<image href>`에 넣는다. 화질을 위해 캔버스로 다시 굽지 말고 원본 바이트를 쓰고, 위치·크기는 `x/y/width/height` + `preserveAspectRatio`로 맞춘다. 배경 제거처럼 픽셀을 바꿔야 할 때만 캔버스를 거쳐 PNG data URI로.
- 사진이 아주 크면(수천 px·수 MB) SVG와 브라우저 저장소가 무거워진다. 배너 크기의 2배 정도(긴 변 2000px 등)로 줄이는 선택지를 주면 좋다.

### 흰 배경 제품 사진 (다나와 사진은 거의 다 이렇다)

어두운·색 배경 배너에 흰 배경 사진을 그대로 얹으면 흰 네모가 뜬다. 배너 바탕이 흰색이 아니면 **'흰 배경 지우기' 체크박스(기본 켬)**를 두고, 켜져 있으면 캔버스로 가장자리에서 이어진 흰색만 투명하게 만든 뒤 남은 여백을 잘라 PNG data URI로 쓴다. 제품 안쪽 흰색은 남고, 흰색 제품이 같이 지워지면 사용자가 끄면 된다. 여백을 잘라야 제품이 자리를 꽉 채우고 그림자·받침이 제품 바로 아래에 붙는다.

```js
/* 가장자리에서 이어진 흰색만 투명하게. 가장자리의 60% 이상이 흰색일 때만 동작(사진 배경이면 건드리지 않음). */
function cutWhite(ctx, w, h) {
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  const isWhite = p => { const i = p * 4; return d[i + 3] > 200 && d[i] >= 236 && d[i + 1] >= 236 && d[i + 2] >= 236; };
  let edge = 0, white = 0;
  for (let x = 0; x < w; x++) { edge += 2; white += isWhite(x) + isWhite((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { edge += 2; white += isWhite(y * w) + isWhite(y * w + w - 1); }
  if (white / edge < 0.6) return false;
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h); let sp = 0;
  const push = p => { if (!seen[p] && isWhite(p)) { seen[p] = 1; stack[sp++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) { const p = stack[--sp], x = p % w; d[p * 4 + 3] = 0;
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < w * (h - 1)) push(p + w); }
  for (let p = 0; p < w * h; p++) {            // 경계의 밝은 픽셀은 밝을수록 투명하게(흰 테두리 번짐 방지)
    if (seen[p]) continue; const x = p % w;
    if (!((x > 0 && seen[p - 1]) || (x < w - 1 && seen[p + 1]) || (p >= w && seen[p - w]) || (p < w * (h - 1) && seen[p + w]))) continue;
    const i = p * 4, m = Math.min(d[i], d[i + 1], d[i + 2]);
    if (m > 170) d[i + 3] = Math.round(d[i + 3] * Math.min(1, (255 - m) / 85));
  }
  ctx.putImageData(id, 0, 0); return true;
}
/* 투명한 가장자리 잘라 내기 → 새 캔버스 */
function trimAlpha(c) {
  const w = c.width, h = c.height, d = c.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(w - 1, x1 + 4); y1 = Math.min(h - 1, y1 + 4);
  const t = document.createElement("canvas"); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1;
  t.getContext("2d").drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height); return t;
}
// 사용: 캔버스에 그린 뒤 if (cutWhite(ctx, w, h)) c = trimAlpha(c);  → c.toDataURL("image/png")
// 지우기도 줄이기도 안 했으면 캔버스를 거치지 말고 원본 data URI를 그대로 쓴다(화질).
```

## 4. 정식 등록 (레포 `kwondohoon1/banner-studio`)

1. 파일: `plugins/<id>.html` (id = 영문 소문자-하이픈)
2. `plugins/plugins.json` 배열에 한 줄:
   ```json
   {"id": "my-banner", "title": "내배너", "description": "무엇을 몇 장 만드는지 한 줄", "file": "plugins/my-banner.html", "category": ["공통"]}
   ```
   - `category`(배열, 여러 개 가능)를 빼면 카테고리 드롭다운의 '전체'에만 보인다. 칸: `모니터` `데스크탑` `주변기기` `컴포넌트` `에이서` `공통`. 칸 목록은 `index.html`의 `PLUGIN_CATS`.
   - `title`은 드롭다운에 보이는 이름이라 짧게(한글 2~6자 정도).
3. 레포 안이라 `image-drop.js`, `../fonts/…` 상대 경로도 동작하지만, 절대 주소 그대로 둬도 된다.
4. 커밋에는 그 플러그인 파일과 `plugins.json`만. 다른 플러그인·에디터·회사 엑셀 같은 데이터 파일은 넣지 않는다. 레포의 `.claude/`(개인 설정)도 커밋하지 않는다.
5. main에 푸시하면 GitHub Pages가 1~2분 뒤 반영(사용자는 Ctrl+F5).

## 5. 로컬에서 확인

- 플러그인 단독: 파일을 브라우저로 바로 열어도 된다(그때 버튼은 'SVG 다운로드').
- 에디터와 같이: 레포 폴더에서 `python -m http.server 8000` → `http://localhost:8000/` (`file://`에선 `plugins.json`을 못 읽는다). 캐시 때문에 옛 파일이 보이면 주소에 `?v=2`.
- 자동 검사: `scripts/check_plugin.py <파일> [--repo] --run` (SKILL.md의 '검사' 참고).

## 6. 기존 플러그인 고칠 때

- 요청받은 부분만 바꾼다. 문구(용어)·색·선 굵기·간격 같은 서식을 "김에" 바꾸지 않는다 — 요청 밖 변경은 사용자가 바로 알아채고 싫어한다.
- 화면(UI)만 고치는 일이면 **출력 SVG를 만드는 코드는 한 글자도 바꾸지 않는다.** 일부 플러그인(`gmarket-event`, `launch-v2`, `photo-review-v2`)은 `<script>` 안 문자열에 **출력용 `<style>`**이 있어서, `<style>`을 일괄 치환하면 배너 결과까지 바뀐다. UI 스타일은 `<script>` 밖의 `<style>` 블록과 `<body>`의 `style=""`만.
- 결과물이 바뀌면 안 되는 수정이면, 수정 전/후로 같은 입력을 넣어 받은 SVG를 비교한다(`check_plugin.py --run --out 폴더`로 각각 받아 diff).
- 에디터 본체(`index.html`)는 사용자가 에디터 기능을 요청할 때만 고친다. 에디터 `html/body`에 `font-size`·`letter-spacing`을 걸면 캔버스 안 SVG 글자에 상속돼 화면과 저장본이 달라진다.
