# 폰트

## 두 종류를 구분한다

- **플러그인 화면(UI)** = Pretendard 고정. 도구끼리 생김새가 같아야 한다.
- **배너 안 글자** = 그 배너 성격에 맞게 고른다. 배너 제목까지 Pretendard로 쓰면 모든 배너가 똑같아 보인다(스펙표·정보형 배너만 예외).

조합: 제목과 본문에 서로 다른 폰트, 또는 굵기 차 300 이상. 한 배너에 2종까지. 상업적 사용 가능한 폰트만.

## 주소를 지어내지 않는다 (가장 흔한 실패)

눈누 폰트 주소는 `projectnoonnu/2404@1.0`처럼 월별 저장소라 기억으로 맞힐 수 없다. 틀린 주소는 조용히 기본 폰트로 보이다가 나중에 들킨다.
- 웹을 볼 수 있으면 눈누(https://noonnu.cc/) 폰트 페이지의 **'웹폰트로 사용'** 코드를 확인해 그대로 쓴다.
- 볼 수 없으면 아래 **확인된 폰트**에서 고른다.
- 어느 쪽이든 만든 뒤 `scripts/check_svg.py --online`(또는 `check_plugin.py --run --online`)으로 주소가 실제 폰트 파일을 주는지 확인한다.

## 확인된 폰트 ① 레포 폰트

주소: `https://cdn.jsdelivr.net/gh/kwondohoon1/banner-studio@main/fonts/<파일>`

| font-family | 성격 | 굵기: 파일 |
|---|---|---|
| `Gmarket Sans` | 굵고 상업적 — 특가·가격 강조 | 300 `GmarketSansLight.woff2` · 500 `GmarketSansMedium.woff2` · 700 `GmarketSansBold.woff2` |
| `S-Core Dream` | 얇고 정제 — 프리미엄·미니멀 | 400 `SCDream4.woff2` · 600 `SCDream6.woff2` · 800 `SCDream8.woff2` |
| `NanumSquareNeo` | 각지고 힘 있음 — 게이밍·스펙 | 400 `NanumSquareNeo-Rg.woff2` · 700 `NanumSquareNeo-Bd.woff2` · 800 `NanumSquareNeo-Eb.woff2` |
| `NanumSquare` | 반듯한 고딕 — 안내·정보 | 400 `NanumSquareR.woff2` · 700 `NanumSquareB.woff2` · 800 `NanumSquareEB.woff2` |
| `NanumSquareRound` | 둥글고 친근 — 이벤트·안내 | 400 `NanumSquareRoundR.woff2` · 700 `NanumSquareRoundB.woff2` |
| `NanumBarunGothic` | 깔끔한 본문 | 400 `NanumBarunGothic.woff2` · 700 `NanumBarunGothicBold.woff2` |
| `NanumGothicEco` | 무난한 본문 | 400 `NanumGothicEco.woff2` · 700 `NanumGothicEcoBold.woff2` |
| `NanumMyeongjoEco` | 명조 — 감성·브랜드 | 400 `NanumMyeongjoEco.woff2` · 700 `NanumMyeongjoEcoBold.woff2` |
| `Nanum Brush` | 붓글씨 | 400 `NanumBrush.woff2` |
| `NanumBarunpen` | 손글씨 펜 | 400 `NanumBarunpenR.woff2` · 700 `NanumBarunpenB.woff2` |
| `DungGeunMo` | 픽셀·도트 — Y2K·레트로 | 400 `DungGeunMo.woff2` |
| `DNF Bit Bit v2` | 굵은 픽셀 — 게임 | 400 `DNFBitBitv2.woff2` |
| `Montserrat` | 영문 굵은 라벨 | 700 `Montserrat-Bold.woff2` |
| `Oswald` | 영문 좁고 굵음(띠·라벨) | 700 `Oswald-Bold.woff2` |
| `D2Coding` | 고정폭(코드·숫자 정렬) | 400 `D2Coding.woff2` |

`SDGdGothic00`은 한글이 169자뿐인 부분 폰트라 아무 문구에나 쓰면 없는 글자가 다른 폰트로 섞인다. 쓰지 않는다.

## 확인된 폰트 ② 눈누 (실제 주소 확인됨, 굵기 1개)

굵기가 하나뿐인 폰트는 `font-weight:100 900`으로 선언해야 굵게(700 등) 써도 브라우저가 가짜 볼드로 뭉개지 않는다.

| font-family | 성격 | 주소 |
|---|---|---|
| `ChosunCentennial` | 조선100년체 — 새해·전통 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2206-02@1.0/ChosunCentennial.woff2` |
| `KakaoBigSans-ExtraBold` | 카카오 빅산스 — 굵고 큼 | `https://cdn.jsdelivr.net/gh/projectnoonnu/2503@1.0/KakaoBigSans-ExtraBold.woff2` |
| `HancomMalangMalang-Bold` | 한컴 말랑말랑 — 봄·귀여움 | `https://cdn.jsdelivr.net/gh/projectnoonnu/2406-1@1.0/HancomMalangMalang-Bold.woff2` |
| `MangoDdobak-B` | 망고또박 — 손글씨 느낌 | `https://cdn.jsdelivr.net/gh/projectnoonnu/2405-3@1.1/MangoDdobak-B.woff2` |
| `Cafe24Ssurround` | 카페24 써라운드 — 둥근 굵은 제목 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2105_2@1.1/Cafe24Ssurround.woff` |
| `WavvePADO` | 웨이브 파도체 — 여름 | `https://cdn.jsdelivr.net/gh/projectnoonnu/2404@1.0/WavvePADO-Regular.woff2` |
| `yg-jalnan` | 여기어때 잘난체 — 굵은 광고 제목 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_four@1.2/JalnanOTF00.woff` |
| `ONE-Mobile-POP` | 원스토어 모바일 POP — 팝·발랄 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2105_2@1.1/ONE-Mobile-POP.woff` |
| `BookkMyungjo-Bd` | 부크크 명조 — 추석·격식 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2302@1.1/BookkMyungjo-Bd.woff2` |
| `HSGaeulsenggak` | HS가을생각체 — 가을·감성 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_one@1.0/HSGaeulsenggak.woff` |
| `Paperlogy-9Black` | 페이퍼로지 블랙 — 강한 제목 | `https://cdn.jsdelivr.net/gh/projectnoonnu/2408-3@1.0/Paperlogy-9Black.woff2` |
| `BMJUA` | 배민 주아체 — 친근·크리스마스 | `https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_one@1.0/BMJUA.woff` |

Pretendard(본문·정보형): `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-<굵기>.woff2` (굵기: `Thin` `ExtraLight` `Light` `Regular` `Medium` `SemiBold` `Bold` `ExtraBold` `Black`).

## 넣는 법 — 한 곳에서 관리해 두 곳에 넣기

```js
const FONT_TITLE = "Gmarket Sans";
const FONT_BODY = "Pretendard";
const FONT_CSS =
  "@font-face{font-family:'Gmarket Sans';font-weight:700;font-display:swap;src:url(https://cdn.jsdelivr.net/gh/kwondohoon1/banner-studio@main/fonts/GmarketSansBold.woff2) format('woff2')}" +
  "@font-face{font-family:'Pretendard';font-weight:500;font-display:swap;src:url(https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Medium.woff2) format('woff2')}";
document.head.insertAdjacentHTML("beforeend", "<style>" + FONT_CSS + "</style>");  // ① 도구 화면 미리보기용
// ② 출력 SVG: `<svg …><style>${FONT_CSS}</style>…`  → 에디터가 흡수해 PNG까지 같은 폰트
```
`.woff` 파일이면 `format('woff')`.

## 폰트 자가진단 (플러그인에 꼭 넣기)

```js
const FONT_USED = [[FONT_TITLE, 700], [FONT_BODY, 500]];   // 배너에서 실제로 쓰는 [폰트, 굵기]
async function checkFonts() {
  for (const [f, w] of FONT_USED) { try { await document.fonts.load(`${w} 40px "${f}"`, "가나다Ag"); } catch (e) {} }
  const bad = [...new Set(FONT_USED.filter(([f, w]) => !document.fonts.check(`${w} 40px "${f}"`, "가")).map(([f]) => f))];
  if (bad.length) setStatus("⚠ 폰트 로드 실패: " + bad.join(", ") + " — FONT_CSS 주소를 확인하세요", true);
  render();   // 폰트가 들어온 뒤 글자 폭을 다시 재서 그린다
}
window.addEventListener("load", checkFonts);
```
굵기가 여러 개인 폰트(S-Core Dream 400/600 등)는 **쓰는 굵기마다** 불러야 한다. 하나만 불러 두면 나머지 굵기는 폭을 잴 때 아직 없어서 글자 크기 맞추기가 어긋난다.

## 폰트를 에디터에 상시 등록 (정식 등록 때만, 선택)

플러그인은 등록 없이도 동작한다. 사용자가 그 폰트를 다른 배너에서도 쓰고 싶다고 하면:
1. woff2를 레포 `fonts/`에 복사(또는 CDN 주소 그대로)
2. `fonts/fonts.json`의 `fonts` 배열에 한 항목: `{"family": "…", "note": "어디에 쓰는지", "source": "https://noonnu.cc/", "faces": [{"weight": 700, "file": "X.woff2"}]}` (`file` 대신 `"url": "https://…"`도 가능)

등록하면 에디터 폰트 드롭다운과 PNG 내보내기 임베드에 자동 반영된다. `fonts/local-fonts.css`와 에디터의 `EMBED_FONTS`는 기존 폰트 전용이라 건드리지 않는다.
