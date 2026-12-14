---
version: alpha
name: 배너 스튜디오
description: "밝은 베이지 톤 편집기 화면: Pretendard, 머리카락 굵기 테두리, 30px 컨트롤, 포인트는 라임 한 가지."
colors:
  background: "#F5F5F1"
  surface: "#FFFFFF"
  surface-subtle: "#FBFBF8"
  surface-container: "#F0F1EB"
  surface-container-high: "#E7E8E2"
  canvas: "#EEF0E8"
  on-surface: "#171814"
  on-surface-muted: "#777970"
  on-surface-subtle: "#A9ABA2"
  outline: "#DEDFD8"
  outline-strong: "#CFD1C9"
  primary: "#20221D"
  primary-hover: "#34362F"
  on-primary: "#FFFFFF"
  accent: "#DFFF43"
  accent-soft: "#EFFFB7"
  danger: "#D94B4B"
  guide: "#FF2D78"
typography:
  title:
    fontFamily: Pretendard
    fontSize: 14px
    fontWeight: 800
    letterSpacing: -0.02em
  body:
    fontFamily: Pretendard
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: Pretendard
    fontSize: 12.5px
    fontWeight: 600
  label-sm:
    fontFamily: Pretendard
    fontSize: 11px
    fontWeight: 600
  overline:
    fontFamily: Pretendard
    fontSize: 11px
    fontWeight: 700
    letterSpacing: 0.04em
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
spacing:
  xs: 4px
  sm: 6px
  md: 12px
  lg: 16px
  xl: 24px
  control-height: 30px
shadow:
  sm: "0 1px 2px rgba(25,27,22,.06)"
  md: "0 8px 24px rgba(25,27,22,.08)"
  lg: "0 24px 60px rgba(25,27,22,.18)"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    border: "1px solid {colors.outline}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: "{spacing.control-height}"
    padding: 0px 11px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    height: "{spacing.control-height}"
  select:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.outline}"
    rounded: "{rounded.md}"
    height: "{spacing.control-height}"
  input:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.outline}"
    rounded: "{rounded.md}"
    focusRing: "0 0 0 3px rgba(38,40,35,.08)"
  segmented:
    trackColor: "{colors.surface-container}"
    selectedColor: "{colors.surface}"
    rounded: "{rounded.md}"
  toast:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
---

# 배너 스튜디오 디자인 시스템

## 개요

배너 스튜디오는 **작업물이 주인공인 편집기**입니다. 화면 틀은 흰색과 옅은 베이지로 물러나 있고, 색은 캔버스 안의 배너가 씁니다.
기능은 색이 아니라 **명암**으로 구분합니다. 주요 버튼은 거의 검정(#20221D), 나머지는 흰 바탕에 머리카락 굵기 테두리입니다.
브랜드 색은 **라임(#DFFF43)** 하나이며, 제목 배지·선택 표시·선택 핸들에만 씁니다.

형식은 [awesome-design-md](https://github.com/topics/awesome-design-md)의 DESIGN.md를 따랐습니다. 맨 위 YAML이 기준값이고, `index.html`의 `:root` 변수가 이 값을 그대로 씁니다.

## 색

- **Background (#F5F5F1):** 앱 바탕, 상단바(96% 불투명).
- **Surface (#FFFFFF):** 좌우 패널, 버튼, 입력칸.
- **Surface Container (#F0F1EB):** 마우스 올림, 세그먼트 컨트롤 바탕.
- **Canvas (#EEF0E8):** 플러그인 패널 바탕. 캔버스 바둑판은 #E4E6DC/#F1F2EC.
- **On Surface (#171814):** 본문 글자.
- **Muted (#777970) / Subtle (#A9ABA2):** 보조 글자, 안내문.
- **Outline (#DEDFD8) / Outline Strong (#CFD1C9):** 테두리 기본 / 마우스 올림.
- **Accent (#DFFF43) / Accent Soft (#EFFFB7):** 선택 강조. 넓은 면에는 Soft만 씁니다.
- **Danger (#D94B4B):** 삭제, 오류.
- 레이어 태그 색(TEXT 남색·RECT 청록·IMAGE 주황·원 초록)은 종류 구분용이라 그대로 둡니다.

## 글꼴

**Pretendard** 한 가지로 씁니다(없으면 Apple SD Gothic Neo → 맑은 고딕).
- 본문 13px, 버튼·라벨 12.5px/600, 작은 라벨 11px/600.
- 패널 제목은 11px/700에 자간 0.04em (overline).
- 제목 "배너 스튜디오"만 14px/800, 자간 −0.02em.

## 모양

- 컨트롤 높이 **30px**: 버튼·드롭다운·입력칸을 한 줄에 놓아도 키가 맞습니다.
- 모서리: 작은 것 6px, 컨트롤 8px, 패널·메뉴·토스트 12px, 도움말 창 16px.
- 깊이는 그림자보다 **테두리**로 냅니다. 그림자는 떠 있는 것(메뉴, 토스트, 도움말, 캔버스 위 배너)에만 씁니다.

## 컴포넌트

- **버튼:** 흰 바탕 + Outline 테두리. 마우스를 올리면 Surface Container 바탕 + Outline Strong 테두리. 주요/켜짐 상태는 검정 바탕 흰 글자.
- **드롭다운(카테고리·플러그인):** 버튼과 같은 높이·모서리, 오른쪽에 꺾쇠.
- **입력칸:** 포커스 시 테두리 검정 + 3px 옅은 링.
- **세그먼트(정렬 등):** 베이지 트랙 안에서 고른 칸만 흰색으로 떠오릅니다.
- **레이어 목록:** 둥근 행(6px). 선택하면 Accent Soft 바탕에 왼쪽 라임 막대.
- **토스트:** 검정 바탕 흰 글자. 오류는 흰 바탕 빨간 글자.

## 하지 말 것

- 틀(UI)에 라임 외 새 색을 늘리지 않습니다.
- 넓은 면을 순 라임으로 칠하지 않습니다(Accent Soft 사용).
- 플러그인(iframe) 안 디자인은 이 문서가 아니라 각 플러그인이 정합니다.
