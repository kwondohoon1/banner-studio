# 재고구성 플러그인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 재고 엑셀 + CPU 선택 → 호환·세대 맞는 부품 자동 구성, 가능 대수, 데스크탑부품 디자인 이미지.

**Architecture:** 다나와 크롤러가 목록 응답의 사진 주소·스펙 요약을 `data/catalog/<slug>.csv` 로 저장하고, 배너 스튜디오 플러그인이 그 CSV와 엑셀을 읽어 DOM 없는 엔진(`stock-build-engine.js`)으로 판정·선택·계산한 뒤 SVG를 그린다. 설계: `docs/superpowers/specs/2026-12-17-stock-build-design.md`.

**Tech Stack:** Python 3.12(크롤러, unittest), 브라우저 JS(SheetJS 0.18.5 CDN), Node 내장 `node:test`.

---

## 파일 지도

| 파일 | 할 일 |
|---|---|
| `danawa-monitor-crawler/danawa_crawler/core.py` | `Product` 에 `image_url`·`spec`·`image_from_parent` 추가, `products_from_list_page` 가 채움, `main()` 끝에서 `write_catalog` 호출 |
| `danawa-monitor-crawler/danawa_crawler/catalog.py` (새) | `write_catalog(output_dir, products_by_category, collected_date)` 병합 저장, `fill_variant_images(session, catalog_dir, limit)` |
| `danawa-monitor-crawler/scripts/fill_catalog_variant_images.py` (새) | 색상 옵션 사진 채우기 실행기 |
| `danawa-monitor-crawler/tests/test_catalog.py` (새) | 목록→Product 사진·스펙, 병합 저장, 색상 대상 고르기 |
| `danawa-monitor-crawler/.github/workflows/update-extra-prices.yml` | 사진 채우기 단계, `data/catalog` 커밋 |
| `danawa-monitor-crawler/scripts/run_hourly_component_prices.py` | gpu·ram·ssd 카탈로그 커밋 경로 |
| `banner-studio/plugins/stock-build-engine.js` (새) | 엔진 전부 (UMD: `window.StockBuild` / `module.exports`) |
| `banner-studio/tests/stock-build-engine.test.js` (새) | 엔진 테스트 |
| `banner-studio/plugins/stock-build.html` (새) | 화면·엑셀·카탈로그·사진·SVG·저장 |
| `banner-studio/plugins/plugins.json` | `stock-build` 등록(category 데스크탑) |

## 엔진 공개 함수 (이름 고정)

```js
StockBuild = {
  parseCSV(text) -> string[][],
  loadWorkbook({stock, usage, mapping}) -> {groups: Group[], stats},   // 시트 행 배열(header:1)
  attachCatalog(groups, catalogs /* {cpu:[row], motherboard:[...], ...} */) -> matchedCount,
  deriveSpecs(groups),                     // group.spec 채움 (catalog 매칭 후 호출)
  compatible(type, group, build, opts) -> {ok:boolean, reasons:string[], unknown:boolean},
  autoBuild(cpuGroup, groups, locked /* {type: Group|'none'} */, opts) -> {build, failedType|null},
  countUnits(build, opts) -> {units, limit: {type, group}|null},
  needOf(type, group, opts) -> number,
  displayName(type, group, opts) -> string,
  makeTitle(build, opts) -> string,
  rankKey(group) -> array,
  search(groups, type, query) -> Group[],
  DEFAULT_OPTS: {gen:'strict', color:true, ramGB:32, ssdGB:1000, gpuTier:true},
}
// Group: {key, type, codes:[{code,name,stock,sales}], name, stock, sales, chip, danawa:{code,name,image,spec,fromParent}|null, spec:{...}}
// type ∈ 'cpu','cooler','mb','ram','gpu','ssd','case','psu'
```

### Task 1: 크롤러 — 목록에서 사진·스펙 잡기
- [ ] `tests/test_catalog.py` 에 `products_from_list_page` 테스트: 묶음 없는 상품(image.url 쿼리 제거, description.pc.raw → spec), 기본 옵션 묶음(부모 사진, from_parent False), 다른 색 묶음(부모 사진, from_parent True).
- [ ] `python -m unittest tests.test_catalog` 실패 확인.
- [ ] `Product` 에 기본값 필드 3개 추가, `products_from_list_page.add()` 에 image/spec/from_parent 인자.
- [ ] 테스트 통과, 전체 `python -m unittest discover -s tests` 통과.

### Task 2: 크롤러 — 카탈로그 병합 저장
- [ ] 테스트: 기존 파일의 행은 남고(last_seen 유지), 새 행은 추가, 같은 코드는 사진·스펙·이름 갱신, `variant_image_url` 은 보존. 열: `product_code,product_name,image_url,image_from_parent,variant_image_url,spec,last_seen`.
- [ ] `catalog.write_catalog` 구현, `core.main()` 의 `write_history` 뒤에서 `add_delivery` 가 아니면 호출(예외는 경고만 찍고 삼킴 — 가격 수집을 막지 않는다).
- [ ] 테스트 통과.

### Task 3: 크롤러 — 색상 옵션 사진 + 워크플로
- [ ] 테스트: `variant_targets(rows)` 는 `image_from_parent=1` 이고 `variant_image_url` 이 비었고 이름 끝 괄호가 색(블랙·화이트·실버·그레이·핑크·블루·레드·BLACK·WHITE …)인 행만 고른다.
- [ ] `fill_variant_images(session, catalog_dir, limit)`: 상품 페이지 og:image(쿼리 제거)를 `variant_image_url` 에 저장, 실패는 비워 둠. 스크립트 `scripts/fill_catalog_variant_images.py --limit 200`.
- [ ] `update-extra-prices.yml`: 수집 뒤 `continue-on-error: true` 단계로 스크립트 실행, 커밋 경로에 `data/catalog/${category}.csv`. 
- [ ] `run_hourly_component_prices.py` 커밋 경로에 `data/catalog/{gpu,ram,ssd}.csv`.
- [ ] 전체 테스트 통과 → 커밋·푸시 → `gh workflow run update-extra-prices.yml -f category=all`.

### Task 4: 엔진 — CSV·토큰·분류·묶기
- [ ] 테스트: `parseCSV` 따옴표·쉼표·줄바꿈; 분류(품목매핑 우선, 코드 앞자리, 노트북 램·팬·브라켓 제외, WN99 이름 규칙); 묶기(9800X3D 멀티팩+벌크 → 한 묶음, `GIGABYTE B650M K 제이씨현`+`피씨디렉트` → 한 묶음, `D6 MESH (블랙)` vs `(화이트)` → 두 묶음, `PNY CS2241 ... 1TB` + `SSD PNY CS2241 ... 1TB(수입)` → 한 묶음); 창고 100만; 판매량 = 데탑+컴포 합계(머리글로 열 찾기).
- [ ] 구현(데스크탑썸네일 `tools/matcher.mjs` 의 normalize/tokenize/NOISE/cleanDanawaName/cleanErpName/parseCapacity 를 옮겨 씀).
- [ ] `node --test tests/` 통과.

### Task 5: 엔진 — 다나와 매칭·스펙 해석
- [ ] 테스트: CPU 모델 매칭(정품 우선), 앵커·잉여 게이트(비슷한 다른 제품 거부), 스펙 해석 — 보드 `AMD(소켓AM5) / AMD B850 / DDR5 / ... / M-ATX` → {socket:'AM5', chipset:'B850', gen:'800a', ddr:'DDR5', form:'M-ATX'}, 이름만으로 `ASUS PRIME H610M-CS D4` → DDR4·M-ATX, 케이스 요약 → boards·gpuMax·coolerMax·psu, 쿨러 요약 → sockets·tdp·height·kind, 수랭 `라디에이터: 3열` → aio 360, 그래픽카드 `600W 이상 / 가로(길이): 227mm` → psuW·length, 점수표, CPU 플랫폼·급·내장그래픽(14400F 없음, 7500F 없음, 5600 없음, 9800X3D 있음), 램 `(16GB*2)` → stick16·perUnit2.
- [ ] 구현, 테스트 통과.

### Task 6: 엔진 — 호환 규칙
- [ ] 테스트: 9800X3D+B850 OK / +B650 strict 거부·adjacent OK / 14400F+H610 strict 거부·adjacent OK / 3400G+A520 거부 / 7800X3D+A620 거부(급) / B650+DDR4 램 거부 / 울트라+코어울트라 미지원 램 거부 / 32GB에 16GB 낱개 OK·키트(16x2) OK·32GB 낱개 거부 / i3+5090 거부 / 9800X3D+3050 거부 / 'none' GPU + 14400F 거부 / 케이스 M-ATX 전용 + ATX 보드 거부 / GPU 길이 초과 거부 / 쿨러 소켓 불일치 거부 / AMD정품쿨러 + 7800X3D 거부 / 파워 5070Ti(750) → 700 거부·850 OK·1100 거부 / 색: 화이트 케이스 + 블랙 쿨러 거부(color off면 OK) / SSD 512GB → 500 옵션 OK / 스펙 모름 → ok:false unknown:true.
- [ ] 구현, 테스트 통과.

### Task 7: 엔진 — 자동 선택·대수·이름
- [ ] 테스트: 정렬(판매 0 먼저 → 재고 많은 순), 되돌아가기(첫 보드가 케이스와 안 맞으면 다음 보드), 고정 칸 유지, 실패 칸 보고, 대수(램 낱개 2개 → 재고 101이면 50), 제한 부품, 타이틀 `R7-9800X3D / RX9070XT / 32GB / 2TB`, 램 표시명 `… 32GB(16Gx2)`, 검색(코드·이름, 띄어쓰기 무시).
- [ ] 구현, 테스트 통과, 커밋.

### Task 8: 플러그인 화면
- [ ] `plugins/stock-build.html`: 베이지 토큰(데스크탑부품과 같은 CSS 변수), 01 엑셀(label.drop display:block), 02 CPU 검색, 03 옵션, 04 부품 7칸(바꾸기 패널·후보별 '최대 N대'·확인 필요 묶음·GPU 없음), 05 결과, 06 이미지(타이틀·날짜·흰 배경 제거·미리보기·저장·구성표 복사).
- [ ] 카탈로그 8개 fetch(실패해도 이름 규칙으로 동작, 상태줄에 표시), 사진 weserv → 캔버스 → 흰 배경 제거(데스크탑부품 알고리즘, 최대 480px) → data URI, 직접 올린 사진은 localStorage(webp, try/catch).
- [ ] `buildSVG` 는 데스크탑부품과 같은 치수·글꼴.

### Task 9: 등록·검증·배포
- [ ] `plugins.json` 등록.
- [ ] 로컬 서버 + 브라우저에서 실제 엑셀 업로드 → 9800X3D·7800X3D·14400F·225·5600 구성 확인, 규칙 위반 0, 콘솔 오류 0.
- [ ] `check_plugin.py plugins/stock-build.html --run` 통과.
- [ ] 커밋·푸시(main), 메모리 기록.
