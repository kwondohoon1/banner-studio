// 재고구성 엔진 테스트 — 실행: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const SB = require('../plugins/stock-build-engine.js');

/* ---------- 시트 행 만들기 도우미 (실제 엑셀과 같은 머리글) ---------- */
const STOCK_HEAD = ['순번', '상품코드', '상품명', '창고명', '창고코드', '품목구분', '품목그룹1', '품목그룹2', '수량', '이동대기', '입고대기', '가용수량', '구매대기', '품목코드(정리)', '칩셋(자동)'];
function stockSheet(rows) {
  return [['출력자', 'x', '출력시간', '2026-12-15'], STOCK_HEAD,
    ...rows.map(([code, name, qty, chip, wh = '100'], i) => [i + 1, code, name, '창고', wh, '원재료', null, null, qty, 0, 0, qty, 0, code, chip || '미등록'])];
}
const USAGE_HEAD = ['카테고리', '칩셋 / 상품코드', '상품명', '11월_데탑', '11월_컴포', '12월_데탑', '12월_컴포', '데탑 합계', '컴포 합계'];
function usageSheet(rows) {
  return [USAGE_HEAD, ['CPU', '헤더행', null, 1, 1, 1, 1, 9, 9], ...rows.map(([code, name, desk, compo]) => [null, code, name, 0, 0, 0, 0, desk, compo])];
}
function mappingSheet(rows) {
  return [['상품코드', '상품명', '카테고리', '칩셋', '비고'], ...rows.map(([code, name, cat, chip]) => [code, name, cat, chip, null])];
}
function load(stockRows, usageRows = [], mapRows = []) {
  return SB.loadWorkbook({ stock: stockSheet(stockRows), usage: usageSheet(usageRows), mapping: mappingSheet(mapRows) });
}
const byKeyPart = (groups, type, text) => groups.find((g) => g.type === type && g.codes.some((c) => c.name.includes(text)));

/* ---------- CSV ---------- */
test('parseCSV: 따옴표 안 쉼표·줄바꿈·이중 따옴표', () => {
  const rows = SB.parseCSV('﻿a,b,c\r\n1,"x, y","say ""hi"""\n2,"line1\nline2",z\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['2', 'line1\nline2', 'z']]);
});

/* ---------- 분류 ---------- */
test('분류: 품목매핑 우선, 노트북 램·시스템 팬·브라켓·2U 케이스 제외', () => {
  const { groups } = load([
    ['WD05-0304', 'DESK RAM PNY DDR5-5600 AMD 16GB (수입-벌크) #', 10],
    ['WN05-0070', 'NOTE RAM Kingbank KDSN DDR4 3200 SODIMM 16GB (Samsung) #', 5],
    ['WN99-0635', '시스템쿨러 TFG 120RGB 쿨러', 5],
    ['WN99-0729', 'LGA1700 브라켓 DEEPCOOL GAMMAXX 400 XT', 5],
    ['WN99-1049', 'CPU쿨러 3RSYS Socoool RC1900 ARGB 솔더링 (BLACK) #', 5],
    ['WD23-0054', 'DESK CASE S501-2U', 5],
    ['M280CS2241-1TB-CL', 'PNY CS2241 Gen4 M.2 NVMe 1TB', 5, '1TB Gen4'],
  ], [], [
    ['WD05-0304', '', 'RAM', 'D5 16GB 5600'],
    ['WN99-0635', '', '쿨러', '시스템쿨러(팬)'],
    ['WN99-1049', '', '쿨러', '공랭쿨러'],
  ]);
  const types = groups.map((g) => `${g.type}:${g.codes[0].code}`).sort();
  assert.deepEqual(types, ['cooler:WN99-1049', 'ram:WD05-0304', 'ssd:M280CS2241-1TB-CL']);
});

test('분류: 100번 창고·가용수량 1 이상만', () => {
  const { groups } = load([
    ['WD03-0376', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) #', 5, '라이젠7 9800X3D', '910'],
    ['WD03-0426', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (수입-벌크) #', 0, '라이젠7 9800X3D'],
  ]);
  assert.equal(groups.length, 0);
});

/* ---------- 묶기 ---------- */
test('묶기: CPU는 칩셋(자동)으로 — 멀티팩+벌크가 한 묶음, 재고·판매 합산', () => {
  const { groups } = load([
    ['WD03-0376', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (멀티팩(정품)) #', 20, '라이젠7 9800X3D'],
    ['WD03-0426', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (수입-벌크) #', 100, '라이젠7 9800X3D'],
  ], [['WD03-0376', '', 300, 0], ['WD03-0426', '', 40, 5]]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].stock, 120);
  assert.equal(groups[0].sales, 345);
});

test('묶기: 유통사·포장만 다르면 한 묶음, 색이 다르면 두 묶음', () => {
  const { groups } = load([
    ['WD17-2351', '메인보드 GIGABYTE B650M K 제이씨현 #', 200],
    ['WD17-2513', '메인보드 GIGABYTE B650M K 피씨디렉트 #', 150],
    ['WD23-0240', 'DAVEN D6 MESH 강화유리 (블랙)', 50],
    ['WD23-0241', 'DESK CASE DAVEN D6 MESH 강화유리 (화이트) #', 20],
    ['M280CS2241-1TB-CL', 'PNY CS2241 Gen4 M.2 NVMe 1TB', 300, '1TB Gen4'],
    ['WN08-1312', 'SSD PNY CS2241 Gen4 M.2 NVMe 1TB(수입) #', 70, '1TB Gen4'],
  ]);
  const mb = groups.filter((g) => g.type === 'mb');
  assert.equal(mb.length, 1);
  assert.equal(mb[0].stock, 350);
  assert.equal(groups.filter((g) => g.type === 'case').length, 2);
  const ssd = groups.filter((g) => g.type === 'ssd');
  assert.equal(ssd.length, 1);
  assert.equal(ssd[0].stock, 370);
});

/* ---------- 다나와 매칭 ---------- */
const CATALOG = {
  cpu: [
    { product_code: '70531547', product_name: 'AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (멀티팩 정품)', image_url: 'https://img.danuri.io/a.jpeg', spec: 'AMD(소켓AM5) / 8코어 / 메모리 규격: DDR5 / 탑재 / 6세대(Zen5) / TDP: 120W / AMD 라데온 그래픽 / 쿨러: 미포함' },
    { product_code: '70679912', product_name: 'AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (정품)', image_url: 'https://img.danuri.io/b.jpeg', spec: 'AMD(소켓AM5) / 6세대(Zen5) / TDP: 120W' },
    { product_code: '1', product_name: 'AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (해외구매)', image_url: 'https://img.danuri.io/c.jpeg', spec: '' },
  ],
  motherboard: [
    { product_code: '122697708', product_name: 'GIGABYTE B850M GAMING X WIFI6E 제이씨현', image_url: 'https://img.danuri.io/mb.jpeg', spec: 'AMD(소켓AM5) / AMD B850 / DDR5 / VGA 연결: PCIe5.0 x16 / M-ATX (24.4x24.4cm) / 전원부: 10+2+2페이즈' },
    { product_code: '2', product_name: 'GIGABYTE B850M GAMING X WIFI6E ICE 제이씨현', image_url: 'https://img.danuri.io/ice.jpeg', spec: 'AMD(소켓AM5) / AMD B850 / DDR5 / M-ATX (24.4x24.4cm)' },
  ],
};

test('매칭: CPU는 모델로 찾고 (정품) 우선, 해외구매는 피함', () => {
  const { groups } = load([['WD03-0426', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (수입-벌크) #', 50, '라이젠7 9800X3D']]);
  SB.attachCatalog(groups, CATALOG);
  assert.equal(groups[0].danawa.code, '70679912');
});

test('매칭: ERP 토큰이 전부 있어야 함 — ICE 판을 일반판에 붙이지 않음', () => {
  const { groups } = load([
    ['WD17-2747', '메인보드 GIGABYTE B850M GAMING X WIFI6E #', 40],
    ['WD17-9999', '메인보드 GIGABYTE B850M GAMING X WIFI6E ICE #', 3],
    ['WD17-8888', '메인보드 GIGABYTE B850M GAMING X WIFI7 #', 3],
  ]);
  SB.attachCatalog(groups, CATALOG);
  assert.equal(byKeyPart(groups, 'mb', 'WIFI6E #').danawa.code, '122697708');
  assert.equal(byKeyPart(groups, 'mb', 'ICE').danawa.code, '2');
  assert.equal(byKeyPart(groups, 'mb', 'WIFI7').danawa, null);
});

// 실제 재고 이름 ↔ 실제 다나와 이름 (12월 2주차 엑셀·다나와 목록에서 그대로 가져옴)
const MAP_CAT = { cpu: 'CPU', mb: '메인보드', ram: 'RAM', gpu: 'VGA', ssd: 'SSD', case: '케이스', cooler: '쿨러', psu: '파워' };
function loadOne(type, erpName, chip) {
  return load([['X-1', erpName, 9, chip]], [], [['X-1', '', MAP_CAT[type], chip || '']]);
}
function matchOne(type, erpName, rows, chip) {
  const { groups } = load([['X-1', erpName, 5, chip]], [], [['X-1', '', { cpu: 'CPU', mb: '메인보드', ram: 'RAM', gpu: 'VGA', ssd: 'SSD', case: '케이스', cooler: '쿨러', psu: '파워' }[type], chip || '']]);
  const slug = SB.CATALOG_SLUG[type];
  SB.attachCatalog(groups, { [slug]: rows.map((n, i) => ({ product_code: String(i + 1), product_name: n, image_url: `https://img.danuri.io/${i + 1}.jpeg`, spec: '' })) });
  const g = groups.find((x) => x.type === type);
  assert.ok(g, `${type} 로 분류돼야 함: ${erpName}`);
  return g.danawa ? g.danawa.name : null;
}

test('매칭: 꾸밈말(강화유리·타이탄 글래스)은 있어도 없어도 됨, 모델·색은 그대로', () => {
  assert.equal(matchOne('case', 'DESK CASE BRAVOTEC SWORD S300 PATRON 블랙 #', ['BRAVOTEC SWORD S300 PATRON 타이탄 글래스 (화이트)', 'BRAVOTEC SWORD S300 PATRON 타이탄 글래스 (블랙)']),
    'BRAVOTEC SWORD S300 PATRON 타이탄 글래스 (블랙)');
  assert.equal(matchOne('case', 'DESK CASE darkFlash DS500 RGB 강화유리 블랙#', ['darkFlash DS500 RGB (블랙)', 'darkFlash DS5000 RGB (블랙)']), 'darkFlash DS500 RGB (블랙)');
  assert.equal(matchOne('case', 'DESK CASE NZXT H200 화이트 #', ['NZXT H210 (화이트)']), null);
});

test('매칭: 색 — 화이트 재고에 기본색 사진, 기본색 재고에 화이트 사진을 붙이지 않음', () => {
  assert.equal(matchOne('gpu', 'DESK VGA PowerColor 라데온 RX 9060 XT Hellhound White OC D6 16GB #',
    ['PowerColor 라데온 RX 9060 XT Hellhound OC D6 16GB 대원씨티에스']), null);
  assert.equal(matchOne('gpu', 'VGA ACER Predator BiFrost Radeon RX 9070 XT OC 16GB #',
    ['에이서 프레데터 라데온 RX 9070 XT BiFrost WHITE OC D6 16GB']), null);
  // 블랙은 다나와에 색이 안 적혀 있어도 기본색으로 본다
  assert.equal(matchOne('case', 'DESK CASE darkFlash DMO11 블랙 #', ['darkFlash DMO11']), 'darkFlash DMO11');
});

test('매칭: 용량·와트는 숫자+단위 한 덩어리 — M.2 의 2 와 2TB 를 섞지 않음', () => {
  assert.equal(matchOne('ssd', 'SSD NVMe M.2 2TB(삼성 PM9A1) #', ['삼성전자 PM9A1 M.2 NVMe 벌크 (1TB)', '삼성전자 PM9A1 M.2 NVMe 벌크 (2TB)'], '2TB Gen4'),
    '삼성전자 PM9A1 M.2 NVMe 벌크 (2TB)');
  assert.equal(matchOne('ssd', 'PNY CS2241 Gen4 M.2 NVMe 1TB', ['PNY CS2241 M.2 NVMe 제이씨현 (500GB)', 'PNY CS2241 M.2 NVMe 제이씨현 (1TB)'], '1TB Gen4'),
    'PNY CS2241 M.2 NVMe 제이씨현 (1TB)');
  assert.equal(matchOne('psu', 'POWER 맥스엘리트 MAXWELL PRIMO 700W 80PLUS STANDARD 플랫 #', ['맥스엘리트 MAXWELL PRIMO 600W 80PLUS스탠다드 플랫', '맥스엘리트 MAXWELL PRIMO 700W 80PLUS스탠다드 플랫'], '700W'),
    '맥스엘리트 MAXWELL PRIMO 700W 80PLUS스탠다드 플랫');
});

test('매칭: 보드의 GEN5 는 모델명 — GEN5 없는 판에 붙이지 않음', () => {
  assert.equal(matchOne('mb', '메인보드 GIGABYTE B760M DS3H D4 GEN5 피씨디렉트 #', ['GIGABYTE B760M DS3H D4 피씨디렉트']), null);
  assert.equal(matchOne('mb', '메인보드 ASRock B850 Pro-A WiFi 디앤디 #', ['ASRock B850 Pro-A 디앤디컴', 'ASRock B850 Pro-A WiFi 에즈윈', 'ASRock B850 Pro-A WiFi 디앤디컴']),
    'ASRock B850 Pro-A WiFi 디앤디컴');
});

test('매칭: 그래픽카드 — 브랜드 위치·12G·TF 표기가 달라도 같은 제품', () => {
  assert.equal(matchOne('gpu', 'DESK VGA 지포스 RTX5070 12G VENTUS 2X OC(MSI) #', ['MSI 지포스 RTX 5070 벤투스 2X OC D7 12GB', 'MSI 지포스 RTX 5070 벤투스 3X OC D7 12GB']),
    'MSI 지포스 RTX 5070 벤투스 2X OC D7 12GB');
  assert.equal(matchOne('gpu', 'DESK VGA GeForce RTX5080 VERTO OC D7 16GB Triple Fan(PNY) #', ['PNY 지포스 RTX 5080 VERTO OC D7 16GB Triple Fan 한성컴퓨터']),
    'PNY 지포스 RTX 5080 VERTO OC D7 16GB Triple Fan 한성컴퓨터');
});

/* ---------- 스펙 해석 ---------- */
function specOf(type, name, chip, danawaSpec) {
  const g = { type, name, chip: chip || '', codes: [{ code: 'X', name, stock: 1, sales: 0 }], stock: 1, sales: 0, danawa: danawaSpec ? { code: '1', name, spec: danawaSpec, image: '' } : null };
  SB.deriveSpecs([g]);
  return g.spec;
}

test('스펙: CPU 플랫폼·급·내장그래픽·TDP', () => {
  const a = specOf('cpu', 'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) #', '라이젠7 9800X3D');
  assert.equal(a.platform, 'r9000'); assert.equal(a.socket, 'AM5'); assert.equal(a.tier, 4); // 라이젠7 X3D = 게이밍 최상급 assert.equal(a.igpu, true); assert.equal(a.tdp, 120);
  const b = specOf('cpu', 'DESK CPU intel i5-14400F #', 'i5-14400F');
  assert.equal(b.platform, 'i14'); assert.equal(b.tier, 2); assert.equal(b.igpu, false); assert.equal(b.tdp, 65);
  const c = specOf('cpu', 'DESK AMD 라이젠5-5세대 7500F (라파엘) #', '라이젠5 7500F');
  assert.equal(c.platform, 'r7000'); assert.equal(c.tier, 2); assert.equal(c.igpu, false);
  const d = specOf('cpu', 'AMD 라이젠5-4세대 5600 (버미어) (멀티팩(정품))', '라이젠5 5600');
  assert.equal(d.platform, 'r5000'); assert.equal(d.tier, 1); assert.equal(d.igpu, false);
  const e = specOf('cpu', 'DESK CPU 인텔 코어 울트라5 시리즈2 225 (애로우레이크) 정품트레이 #', 'Ultra 5 225');
  assert.equal(e.platform, 'u200'); assert.equal(e.socket, 'LGA1851'); assert.equal(e.tier, 2); assert.equal(e.igpu, true);
  const f = specOf('cpu', 'AMD 라이젠 5 3400G 피카소', '라이젠5 3400G');
  assert.equal(f.platform, 'r3000g'); assert.equal(f.igpu, true);
  const g = specOf('cpu', '인텔 코어i9-14세대 14900KF (랩터레이크 리프레시) (벌크)', 'i9-14900KF');
  assert.equal(g.platform, 'i14'); assert.equal(g.tier, 4); assert.equal(g.tdp, 125); assert.equal(g.igpu, false);
});

test('스펙: 보드 — 다나와 요약 우선, 이름만으로도 DDR·규격', () => {
  const a = specOf('mb', '메인보드 GIGABYTE B850M GAMING X WIFI6E #', '', 'AMD(소켓AM5) / AMD B850 / DDR5 / M-ATX (24.4x24.4cm)');
  assert.deepEqual([a.socket, a.chipset, a.gen, a.ddr, a.form, a.entry], ['AM5', 'B850', '800a', 'DDR5', 'M-ATX', false]);
  const b = specOf('mb', '메인보드 ASUS PRIME H610M-CS D4 #');
  assert.deepEqual([b.chipset, b.gen, b.ddr, b.form, b.entry], ['H610', '600i', 'DDR4', 'M-ATX', true]);
  const c = specOf('mb', '메인보드 ASUS TUF Gaming B650EM-E WIFI 대원씨티에스 #');
  assert.deepEqual([c.chipset, c.ddr, c.form], ['B650E', 'DDR5', 'M-ATX']);
  const d = specOf('mb', '메인보드 ASUS PRIME A620AM-K 대원씨티에스 #');
  assert.deepEqual([d.chipset, d.form], ['A620', 'M-ATX']);
  const e = specOf('mb', 'ASUS PRIME Z690-P');
  assert.deepEqual([e.chipset, e.form, e.ddr], ['Z690', 'ATX', null]);
});

test('스펙: 램 키트·낱개·DDR·코어울트라 미지원', () => {
  assert.deepEqual(pick(specOf('ram', 'RAM KingBank KRXB DDR5-6400 UDIMM A CL32 (16GB*2) #')), ['DDR5', 16, 2]);
  assert.deepEqual(pick(specOf('ram', 'DESK RAM ADATA DDR5-6000 CL30 LANCER RGB 화이트 패키지 서린 (32GB(16Gx2)) #')), ['DDR5', 16, 2]);
  assert.deepEqual(pick(specOf('ram', 'DESK RAM ESSENCORE DDR4-3200 CL16 CRAS X RGB 16GB(8x2) #')), ['DDR4', 8, 2]);
  assert.deepEqual(pick(specOf('ram', 'DESK RAM PNY DDR5-5600 AMD 16GB (수입-벌크) #')), ['DDR5', 16, 1]);
  assert.equal(specOf('ram', 'X DDR5-6000 (32GB)', '', '데스크탑용 / DDR5 / 6000MHz / 코어울트라 미지원').noUltra, true);
  function pick(s) { return [s.ddr, s.stickGB, s.perUnit]; }
});

test('스펙: 그래픽카드 점수·권장 파워·길이·색', () => {
  const a = specOf('gpu', 'DESK VGA 지포스 RTX5060 Ti 벤투스 2X OC 플러스 D7 8GB(MSI) #', 'RTX5060Ti', 'RTX 5060 Ti / PCIe5.0x16(at x8) / 600W 이상 / 전원 포트: 8핀 x1 / 가로(길이): 227mm');
  assert.deepEqual([a.model, a.score, a.psuW, a.length], ['RTX5060TI', 2.5, 600, 227]);
  const b = specOf('gpu', 'DESK VGA COLORFUL 지포스 RTX 5060 Ti GAMING DUO D7 16GB #', 'RTX5060Ti 16GB');
  assert.equal(b.score, 3); assert.equal(b.psuW, 600);
  const c = specOf('gpu', 'DESK VGA PALIT 지포스 RTX 5070 WHITE OC D7 12GB 이엠텍 #');
  assert.equal(c.color, 'white'); assert.equal(c.score, 3);
  assert.equal(specOf('gpu', 'DESK VGA 라데온 RX9070 XT PURE OC D6 16GB(SAPPHIRE) #').model, 'RX9070XT');
});

test('스펙: 케이스·쿨러·파워·SSD', () => {
  const cs = specOf('case', 'DESK CASE DAVEN D7 MESH 세븐팬 (블랙) #', '', 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 400mm / CPU쿨러 높이: 170mm / 미들타워 / 지원파워규격: 표준-ATX');
  assert.deepEqual([cs.boards, cs.gpuMax, cs.coolerMax, cs.psu, cs.size, cs.color], [['ATX', 'M-ATX', 'M-ITX'], 400, 170, 'ATX', '미들타워', 'black']);
  const co = specOf('cooler', 'CPU쿨러 DEEPCOOL AG620 G2 #', '공랭쿨러', 'CPU 쿨러 / 공랭 / 듀얼타워형 / TDP: 270W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4 / 높이: 159mm');
  assert.deepEqual([co.kind, co.tdp, co.sockets, co.height], ['air', 270, ['LGA1851', 'LGA1700', 'AM5', 'AM4'], 159]);
  const aio = specOf('cooler', '수냉쿨러 SP-S 360 + XD120 BLACK #', '수냉쿨러 360', 'CPU 쿨러 / 수랭 / TDP: 320W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4 / 라디에이터: 3열');
  assert.deepEqual([aio.kind, aio.radiator], ['aio', 360]);
  const amd = specOf('cooler', 'CPU AMD정품쿨러＃', '공랭쿨러');
  assert.deepEqual([amd.sockets, amd.tdp], [['AM4', 'AM5'], 65]);
  assert.equal(specOf('cooler', 'CPU쿨러 무명 쿨러 #', '공랭쿨러').sockets, null);
  const p = specOf('psu', 'POWER 쿨러마스터 ELITE GOLD 850 ATX 3.1 풀모듈러 #', '850W');
  assert.deepEqual([p.watt, p.form], [850, 'ATX']);
  assert.equal(specOf('psu', 'POWER FSP TFX 정격300W', '300W').form, 'TFX');
  assert.equal(specOf('ssd', 'SSD PNY CS1031 M.2NVMe (500GB) 수입 #', '500GB Gen3').capGB, 500);
  assert.equal(specOf('ssd', 'SSD NVMe M.2 2TB(삼성 PM9A1) #', '2TB Gen4').capGB, 2000);
});

/* ---------- 호환 ---------- */
function part(type, name, opt = {}) {
  const g = { key: `${type}:${name}`, type, name, chip: opt.chip || '', codes: [{ code: opt.code || name, name, stock: opt.stock ?? 50, sales: opt.sales ?? 0 }], stock: opt.stock ?? 50, sales: opt.sales ?? 0, danawa: opt.spec ? { code: '1', name, spec: opt.spec, image: '' } : null };
  SB.deriveSpecs([g]);
  return g;
}
const O = (over = {}) => ({ ...SB.DEFAULT_OPTS, ...over });
const ok = (type, g, build, opts = O()) => SB.compatible(type, g, build, opts).ok;

const CPU9800 = () => part('cpu', 'DESK CPU AMD 라이젠7-6세대 9800X3D #', { chip: '라이젠7 9800X3D' });
const CPU7800 = () => part('cpu', 'DESK CPU AMD 라이젠7 5세대 7800X3D #', { chip: '라이젠7 7800X3D' });
const CPU14400F = () => part('cpu', 'DESK CPU intel i5-14400F #', { chip: 'i5-14400F' });
const CPU225 = () => part('cpu', 'DESK CPU 인텔 코어 울트라5 시리즈2 225 (애로우레이크) 정품트레이 #', { chip: 'Ultra 5 225' });
const MB = (name) => part('mb', name);

test('호환: 세대 — 같은 세대만 / 앞뒤 허용', () => {
  assert.equal(ok('mb', MB('메인보드 GIGABYTE B850M DS3H #'), { cpu: CPU9800() }), true);
  assert.equal(ok('mb', MB('메인보드 MSI PRO B650M-A #'), { cpu: CPU9800() }), false);
  assert.equal(ok('mb', MB('메인보드 MSI PRO B650M-A #'), { cpu: CPU9800() }, O({ gen: 'adjacent' })), true);
  assert.equal(ok('mb', MB('메인보드 ASUS PRIME H610M-CS D4 #'), { cpu: CPU14400F() }), false);
  assert.equal(ok('mb', MB('메인보드 ASUS PRIME H610M-CS D4 #'), { cpu: CPU14400F() }, O({ gen: 'adjacent' })), true);
  assert.equal(ok('mb', MB('메인보드 GIGABYTE B850M DS3H #'), { cpu: CPU14400F() }, O({ gen: 'adjacent' })), false);
  const apu = part('cpu', 'AMD 라이젠 5 3400G 피카소', { chip: '라이젠5 3400G' });
  assert.equal(ok('mb', MB('ASUS PRIME A520M-K'), { cpu: apu }, O({ gen: 'adjacent' })), false);
  assert.equal(ok('mb', MB('메인보드 ASUS TUF Gaming B860M-PLUS #'), { cpu: CPU225() }), true);
});

test('호환: 상급 CPU에는 보급 칩셋 보드 제외', () => {
  assert.equal(ok('mb', MB('메인보드 ASUS PRIME A620AM-K 대원씨티에스 #'), { cpu: CPU7800() }), false);
  const cpu7500 = part('cpu', 'DESK AMD 라이젠5-5세대 7500F (라파엘) #', { chip: '라이젠5 7500F' });
  assert.equal(ok('mb', MB('메인보드 ASUS PRIME A620AM-K 대원씨티에스 #'), { cpu: cpu7500 }), true);
});

test('호환: 램 — DDR 일치, 2개로 총 용량, 코어울트라 미지원', () => {
  const mb = MB('메인보드 MSI PRO B650M-A #');
  const d4 = part('ram', 'DESK RAM 타무즈 DDR4-3200 CL22 (16GB) #');
  const d5 = part('ram', 'DESK RAM 타무즈 DDR5-5600 CL46 (16GB) #');
  const kit = part('ram', 'RAM KingBank KRXB DDR5-6400 UDIMM A CL32 (16GB*2) #');
  const big = part('ram', '마이크론 Crucial DDR5-5600 CL46 (32GB)');
  assert.equal(ok('ram', d4, { cpu: CPU7800(), mb }), false);
  assert.equal(ok('ram', d5, { cpu: CPU7800(), mb }), true);
  assert.equal(ok('ram', kit, { cpu: CPU7800(), mb }), true);
  assert.equal(ok('ram', big, { cpu: CPU7800(), mb }, O({ ramGB: 32 })), false);
  assert.equal(ok('ram', big, { cpu: CPU7800(), mb }, O({ ramGB: 64 })), true);
  const noUltra = part('ram', 'X DDR5-6000 (16GB)', { spec: '데스크탑용 / DDR5 / 6000MHz / 코어울트라 미지원' });
  assert.equal(ok('ram', noUltra, { cpu: CPU225() }), false);
  assert.equal(ok('ram', noUltra, { cpu: CPU7800() }), true);
});

test('호환: 그래픽카드 급 범위·내장그래픽 없음', () => {
  const i3 = part('cpu', '인텔 코어i3-14세대 14100 (랩터레이크 리프레시) (벌크)', { chip: 'i3-14100' });
  const g5090 = part('gpu', 'DESK VGA 지포스 RTX5090 슈프림 SOC D7 32GB 하이퍼프로져(MSI) #');
  const g3050 = part('gpu', 'DESK VGA ASUS DUAL 지포스 RTX 3050 D6 6GB 대원씨티에스 #');
  const g9070xt = part('gpu', 'DESK VGA SAPPHIRE 라데온 RX 9070 XT PULSE D6 16GB #');
  assert.equal(ok('gpu', g5090, { cpu: i3 }), false);
  assert.equal(ok('gpu', g5090, { cpu: i3 }, O({ gpuTier: false })), true);
  assert.equal(ok('gpu', g3050, { cpu: CPU9800() }), false);
  assert.equal(ok('gpu', g9070xt, { cpu: CPU9800() }), true);
  assert.equal(ok('gpu', SB.NONE_GPU, { cpu: CPU14400F() }), false);
  assert.equal(ok('gpu', SB.NONE_GPU, { cpu: CPU9800() }), true);
});

const CASE_ATX = () => part('case', 'DESK CASE DAVEN D7 MESH 세븐팬 (블랙) #', { spec: 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 400mm / CPU쿨러 높이: 170mm / 미들타워 / 지원파워규격: 표준-ATX' });
const CASE_MINI = () => part('case', 'DESK CASE DAVEN 스텔라 미니 #', { spec: 'M-ATX 케이스 / 지원보드규격: M-ATX, M-ITX / VGA 길이: 300mm / CPU쿨러 높이: 150mm / 미니타워 / 지원파워규격: 표준-ATX' });
const CASE_WHITE = () => part('case', 'DESK CASE DAVEN D7 MESH 세븐팬 (화이트) #', { spec: 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 400mm / CPU쿨러 높이: 170mm / 미들타워 / 지원파워규격: 표준-ATX' });

test('호환: 케이스 — 보드 규격·그래픽카드 길이, 스펙 모르면 확인 필요', () => {
  const atx = MB('메인보드 ASRock B850 Pro-A WiFi 디앤디 #');
  assert.equal(ok('case', CASE_MINI(), { mb: atx }), false);
  assert.equal(ok('case', CASE_ATX(), { mb: atx }), true);
  const long = part('gpu', 'X RTX 5070 Ti 16GB', { spec: 'RTX 5070 Ti / 750W 이상 / 가로(길이): 338mm' });
  assert.equal(ok('case', CASE_MINI(), { gpu: long }), false);
  const unknown = part('case', 'DESK CASE 무명 케이스 #');
  const r = SB.compatible('case', unknown, { mb: atx }, O());
  assert.equal(r.ok, false); assert.equal(r.unknown, true);
});

test('호환: 쿨러 — 소켓·TDP·높이, 정품쿨러는 65W까지', () => {
  const ag = part('cooler', 'CPU쿨러 DEEPCOOL AG620 G2 #', { chip: '공랭쿨러', spec: 'CPU 쿨러 / 공랭 / TDP: 270W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4 / 높이: 159mm' });
  const old = part('cooler', 'CPU쿨러 옛날 쿨러 #', { chip: '공랭쿨러', spec: 'CPU 쿨러 / 공랭 / TDP: 150W / 인텔 소켓: LGA1200 / AMD 소켓: AM4 / 높이: 140mm' });
  const amd = part('cooler', 'CPU AMD정품쿨러＃', { chip: '공랭쿨러' });
  assert.equal(ok('cooler', ag, { cpu: CPU9800() }), true);
  assert.equal(ok('cooler', old, { cpu: CPU9800() }), false);
  assert.equal(ok('cooler', amd, { cpu: CPU7800() }), false);
  const cpu7500 = part('cpu', 'DESK AMD 라이젠5-5세대 7500F (라파엘) #', { chip: '라이젠5 7500F' });
  assert.equal(ok('cooler', amd, { cpu: cpu7500 }), true);
  assert.equal(ok('cooler', ag, { cpu: CPU9800(), case: CASE_MINI() }), false); // 159 > 150
});

test('호환: 파워 — 권장 이상 +300W 이하(보급 카드는 +200W), 내장그래픽 400~700W', () => {
  const g = part('gpu', 'X RTX 5070 Ti 16GB', { spec: 'RTX 5070 Ti / 750W 이상 / 가로(길이): 304mm' });
  const psu = (w) => part('psu', `POWER 테스트 ${w}W`, { chip: `${w}W` });
  assert.equal(ok('psu', psu(700), { cpu: CPU9800(), gpu: g }), false);
  assert.equal(ok('psu', psu(850), { cpu: CPU9800(), gpu: g }), true);
  assert.equal(ok('psu', psu(1100), { cpu: CPU9800(), gpu: g }), false);
  assert.equal(ok('psu', psu(500), { cpu: CPU9800(), gpu: SB.NONE_GPU }), true);
  assert.equal(ok('psu', psu(1000), { cpu: CPU9800(), gpu: SB.NONE_GPU }), false);
  assert.equal(ok('psu', psu(750), { cpu: CPU9800(), gpu: SB.NONE_GPU }), false);
  const g5060 = part('gpu', 'X RTX 5060 8GB', { spec: 'RTX 5060 / 550W 이상' });
  assert.equal(ok('psu', psu(750), { cpu: CPU7800(), gpu: g5060 }), true);
  assert.equal(ok('psu', psu(800), { cpu: CPU7800(), gpu: g5060 }), false); // 보급 카드에 +250W 는 과함
  const tfx = part('psu', 'POWER FSP TFX 정격300W', { chip: '300W' });
  assert.equal(ok('psu', tfx, { case: CASE_ATX() }), false);
});

test('호환: 색 맞추기 켜면 반대 색 제외, 끄면 허용', () => {
  const black = part('cooler', 'CPU쿨러 3RSYS Socoool RC1900 ARGB 솔더링 (BLACK) #', { chip: '공랭쿨러', spec: 'CPU 쿨러 / 공랭 / TDP: 220W / 인텔 소켓: LGA1700 / AMD 소켓: AM5, AM4 / 높이: 155mm' });
  assert.equal(ok('cooler', black, { case: CASE_WHITE() }), false);
  assert.equal(ok('cooler', black, { case: CASE_WHITE() }, O({ color: false })), true);
  assert.equal(ok('cooler', black, { case: CASE_ATX() }), true);
});

test('호환: 보드 — 램 최대 용량, 내장그래픽인데 영상 단자 없는 보드', () => {
  const mb = (max, rear) => part('mb', `메인보드 테스트 B850M ${max} ${rear} #`, { spec: `AMD(소켓AM5) / AMD B850 / DDR5 / M-ATX (24.4x24.4cm) / 메모리 용량: 최대 ${max}GB / 후면단자: ${rear} / USB A타입: 6개` });
  const mb32 = mb(32, 'HDMI, DP'), mb64 = mb(64, 'HDMI, DP'), noVideo = mb(64, 'PS/2');
  assert.equal(mb32.spec.maxMem, 32);
  assert.equal(mb64.spec.video, true);
  assert.equal(noVideo.spec.video, false);
  assert.equal(MB('메인보드 GIGABYTE B850M DS3H #').spec.video, null); // 다나와 요약이 없으면 모름 → 막지 않음
  const kit = part('ram', 'RAM X DDR5-6000 (32GB*2) #');
  assert.equal(ok('ram', kit, { mb: mb32 }, O({ ramGB: 64 })), false);
  assert.equal(ok('ram', kit, { mb: mb64 }, O({ ramGB: 64 })), true);
  assert.match(SB.compatible('ram', kit, { mb: mb32 }, O({ ramGB: 64 })).reasons.join(' '), /램 64GB > 보드 최대 32GB/);
  assert.equal(ok('gpu', SB.NONE_GPU, { mb: noVideo }), false);
  assert.equal(ok('gpu', SB.NONE_GPU, { mb: mb64 }), true);
  assert.equal(ok('gpu', SB.NONE_GPU, { mb: MB('메인보드 GIGABYTE B850M DS3H #') }), true);
});

test('호환: 파워 보조전원 — 8핀 개수, 16핀 카드는 16핀 파워나 변환 젠더(8핀 n개), 모르면 막지 않음', () => {
  const g3x8 = part('gpu', 'X 라데온 RX 9070 XT 16GB', { spec: 'RX 9070 XT / 750W 이상 / 전원 포트: 8핀 x3 / 가로(길이): 320mm' });
  const g16 = part('gpu', 'X 지포스 RTX 5070 Ti 16GB', { spec: 'RTX 5070 Ti / 750W 이상 / 전원 포트: 16핀(12V2x6) x1 / 가로(길이): 304mm' });
  const g16amd = part('gpu', 'X 라데온 RX 9070 XT 16핀 16GB', { spec: 'RX 9070 XT / 750W 이상 / 전원 포트: 16핀(12V2x6) x1' });
  assert.equal(g3x8.spec.pin8, 3);
  assert.equal(g16.spec.pin16, true);
  assert.equal(g16.spec.adapter, true);   // 지포스 16핀은 변환 젠더 동봉
  assert.equal(g16amd.spec.adapter, false);
  const psu = (p8, p16) => part('psu', `POWER 테스트 850W ${p8}-${p16}`, { chip: '850W', spec: `ATX 파워 / 정격출력: 850W / 80 PLUS 골드 / PCIe 16핀(12+4): ${p16}개 / PCIe 8핀(6+2): ${p8}개` });
  const unknown = part('psu', 'POWER 테스트 850W 모름', { chip: '850W', spec: 'ATX 파워 / 정격출력: 850W / 80 PLUS 골드' });
  assert.equal(psu(3, 1).spec.pcie8, 3);
  assert.equal(psu(3, 1).spec.pcie16, 1);
  assert.equal(unknown.spec.pcie8, null);
  const cpu = CPU9800();
  assert.equal(ok('psu', psu(2, 0), { cpu, gpu: g3x8 }), false);
  assert.equal(ok('psu', psu(3, 0), { cpu, gpu: g3x8 }), true);
  assert.equal(ok('psu', psu(2, 0), { cpu, gpu: g16 }), false);  // 5070 Ti 젠더는 8핀 3개
  assert.equal(ok('psu', psu(3, 0), { cpu, gpu: g16 }), true);
  assert.equal(ok('psu', psu(0, 1), { cpu, gpu: g16 }), true);
  assert.equal(ok('psu', psu(4, 0), { cpu, gpu: g16amd }), false); // 젠더 없는 16핀 카드
  assert.equal(ok('psu', psu(2, 1), { cpu, gpu: g16amd }), true);
  for (const g of [g3x8, g16, g16amd]) assert.equal(ok('psu', unknown, { cpu, gpu: g }), true);
});

test('호환: 파워 — 전력 큰 CPU(최대 170W 이상)는 권장 +100W, 파워 깊이 > 케이스 파워 자리', () => {
  const g = part('gpu', 'X RTX 5070 Ti 16GB', { spec: 'RTX 5070 Ti / 750W 이상 / 가로(길이): 304mm' });
  const psu750 = part('psu', 'POWER 테스트 750W', { chip: '750W' });
  const i9 = part('cpu', 'DESK CPU intel i9-14900K #', { chip: 'i9-14900K', spec: '인텔(소켓1700) / PBP-MTP: 125-253W' });
  assert.equal(ok('psu', psu750, { cpu: CPU9800(), gpu: g }), true);
  assert.equal(ok('psu', psu750, { cpu: i9, gpu: g }), false);
  const box = part('case', 'DESK CASE 테스트 짧은 파워 자리 #', { spec: 'M-ATX 케이스 / 지원보드규격: M-ATX, M-ITX / VGA 길이: 330mm / CPU쿨러 높이: 160mm / 미니타워 / 지원파워규격: 표준-ATX / 파워 장착 길이: 160mm' });
  const deep = (d) => part('psu', `POWER 테스트 850W 깊이${d}`, { chip: '850W', spec: `ATX 파워 / 정격출력: 850W / 깊이: ${d}mm` });
  assert.equal(box.spec.psuLen, 160);
  assert.equal(deep(180).spec.depth, 180);
  assert.equal(ok('psu', deep(180), { case: box }), false);
  assert.equal(ok('psu', deep(150), { case: box }), true);
});

test('호환: SSD 용량 옵션(512GB는 500GB로)', () => {
  const s512 = part('ssd', 'SSD NVMe M2 512GB (컬러풀 CN600 PRO) #', { chip: '500GB Gen3' });
  assert.equal(ok('ssd', s512, {}, O({ ssdGB: 500 })), true);
  assert.equal(ok('ssd', s512, {}, O({ ssdGB: 1000 })), false);
});

/* ---------- 자동 선택·대수 ---------- */
function shop(over = {}) {
  const groups = [
    CPU9800(),
    part('mb', '메인보드 GIGABYTE B850M DS3H #', { stock: 30, sales: 5, spec: 'AMD(소켓AM5) / AMD B850 / DDR5 / M-ATX (24.4x24.4cm)' }),
    part('mb', '메인보드 ASRock B850 Pro-A WiFi 디앤디 #', { stock: 8, sales: 0, spec: 'AMD(소켓AM5) / AMD B850 / DDR5 / ATX (30.5x24.4cm)' }),
    part('ram', 'DESK RAM 타무즈 DDR5-5600 CL46 (16GB) #', { stock: 101, sales: 50 }),
    part('ram', 'DESK RAM CORSAIR DDR5-5600 CL40 VENGEANCE 16GB GREY #', { stock: 40, sales: 0 }),
    part('gpu', 'DESK VGA SAPPHIRE 라데온 RX 9070 XT PULSE D6 16GB #', { stock: 60, sales: 9, spec: 'RX 9070 XT / 750W 이상 / 가로(길이): 320mm' }),
    CASE_MINI(),
    part('case', 'DESK CASE DAVEN D7 MESH 세븐팬 (블랙) #', { stock: 20, sales: 3, spec: 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 400mm / CPU쿨러 높이: 170mm / 미들타워 / 지원파워규격: 표준-ATX' }),
    part('cooler', 'CPU쿨러 DEEPCOOL AG620 G2 #', { stock: 25, sales: 1, chip: '공랭쿨러', spec: 'CPU 쿨러 / 공랭 / TDP: 270W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4 / 높이: 159mm' }),
    part('psu', 'POWER 쿨러마스터 ELITE GOLD 850 ATX 3.1 풀모듈러 #', { stock: 30, sales: 2, chip: '850W' }),
    part('psu', 'POWER 델타 GPS-1300DB 1300W PLATINUM #', { stock: 70, sales: 0, chip: '1300W' }),
    part('ssd', 'SSD KingBank KP270 M.2 NVMe 1TB #', { stock: 45, sales: 0, chip: '1TB Gen4' }),
    part('ssd', 'SSD Predator GM7000 M.2 NVMe 1TB_히트싱크미포함 #', { stock: 900, sales: 30, chip: '1TB Gen4' }),
  ];
  return groups;
}

test('정렬: 판매 0 먼저, 그다음 재고 많은 순', () => {
  const a = { sales: 0, stock: 3, name: 'a' }, b = { sales: 5, stock: 900, name: 'b' }, c = { sales: 0, stock: 10, name: 'c' };
  const sorted = [a, b, c].sort((x, y) => SB.compareRank(x, y));
  assert.deepEqual(sorted.map((x) => x.name), ['c', 'a', 'b']);
});

const pick1 = (groups, sort = 'salesAsc', picks = {}, over = {}) => {
  const X = SB.prepare(groups, O(over));
  return SB.topBuilds(X, picks, sort, 1).builds[0];
};
const restOf = (b, t) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== t));
const allOk = (b, opts = O()) => ['cpu', ...SB.ORDER].every((t) => SB.compatible(t, b[t], restOf(b, t), opts).ok);

test('조합: 판매량 적은순 1등 — 판매 합이 가장 적은 맞는 조합, 대수와 제한 부품', () => {
  const groups = shop();
  const r = pick1(groups);
  const b = r.build;
  assert.match(b.mb.name, /B850 Pro-A/);          // 판매 0
  assert.match(b.ram.name, /CORSAIR/);            // 판매 0 (재고는 더 적어도)
  assert.match(b.case.name, /D7 MESH/);           // ATX 보드라 미니 케이스는 빠짐
  assert.match(b.psu.name, /850/);                // 1300W는 750+300 초과
  assert.match(b.ssd.name, /KP270/);              // 판매 0
  assert.equal(r.units, 8);                       // 보드 8개
  assert.equal(r.limit.type, 'mb');
  assert.equal(r.sales, groups[0].sales + 0 + 0 + 9 + 3 + 1 + 2 + 0);
  assert.equal(SB.needOf('ram', b.ram, O()), 2);  // 낱개 16GB ×2
  assert.ok(allOk(b));
});

test('조합: 고른 칸은 그대로, 못 채우면 남은 조합 0', () => {
  const groups = shop();
  const X = SB.prepare(groups, O());
  const fixedMb = groups[1]; // B850M DS3H
  const r = SB.topBuilds(X, { mb: fixedMb }, 'salesAsc', 5).builds;
  assert.ok(r.length >= 1);
  for (const x of r) assert.equal(x.build.mb, fixedMb);
  const noPsu = groups.filter((g) => g.type !== 'psu' || /1300W/.test(g.name));
  assert.equal(SB.countSpace(SB.prepare(noPsu, O()), {}).total, 0);
});

test('조합: 내장그래픽을 고르면 파워(400~700W)가 없어 0, 까닭은 파워 칸에', () => {
  const groups = shop();
  const X = SB.prepare(groups, O());
  const sp = SB.countSpace(X, { gpu: SB.NONE_GPU });
  assert.equal(sp.total, 0);
  const why = SB.whyOut(X, { gpu: SB.NONE_GPU, cpu: groups[0] }, 'psu', groups.find((g) => g.type === 'psu' && /850/.test(g.name)));
  assert.match(why.join(' '), /내장그래픽 구성은 400~700W/);
});

test('표시 이름·타이틀', () => {
  const groups = shop();
  const b = pick1(groups).build;
  assert.equal(SB.makeTitle(b, O()), 'R7-9800X3D / RX9070XT / 32GB / 1TB');
  assert.equal(SB.displayName('ram', b.ram, O()), 'CORSAIR DDR5-5600 CL40 VENGEANCE GREY (32GB(16GBx2))');
  assert.equal(SB.displayName('cpu', groups[0], O()), 'AMD Ryzen™ 7 9800X3D');
  assert.equal(SB.makeTitle({ ...b, gpu: SB.NONE_GPU, cpu: CPU14400F() }, O()), 'i5-14400F / 내장그래픽 / 32GB / 1TB');
});

/* ---------- 상품명 = 데스크탑썸네일 규칙 ----------
 * plugins/desktop-thumbnail.html 안의 Matcher 를 그대로 꺼내 실행해서 대조한다.
 * 썸네일 쪽 규칙이 바뀌면 여기서 깨진다 → 엔진의 THUMB 를 같이 고칠 것. */
const fs = require('node:fs');
const path = require('node:path');
const ThumbMatcher = (() => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'desktop-thumbnail.html'), 'utf8');
  const start = html.indexOf('/* <<<MATCHER>>> */'), end = html.indexOf('/* <<<MATCHER_END>>> */');
  assert.ok(start > 0 && end > start, 'desktop-thumbnail.html 에서 MATCHER 구역을 못 찾음');
  return new Function(`${html.slice(start, end)}; return Matcher;`)();
})();

test('상품명: 이름 다듬기 함수가 데스크탑썸네일 Matcher 와 똑같이 동작', () => {
  const T = SB.thumbNames;
  const erp = [
    'DESK CPU AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (수입-벌크) #', 'DESK CPU intel i5-14400F #', 'DESK CPU intel i5-14400 정품트레이 #',
    'DESK CPU 인텔 코어 울트라5 시리즈2 225F (애로우레이크) (벌크) #', 'DESK CPU 인텔 코어 Ultra 7 270K Plus #', '인텔 코어i9-14세대 14900KF (랩터레이크 리프레시) (벌크)',
    'AMD 라이젠5-4세대 5600 (버미어) (멀티팩(정품))', 'DESK CPU intel G5905 #', 'AMD 라이젠 스레드리퍼 PRO 7975WX (스톰 픽) (멀티팩 정품)',
    'DESK RAM PNY DDR5-5600 AMD 16GB (수입-벌크) #', 'DESK RAM DDR5 16GB PC5-44800 삼성 #', 'DESK RAM KingBank KRRW DDR5-6400 UDIMM M CL32 32GB(16GBx2) RGB 화이트 패키지 #',
    'DESK VGA 지포스 RTX5060 Ti DUAL D7 8GB 이엠텍(PALIT) #', 'DESK VGA GeForce RTX5080 VERTO OC D7 16GB TF(PNY) #',
    'SSD Predator GM7000 M.2 NVMe 1TB_히트싱크미포함 #', 'SSD NVMe M.2 2TB(삼성 PM9A1) #', '메인보드 GIGABYTE B650M K 제이씨현 #', 'DESK CASE DAVEN D7 MESH 세븐팬 (블랙) #',
  ];
  const danawa = [
    'AMD 라이젠7-6세대 9800X3D (그래니트 릿지) (멀티팩 정품)', 'PNY 지포스 RTX 5070 Ti EPIC-X RGB OC D7 16GB Triple Fan 한성컴퓨터', 'ASRock B850 Pro-A WiFi 디앤디컴',
    'ANACOMDA DDR4-3200 CL22 디앤디컴 (16GB)', 'SK하이닉스 PVC10 M.2 NVMe 벌크 (1TB)', 'DEEPCOOL AG400 해외구매 (블랙)', 'KingBank DDR5-6400 CL32 KRRW RGB 패키지 (32GB(16Gx2))',
  ];
  for (const s of erp) {
    assert.deepEqual(T.formatCpuName(s), ThumbMatcher.formatCpuName(s), s);
    for (const c of ['cpu', 'ram', 'gpu', 'ssd', 'mb', 'case']) assert.equal(T.cleanErpName(s, c), ThumbMatcher.cleanErpName(s, c), `${c}: ${s}`);
    assert.deepEqual(T.parseCapacity(s), ThumbMatcher.parseCapacity(s), s);
    assert.equal(T.stripCapacity(s), ThumbMatcher.stripCapacity(s), s);
    assert.equal(T.normalize(s), ThumbMatcher.normalize(s), s);
  }
  for (const s of danawa) {
    assert.equal(T.cleanDanawaName(s), ThumbMatcher.cleanDanawaName(s), s);
    for (const cap of [null, { per: 16, unit: 'GB', count: 2 }, { per: 1, unit: 'TB', count: 1 }]) {
      assert.equal(T.formatCapacity(cap), ThumbMatcher.formatCapacity(cap));
    }
  }
});

test('상품명: 다나와 짝이 있으면 데스크탑썸네일 resolvePart 와 같은 글자', () => {
  // [분류, ERP 이름, 다나와 이름, 썸네일에 넣는 수량(램은 대당 개수)]
  const cases = [
    ['gpu', 'DESK VGA 지포스 RTX5060 Ti DUAL D7 8GB 이엠텍(PALIT) #', 'PALIT 지포스 RTX 5060 Ti DUAL D7 8GB 이엠텍', 1],
    ['gpu', 'DESK VGA SAPPHIRE 라데온 RX 9070 XT PULSE D6 16GB #', 'SAPPHIRE 라데온 RX 9070 XT PULSE D6 16GB', 1],
    ['mb', '메인보드 GIGABYTE B850M GAMING X WIFI6E #', 'GIGABYTE B850M GAMING X WIFI6E 제이씨현', 1],
    ['mb', '메인보드 ASUS B850M MAX GAMING WIFI STCOM #', 'ASUS B850M MAX GAMING WIFI STCOM', 1],
    ['ram', 'DESK RAM 타무즈 DDR5-5600 CL46 (16GB) #', '타무즈 DDR5-5600 CL46 (16GB)', 2],
    ['ram', 'DESK RAM ESSENCORE KLEVV DDR5-5600 CL46 파인인포 (24GB) #', 'ESSENCORE KLEVV DDR5-5600 CL46 파인인포 (24GB)', 2],
    ['ssd', 'SSD SK하이닉스 PVC10 M.2 NVMe 1TB #', 'SK하이닉스 PVC10 M.2 NVMe 벌크 (1TB)', 1],
    ['ssd', 'SSD 삼성전자 990 PRO M.2 NVMe (1TB) #', '삼성전자 990 PRO M.2 NVMe (1TB)', 1],
    ['case', 'DESK CASE DAVEN D7 MESH 세븐팬 (블랙) #', 'DAVEN D7 Mesh 세븐팬 (블랙)', 1],
    ['case', 'DESK CASE darkFlash DMO11 블랙 #', 'darkFlash DMO11 (블랙)', 1],
  ];
  for (const [type, erpName, danawaName, qty] of cases) {
    const thumb = ThumbMatcher.resolvePart(type, erpName, qty, { [type]: [danawaName] });
    assert.notEqual(thumb.status, 'unmatched', `썸네일도 짝을 찾아야 비교가 됨: ${erpName}`);
    const { groups } = loadOne(type, erpName);
    SB.attachCatalog(groups, { [SB.CATALOG_SLUG[type]]: [{ product_code: '1', product_name: danawaName, image_url: '', spec: '' }] });
    SB.deriveSpecs(groups);
    const g = groups.find((x) => x.type === type);
    assert.ok(g && g.danawa, `엔진도 짝을 찾아야 함: ${erpName}`);
    assert.equal(SB.displayName(type, g, O()), thumb.text, erpName);
  }
});

test('상품명: 다나와 짝이 없으면 데스크탑썸네일 원문 정리본과 같음', () => {
  const cases = [
    ['ram', 'DESK RAM CORSAIR DDR5-5600 CL40 VENGEANCE 16GB GREY #', 2],
    ['ram', 'DESK RAM PNY DDR5-5600 AMD 16GB (수입-벌크) #', 2],
    ['ssd', 'SSD KingBank KP270 M.2 NVMe 2TB #', 1],
    ['gpu', 'DESK VGA 지포스 RTX5070 12G VENTUS 2X OC(MSI) #', 1],
    ['mb', '메인보드 ASRock B760 Pro RS D5 디앤디컴', 1],
    ['case', 'DESK CASE NZXT H510 FLOW 블랙 #', 1],
  ];
  // 썸네일이 못 걷는 포장 괄호(수입-벌크)만 더 걷는다 — 다나와 짝이 있을 때와 같은 모양이 되도록
  const extra = (text) => text.replace(/\s*\((?:수입|벌크|정품|병행|수입-벌크|멀티팩)\)/g, '');
  for (const [type, erpName, qty] of cases) {
    const thumb = ThumbMatcher.resolvePart(type, erpName, qty, {});
    const { groups } = loadOne(type, erpName);
    SB.deriveSpecs(groups);
    const g = groups.find((x) => x.type === type);
    assert.equal(SB.displayName(type, g, O()), extra(thumb.text), erpName);
  }
});

test('상품명: 썸네일이 안 다루는 사내 표기(쿨러·파워 접두어, PC4 속도, (BLACK), 16GB*2)도 정리', () => {
  const name = (type, erpName) => {
    const { groups } = loadOne(type, erpName);
    SB.deriveSpecs(groups);
    return SB.displayName(type, groups.find((x) => x.type === type), O());
  };
  assert.equal(name('cooler', 'CPU쿨러 리안리 GALAHAD AIO 240 UNI FAN SL Edition (BLACK) #'), '리안리 GALAHAD AIO 240 UNI FAN SL Edition (블랙)');
  assert.equal(name('cooler', '수냉쿨러 에너맥스 LIQMAX III ARGB 360 블랙 #'), '에너맥스 LIQMAX III ARGB 360 블랙');
  assert.equal(name('case', 'DESK DACE 리안리 LANCOOL 215 블랙 #'), '리안리 LANCOOL 215 블랙');
  assert.equal(name('ram', '삼성 DDR4 8GB PC4-25600 (8GB x 1)'), '삼성 DDR4-3200 (16GB(8GBx2))');
  assert.equal(name('ram', 'PNY XLR8 Gaming DDR5-6000 CL36 (16GB*2)수입'), 'PNY XLR8 Gaming DDR5-6000 CL36 (32GB(16GBx2))');
});

test('상품명: CPU — 썸네일 정식 표기, ERP 오기는 다나와 이름으로 바로잡고 PRO 는 살림', () => {
  const cpu = (erpName, chip, danawaName) => {
    const { groups } = load([['WD03-1', erpName, 3, chip]], [], [['WD03-1', '', 'CPU', chip]]);
    if (danawaName) SB.attachCatalog(groups, { cpu: [{ product_code: '1', product_name: danawaName, image_url: '', spec: '' }] });
    SB.deriveSpecs(groups);
    return SB.displayName('cpu', groups[0], O());
  };
  assert.equal(cpu('DESK CPU intel i5-14400F #', 'i5-14400F'), ThumbMatcher.formatCpuName('DESK CPU intel i5-14400F #').name);
  assert.equal(cpu('DESK CPU 인텔 코어 울트라5 시리즈2 225 (애로우레이크) 정품트레이 #', 'Ultra 5 225'), 'Intel® Core™ Ultra 5 225');
  assert.equal(cpu('DESK CPU AMD 라이젠7-6세대 9950X3D (그래니트 릿지) #', '라이젠9 9950X3D', 'AMD 라이젠9-6세대 9950X3D (그래니트 릿지) (정품)'), 'AMD Ryzen™ 9 9950X3D');
  assert.equal(cpu('AMD 라이젠 7 PRO 4750G #', '라이젠7 PRO 4750G'), 'AMD Ryzen™ 7 PRO 4750G');
  assert.equal(cpu('DESK AMD 라이젠5 PRO 7645 #', '라이젠5 PRO 7645'), 'AMD Ryzen™ 5 PRO 7645');
});

test('검색: 코드·상품명, 띄어쓰기·대소문자 무시', () => {
  const groups = shop();
  assert.equal(SB.search(groups, 'psu', 'gps1300').length, 1);
  assert.equal(SB.search(groups, 'ssd', 'kp 270')[0].name.includes('KP270'), true);
  assert.equal(SB.search(groups, 'cpu', '9800x3d').length, 1);
  assert.equal(SB.search(groups, 'cpu', '').length, 1);
});

/* ---------- 균형(어색한 조합 막기) ---------- */
test('균형: 보급·중급 CPU에 최상급 X870E 보드, 인텔 K 아닌 CPU에 Z 보드는 제외', () => {
  const x870e = part('mb', '메인보드 ASRock X870E Nova WiFi #', { spec: 'AMD(소켓AM5) / AMD X870E / DDR5 / ATX (30.5x24.4cm)' });
  const b850 = part('mb', '메인보드 ASRock B850 Pro-A WiFi #', { spec: 'AMD(소켓AM5) / AMD B850 / DDR5 / ATX (30.5x24.4cm)' });
  const cpu9600 = part('cpu', 'DESK CPU AMD 라이젠5-6세대 9600X (그래니트 릿지) #', { chip: '라이젠5 9600X' });
  assert.equal(ok('mb', x870e, { cpu: cpu9600 }), false);
  assert.equal(ok('mb', b850, { cpu: cpu9600 }), true);
  assert.equal(ok('mb', x870e, { cpu: CPU9800() }), true);
  const z790 = part('mb', '메인보드 ASUS PRIME Z790-P D5 #', { spec: 'Intel(소켓1700) / Intel Z790 / DDR5 / ATX (30.5x24.4cm)' });
  const k = part('cpu', 'DESK CPU intel i5-14600K #', { chip: 'i5-14600K' });
  assert.equal(ok('mb', z790, { cpu: CPU14400F() }), false);
  assert.equal(ok('mb', z790, { cpu: k }), true);
});

test('균형: 쿨러 — 최대 전력 85%, 최상급 CPU에 약한 공랭, 보급 CPU에 수랭, 중급 CPU에 360 수랭', () => {
  const air = (tdp) => part('cooler', `CPU쿨러 테스트 ${tdp}W #`, { chip: '공랭쿨러', spec: `CPU 쿨러 / 공랭 / TDP: ${tdp}W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4 / 높이: 155mm` });
  const aio = (mm) => part('cooler', `수냉쿨러 테스트 ${mm} #`, { chip: '수랭쿨러', spec: `CPU 쿨러 / 수랭 / 라디에이터: ${mm}mm / TDP: 300W / 인텔 소켓: LGA1851, LGA1700 / AMD 소켓: AM5, AM4` });
  const i9 = part('cpu', 'DESK CPU intel i9-14900K #', { chip: 'i9-14900K', spec: '인텔(소켓1700) / PBP-MTP: 125-253W' });
  assert.equal(ok('cooler', air(200), { cpu: i9 }), false);   // 253W × 0.85 = 215W
  assert.equal(ok('cooler', air(230), { cpu: i9 }), true);
  assert.equal(ok('cooler', air(160), { cpu: CPU9800() }), false); // 최상급엔 200W 이상 공랭
  assert.equal(ok('cooler', air(220), { cpu: CPU9800() }), true);
  const r5600 = part('cpu', 'DESK CPU AMD 라이젠5 5600 #', { chip: '라이젠5 5600' });
  assert.equal(ok('cooler', aio(240), { cpu: r5600 }), false);  // 보급 CPU에 수랭
  assert.equal(ok('cooler', aio(360), { cpu: CPU14400F() }), false); // 중급 CPU에 360
  assert.equal(ok('cooler', aio(240), { cpu: CPU14400F() }), true);
});

test('용량 자동: 그래픽카드 급에 맞춰 램·SSD (첫 값이 선호), 고정하면 그 값만', () => {
  const gpu = (n, sp) => part('gpu', n, { spec: sp });
  const p = (g, over) => SB.capPlan({ gpu: g }, O(over));
  assert.deepEqual(p(SB.NONE_GPU), { ram: [16, 32], ssd: [500, 1000] });
  assert.deepEqual(p(gpu('X RTX 5060 8GB', 'RTX 5060 / 550W 이상')), { ram: [16, 32], ssd: [500, 1000] });
  assert.deepEqual(p(gpu('X RTX 5070 12GB', 'RTX 5070 / 650W 이상')), { ram: [32, 48, 16], ssd: [1000, 2000] });
  assert.deepEqual(p(gpu('X RTX 5070 Ti 16GB', 'RTX 5070 Ti / 750W 이상')), { ram: [32, 48, 64], ssd: [2000, 1000] });
  assert.deepEqual(p(gpu('X RTX 5090 32GB', 'RTX 5090 / 1000W 이상')), { ram: [64, 48, 32], ssd: [2000, 1000] });
  assert.deepEqual(p(SB.NONE_GPU, { ramGB: 32, ssdGB: 1000 }), { ram: [32], ssd: [1000] });
});

test('최소 대수: 그만큼 못 만드는 부품은 목록·조합에서 빠지고 까닭이 남음', () => {
  const groups = shop();
  assert.match(pick1(groups, 'salesAsc', {}, { minUnits: 5 }).build.mb.name, /B850 Pro-A/); // 8대 ≥ 5
  const X = SB.prepare(groups, O({ minUnits: 10 }));
  assert.match(SB.topBuilds(X, {}, 'salesAsc', 1).builds[0].build.mb.name, /B850M DS3H/); // 8대 < 10
  assert.match(SB.whyOut(X, {}, 'mb', groups[2]).join(' '), /최소 10대/);
});

/* ---------- 단계 필터 ---------- */
function shop2() {
  const groups = shop();
  groups.push(part('gpu', 'DESK VGA GIGABYTE 지포스 RTX 5070 Ti WINDFORCE OC 16GB #', { stock: 40, sales: 0, spec: 'RTX 5070 Ti / 750W 이상 / 가로(길이): 300mm' }));
  for (const n of ['앱코 U30 (블랙)', '마이크로닉스 WIZMAX 빅타워 (블랙)']) groups.push(part('case', `DESK CASE ${n} #`, { stock: 30, sales: 0, spec: 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 380mm / CPU쿨러 높이: 165mm / 미들타워 / 지원파워규격: 표준-ATX' }));
  groups.push(part('cpu', 'DESK CPU AMD 라이젠5-6세대 9600X (그래니트 릿지) #', { chip: '라이젠5 9600X', stock: 20, sales: 4 }));
  groups.push(part('cooler', 'CPU쿨러 3RSYS Socoool RC1900 ARGB (BLACK) #', { chip: '공랭쿨러', stock: 30, sales: 0, spec: 'CPU 쿨러 / 공랭 / TDP: 220W / 인텔 소켓: LGA1700 / AMD 소켓: AM5, AM4 / 높이: 155mm' }));
  return groups;
}

test('필터: 고를수록 남은 조합이 줄고, 아무 단계나 골라도 됨(1·5만, 2·4만)', () => {
  const groups = shop2();
  const X = SB.prepare(groups, O());
  const all = SB.countSpace(X, {}).total;
  const cpu = groups[0], mb = groups.find((g) => /Pro-A/.test(g.name)), gpu = groups.find((g) => /5070 Ti/.test(g.name)), psu = groups.find((g) => g.type === 'psu' && /850/.test(g.name));
  const c1 = SB.countSpace(X, { cpu }).total, c12 = SB.countSpace(X, { cpu, mb }).total;
  assert.ok(all > c1 && c1 > c12 && c12 > 0, `${all} > ${c1} > ${c12}`);
  for (const picks of [{ cpu, psu }, { mb, gpu }]) {
    const sp = SB.countSpace(X, picks);
    assert.ok(sp.total > 0 && sp.total < all);
    const r = SB.topBuilds(X, picks, 'salesAsc', 50).builds;
    assert.equal(r.length, Math.min(50, sp.total));
    for (const x of r) { for (const [t, g] of Object.entries(picks)) assert.equal(x.build[t], g); assert.ok(allOk(x.build)); }
  }
});

test('필터: 부품별 조합 수를 더하면 칸마다 남은 조합 수와 같음, 0인 부품은 고른 것과 안 맞음', () => {
  const groups = shop2();
  const X = SB.prepare(groups, O());
  const picks = { cpu: groups[0] };
  const sp = SB.countSpace(X, picks);
  for (const t of ['cpu', ...SB.ORDER]) assert.equal(sp.n[t].reduce((a, b) => a + b, 0), sp.total, t);
  const i = X.dom.case.findIndex((g) => /스텔라 미니/.test(g.name));
  assert.equal(sp.n.case[i], 0); // 미니 케이스(쿨러 150mm)에 들어갈 쿨러가 없음(159·155mm)
});

test('정렬: 네 가지 순서 — 판매량 합·만들 수 있는 대수, 부품 목록도 같은 기준', () => {
  const groups = shop2();
  const X = SB.prepare(groups, O());
  const seq = (sort) => SB.topBuilds(X, {}, sort, 30).builds;
  const mono = (arr, f) => arr.every((x, i) => i === 0 || f(arr[i - 1], x));
  assert.ok(mono(seq('salesDesc'), (a, b) => a.sales > b.sales || (a.sales === b.sales && a.units >= b.units)));
  assert.ok(mono(seq('salesAsc'), (a, b) => a.sales < b.sales || (a.sales === b.sales && a.units >= b.units)));
  assert.ok(mono(seq('stockDesc'), (a, b) => a.units > b.units || (a.units === b.units && a.sales <= b.sales)));
  assert.ok(mono(seq('stockAsc'), (a, b) => a.units < b.units || (a.units === b.units && a.sales <= b.sales)));
  const ssd = groups.filter((g) => g.type === 'ssd');
  assert.match(SB.sortParts('ssd', ssd, 'salesDesc', O())[0].name, /Predator/);
  assert.match(SB.sortParts('ssd', ssd, 'stockAsc', O())[0].name, /KP270/);
  assert.deepEqual(Object.keys(SB.SORTS), ['salesDesc', 'salesAsc', 'stockDesc', 'stockAsc']);
  assert.deepEqual(SB.STEPS.map((s) => `${s.no}${s.type}`), ['1cpu', '2mb', '2-2case', '3ram', '3ssd', '4gpu', '4-2cooler', '5psu']);
});

// 무작위 작은 재고 — 스펙을 직접 넣어 규칙 가지를 골고루 건드린다
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function fuzzShop(seed, per) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], chance = (p) => r() < p;
  const fam = pick(['am5', 'lga1700', 'lga1851']);
  const groups = [];
  const add = (type, i, spec) => groups.push({ key: `${type}:${i}`, type, name: `${type} ${i}`, codes: [], stock: 1 + Math.floor(r() * 12), sales: chance(0.4) ? 0 : Math.floor(r() * 6), spec });
  const COLOR = () => pick([null, null, 'white', 'black']);
  for (let i = 0; i < per; i++) {
    const tdp = pick([65, 105, 120, 125, 170]);
    add('cpu', i, { vendor: fam === 'am5' ? 'amd' : 'intel', platform: chance(0.08) ? null : fam === 'am5' ? pick(['r7000', 'r9000']) : fam === 'lga1700' ? pick(['i12', 'i13', 'i14']) : 'u200', socket: fam === 'am5' ? 'AM5' : fam === 'lga1700' ? 'LGA1700' : 'LGA1851', tier: 1 + Math.floor(r() * 4), igpu: pick([true, false, true, null]), tdp, power: pick([tdp, 150, 180, 253]), short: `C${i}${chance(0.4) ? 'K' : ''}` });
  }
  for (let i = 0; i < per; i++) add('mb', i, { chipset: `X${i}`, gen: chance(0.06) ? null : pick(fam === 'am5' ? ['600a', '800a'] : fam === 'lga1700' ? ['600i', '700i'] : ['800i']), ddr: fam === 'lga1700' ? pick(['DDR4', 'DDR5']) : 'DDR5', form: pick(['ATX', 'M-ATX', 'M-ITX']), entry: chance(0.3), flagship: chance(0.2), oc: chance(0.3), color: COLOR(), maxMem: pick([null, 64, 128, 256]), video: pick([true, true, false, null]) });
  for (let i = 0; i < per; i++) add('ram', i, { ddr: pick(['DDR5', 'DDR5', 'DDR4']), stickGB: pick([8, 16, 16, 24, 32]), perUnit: pick([1, 2]), noUltra: chance(0.15), color: COLOR() });
  const SCORE = { RTX5060: 2, RTX5060TI: 2.5, RTX5070: 3, RTX5070TI: 4, RTX5080: 4.5, RTX5090: 5, RX9060XT: 2.5, RX9070XT: 4, GTX1650: 1 };
  const PSU = { RTX5060: 550, RTX5060TI: 600, RTX5070: 650, RTX5070TI: 750, RTX5080: 850, RTX5090: 1000, RX9060XT: 600, RX9070XT: 750, GTX1650: 300 };
  for (let i = 0; i < per; i++) {
    const model = pick(Object.keys(SCORE)), p16 = chance(0.4);
    add('gpu', i, { model: chance(0.05) ? null : model, vram: 16, score: SCORE[model], psuW: chance(0.1) ? null : PSU[model], length: pick([null, 250, 300, 340]), color: COLOR(), pin8: p16 ? 0 : pick([null, 1, 2, 3]), pin16: p16, adapter: chance(0.7) });
  }
  for (let i = 0; i < per; i++) add('case', i, { boards: chance(0.05) ? null : pick([['ATX', 'M-ATX', 'M-ITX'], ['M-ATX', 'M-ITX'], ['M-ITX']]), gpuMax: pick([null, 300, 330, 400]), coolerMax: pick([null, 150, 170]), psus: pick([['ATX'], ['ATX', 'SFX'], null]), size: pick(['미들타워', '미니타워', '큐브', null]), radMax: pick([null, 240, 360]), psuLen: pick([null, 150, 170, 200]), color: COLOR() });
  for (let i = 0; i < per; i++) {
    const aio = chance(0.35);
    add('cooler', i, { kind: aio ? 'aio' : 'air', tdp: pick([null, 65, 150, 220, 280]), sockets: chance(0.06) ? null : pick([['AM5', 'AM4', 'LGA1700', 'LGA1851'], ['AM5', 'AM4'], ['LGA1700', 'LGA1851']]), height: aio ? null : pick([null, 150, 160, 175]), radiator: aio ? pick([240, 360]) : null, color: COLOR() });
  }
  for (let i = 0; i < per; i++) {
    const p8 = pick([null, 1, 2, 3, 4]);
    add('psu', i, { watt: chance(0.04) ? null : pick([400, 500, 600, 700, 750, 850, 1000, 1300]), form: pick(['ATX', 'ATX', 'SFX']), color: COLOR(), pcie8: p8, pcie16: p8 == null ? null : pick([0, 1]), depth: pick([null, 140, 160, 180]) });
  }
  for (let i = 0; i < per; i++) add('ssd', i, { capGB: chance(0.05) ? null : pick([500, 1000, 2000]), iface: 'Gen4' });
  return groups;
}
const T8 = ['cpu', 'mb', 'ram', 'gpu', 'case', 'cooler', 'psu', 'ssd'];
// 정답: 8칸을 전부 늘어놓고 칸마다 compatible(칸, 부품, 나머지 7칸) — 화면 '구성 결과'와 같은 판정
function bruteAll(groups, opts, picks) {
  const dom = {};
  for (const t of T8) dom[t] = (t === 'gpu' ? [SB.NONE_GPU] : []).concat(groups.filter((g) => g.type === t)).filter((g) => !picks[t] || picks[t] === g);
  const min = Math.max(1, opts.minUnits || 1), all = [], cur = {};
  (function rec(i) {
    if (i === T8.length) {
      for (const t of T8) { if (!cur[t].none && SB.capOf(t, cur[t], opts) < min) return; if (!SB.compatible(t, cur[t], restOf(cur, t), opts).ok) return; }
      all.push({ ...cur });
      return;
    }
    for (const g of dom[T8[i]]) { cur[T8[i]] = g; rec(i + 1); }
  })(0);
  return all;
}
function comboKey(b, sort, opts) {
  return SB.SORTS[sort].keys.map(([m, d]) => d * T8.reduce((v, t) => (m === 'sales' ? v + (b[t].none ? 0 : b[t].sales || 0) : Math.min(v, SB.capOf(t, b[t], opts))), m === 'sales' ? 0 : Infinity));
}
const keyCmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

test('필터 검증: 작은 재고 수백 벌을 8칸 전부 늘어놓은 답과 — 남은 조합 수·부품별 조합 수·정렬 순서가 모두 같음', () => {
  const OPTS = [{}, { color: false }, { gen: 'adjacent' }, { gpuTier: false }, { ramGB: 32 }, { ssdGB: 1000 }, { minUnits: 3 }, { color: false, gpuTier: false, gen: 'adjacent' }];
  let cases = 0, nonzero = 0;
  for (let seed = 1; seed <= 14; seed++) {
    const groups = fuzzShop(seed * 7919, 3);
    for (const over of OPTS) {
      const opts = O(over), X = SB.prepare(groups, opts), r = rng(seed * 31 + cases);
      const pickSets = [{}];
      for (let p = 0; p < 2; p++) { const ps = {}; for (const t of T8) if (r() < 0.25) { const c = groups.filter((g) => g.type === t); ps[t] = t === 'gpu' && r() < 0.3 ? SB.NONE_GPU : c[Math.floor(r() * c.length)]; } pickSets.push(ps); }
      for (const picks of pickSets) {
        cases++;
        const truth = bruteAll(groups, opts, picks), sp = SB.countSpace(X, picks), tag = `seed ${seed} ${JSON.stringify(over)} picks ${Object.keys(picks)}`;
        if (truth.length) nonzero++;
        assert.equal(Math.round(sp.total), truth.length, tag);
        for (const t of T8) {
          const exp = new Map();
          for (const b of truth) exp.set(b[t].key, (exp.get(b[t].key) || 0) + 1);
          X.dom[t].forEach((g, i) => assert.equal(Math.round(sp.n[t][i]), exp.get(g.key) || 0, `${tag} ${t} ${g.key}`));
          for (const k of exp.keys()) assert.ok(X.at[t].has(k), `${tag} ${t} ${k} 빠짐`);
        }
        for (const sort of Object.keys(SB.SORTS)) {
          const want = truth.map((b) => comboKey(b, sort, opts)).sort(keyCmp).slice(0, 12);
          for (const enumMax of [undefined, 0]) { // 전부 늘어놓기 / 탐색 두 길 다
            const got = SB.topBuilds(X, picks, sort, 12, sp, enumMax).builds;
            assert.equal(got.length, want.length, `${tag} ${sort}`);
            got.forEach((x, i) => { assert.ok(allOk(x.build, opts), `${tag} ${sort} #${i}`); assert.deepEqual(comboKey(x.build, sort, opts), want[i], `${tag} ${sort} #${i}`); });
          }
        }
      }
    }
  }
  assert.ok(nonzero >= 20, `조합이 있는 경우가 너무 적음(${nonzero}/${cases})`);
});

test('까닭: 빠진 부품은 조건 → 고른 부품과 안 맞음 → 나머지 칸 순서로 알려줌', () => {
  const groups = shop2();
  const X = SB.prepare(groups, O());
  const mini = groups.find((g) => /스텔라 미니/.test(g.name)), proA = groups.find((g) => /Pro-A/.test(g.name));
  assert.match(SB.whyOut(X, { mb: proA }, 'case', mini).join(' '), /M-ATX|ATX 보드/);
  assert.match(SB.whyOut(X, {}, 'case', mini).join(' '), /나머지 칸/);
  const white = part('case', 'DESK CASE 화이트 케이스 (화이트) #', { spec: 'ATX 케이스 / 지원보드규격: ATX, M-ATX, M-ITX / VGA 길이: 400mm / CPU쿨러 높이: 170mm / 미들타워 / 지원파워규격: 표준-ATX' });
  const black = groups.find((g) => /RC1900/.test(g.name));
  const X2 = SB.prepare(groups.concat(white), O());
  assert.match(SB.whyOut(X2, { cooler: black }, 'case', white).join(' '), /색 안 맞음/);
});

test('대표이미지: 썸네일 줄(GPU·SSD·MEMORY·M/B·CPU)과 파일 이름, 내장그래픽이면 GPU 줄 없음', () => {
  const groups = shop();
  const b = pick1(groups).build;
  assert.deepEqual(SB.thumbRows(b, O()).map((r) => r.label), ['GPU', 'SSD', 'MEMORY', 'M/B', 'CPU']);
  assert.deepEqual(SB.thumbRows(b, O(), (t) => `이름-${t}`).map((r) => r.text), ['이름-gpu', '이름-ssd', '이름-ram', '이름-mb', '이름-cpu']);
  assert.equal(SB.thumbFileName(b, O()), '9800X3D_RX9070XT_32GB');
  const igpu = { ...b, gpu: SB.NONE_GPU };
  assert.deepEqual(SB.thumbRows(igpu, O()).map((r) => r.label), ['SSD', 'MEMORY', 'M/B', 'CPU']);
});

test('대표이미지: stock-build.html 의 렌더 부분이 데스크탑 썸네일과 한 글자도 다르지 않음', () => {
  const thumb = fs.readFileSync(path.join(__dirname, '../plugins/desktop-thumbnail.html'), 'utf8').replace(/\r\n/g, '\n');
  const mine = fs.readFileSync(path.join(__dirname, '../plugins/stock-build.html'), 'utf8').replace(/\r\n/g, '\n');
  const start = 'const W = 1000, H = 1000;', end = 'const r = (n) => Math.round(Number(n) * 100) / 100;';
  const a = thumb.indexOf(start), b = thumb.indexOf(end, a) + end.length;
  assert.ok(a > 0 && b > a);
  const m1 = mine.indexOf('/* <<<THUMB_RENDER>>> */\n') + '/* <<<THUMB_RENDER>>> */\n'.length;
  const m2 = mine.indexOf('\n/* <<<THUMB_RENDER_END>>> */');
  assert.ok(m1 > 30 && m2 > m1);
  assert.ok(mine.slice(m1, m2) === thumb.slice(a, b), '렌더 부분이 달라졌어요 — desktop-thumbnail.html 에서 다시 옮기세요');
  const oswald = thumb.split('\n').find((l) => l.startsWith("@font-face{font-family:'Oswald'"));
  assert.ok(oswald && mine.includes(oswald), 'Oswald 폰트 줄이 같아야 함');
});
