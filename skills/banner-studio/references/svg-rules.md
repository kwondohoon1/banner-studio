# 에디터에서 고칠 수 있는 SVG 규칙

플러그인 출력이든, 한 장짜리 배너든 같은 규칙이다. 목표는 사용자가 에디터에서 **글자를 더블클릭해 고치고, 끌어서 옮기고, 폰트·크기·색을 바꾼 뒤 PNG/JPG로 내보내는 것**. 그림처럼 보이기만 하면 실패다.

## 에디터가 다루는 요소

에디터는 SVG 안의 `text` `rect` `image` `ellipse` `circle` `path` `line` `polygon`을 하나씩 '레이어'로 잡는다(`<defs>` 안은 제외, 빈 `<text>`는 제외). `<g>`는 레이어가 아니고 안의 요소가 각각 잡힌다.

- 위치를 옮기면 `text/rect/image`는 `x/y`, 원은 `cx/cy`, `path` 등은 자기 `transform`을 바꾼다. 그래서 **`<g>`에 `scale`/`rotate`를 걸면** 안의 요소를 끌 때 움직임이 어긋난다. 그룹 변환 대신 절대 좌표로 그린다(`translate`만 있는 `<g>`는 괜찮다).
- `<foreignObject>`(HTML 끼워 넣기)는 쓰지 않는다. 고칠 수 없고 PNG 내보내기에서 빠진다.
- 글자를 `path`로 바꾸거나(아웃라인), 배너 전체를 PNG 한 장으로 구워 `<image>`로 넣으면 고칠 수 없다. 사진·일러스트만 이미지로.

## 루트

```html
<svg xmlns="http://www.w3.org/2000/svg" width="860" height="500" viewBox="0 0 860 500">
  <style>/* 이 배너에 쓴 @font-face 전부 */</style>
  …
</svg>
```
- `width`/`height`는 px 숫자, `viewBox`는 `0 0 W H`로 같게. 내보내기 크기가 이 값이다.
- 맨 아래에 배경 `<rect width=W height=H>`를 깐다(투명 배경이 필요한 배너만 예외).

## 글자

```html
<text x="60" y="170" font-family="Gmarket Sans, sans-serif" font-size="56" font-weight="700" fill="#ffffff">12월 특가 기획전</text>
```
- **줄마다 `<text>` 하나.** 한 `<text>`에 여러 줄을 넣고 싶으면 `<tspan x=… dy=…>` 줄 구조도 에디터가 읽지만, 줄마다 나누는 편이 옮기기·고치기 쉽다.
- `font-family` `font-size`(px 숫자) `font-weight` `fill`을 요소에 직접 적는다. 에디터 속성 패널이 이 값을 읽고 바꾼다. CSS 클래스로 주면 패널에 안 잡힌다.
- 가로 정렬은 `text-anchor`(`start`/`middle`/`end`), 세로 가운데는 `dominant-baseline="central"`(버튼·배지 글자). 가운데 정렬 글자는 고쳐도 가운데에 남는다.
- 한 줄 안에서 일부만 색을 바꾸려면 `<tspan fill="…">` — 에디터도 부분 색을 이렇게 다룬다.
- `textLength`·`lengthAdjust`로 폭을 맞추지 않는다. 문구를 고치면 글자가 늘어나거나 찌그러진다. 폭이 넘치면 **글자 크기를 줄여서** 맞춘다(캔버스 `measureText`, 템플릿의 `fitSize`).
- `letter-spacing`(자간) 속성은 에디터가 그대로 보존하지만 속성 패널에서 바꿀 수는 없다. 쓰면 폭을 잴 때 `(글자 수 − 1) × 자간`을 더한다. 영문 머리 문구(`NEW RELEASE` 등)에만 쓰는 정도가 무난하다.
- `&` `<` `>` `"`는 이스케이프(`&amp;` 등). 사용자가 입력한 문구는 반드시 거친다.
- 폭 계산은 **폰트가 로드된 뒤에** 해야 맞는다. `document.fonts.load()` 후 다시 그린다.

## 도형·색

- `rect`(둥근 모서리 `rx`), `ellipse`, `circle`, `path`, `polygon`, `line`.
- 그라데이션·패턴·클립은 `<defs>`에 두고 `fill="url(#id)"`로. id는 배너마다 겹치지 않게(여러 장을 한 에디터에 열어도 섞이지 않도록 접두어를 붙이면 안전).
- 투명도는 `opacity`/`fill-opacity`. 그림자는 `<filter>`보다 반투명 도형이 가볍고 PNG 결과가 안정적이다.

## 이미지

```html
<image x="520" y="60" width="300" height="380" preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,…"/>
```
- **반드시 data URI.** `blob:`·외부 주소·상대 경로는 에디터·PNG 내보내기·다른 PC에서 깨진다.
- 자리 맞춤은 `preserveAspectRatio`: 통째로 보이기 `xMidYMid meet`, 꽉 채우고 자르기 `xMidYMid slice`.
- 로고·아이콘은 가능하면 `path`로 그리면 색을 에디터에서 바꿀 수 있다.

## 폰트를 SVG에 실어 보내기

루트 바로 아래 `<style>`에 이 배너가 쓴 `@font-face`를 **절대 https 주소**로 넣는다. 에디터가 SVG를 열 때 이걸 읽어 폰트를 등록하므로 화면·PNG 내보내기가 같아진다. 빠뜨리면 화면에서는 멀쩡해 보여도 **PNG로 구울 때 다른 폰트로 바뀐다**(래스터화는 격리 문서라 바깥 폰트를 못 쓴다). 주소가 틀리면 에디터가 빨간 알림을 띄운다. 폰트 고르기는 `fonts.md`.

## 한 장짜리 배너 SVG를 바로 만들 때

플러그인 없이 SVG 파일만 만들어 주는 경우에도 위 규칙 그대로. 만든 뒤:
```bash
python <스킬>/scripts/check_svg.py banner.svg --online --render   # <스킬> = SKILL.md 가 있는 폴더
```
사용자에게는 "배너 스튜디오(https://kwondohoon1.github.io/banner-studio/) → `SVG 열기` 또는 캔버스에 파일을 끌어다 놓기"라고 알려 준다.
