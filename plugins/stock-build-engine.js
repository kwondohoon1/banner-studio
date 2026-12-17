/* 재고구성 엔진 — 부품 재고 엑셀 + 다나와 카탈로그 → 호환·세대 맞춘 구성과 가능 대수.
 * 브라우저에서는 window.StockBuild, node 에서는 require() 로 쓴다 (tests/stock-build-engine.test.js).
 * 화면·그림은 plugins/stock-build.html 이 맡고, 여기는 판단만 한다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StockBuild = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ======================= 상수 ======================= */
  const TYPES = ['cpu', 'cooler', 'gpu', 'ram', 'mb', 'ssd', 'case', 'psu']; // 이미지 칸 순서(데스크탑부품 플러그인과 같음)
  const ORDER = ['gpu', 'mb', 'ram', 'case', 'cooler', 'psu', 'ssd'];       // CPU 말고 구성 칸
  const TYPE_LABEL = { cpu: 'CPU', cooler: '쿨러', gpu: 'VGA', ram: 'RAM', mb: 'M/B', ssd: 'SSD', case: 'CASE', psu: 'POWER' };
  const CATALOG_SLUG = { cpu: 'cpu', mb: 'motherboard', ram: 'ram', gpu: 'gpu', ssd: 'ssd', case: 'case', cooler: 'cooler', psu: 'power' };
  const DEFAULT_OPTS = Object.freeze({ gen: 'strict', color: true, ramGB: 'auto', ssdGB: 'auto', gpuTier: true, warehouse: '100', minUnits: 1 });
  const NONE_GPU = Object.freeze({ key: 'gpu:none', type: 'gpu', none: true, name: '내장그래픽', codes: [], stock: Infinity, sales: 0, chip: '', danawa: null, spec: Object.freeze({}) });

  // CPU 플랫폼 → 맞는 보드 세대. strict = 같은 세대만, adjacent = 같은 소켓의 바로 앞뒤 세대까지
  const GEN_TABLE = {
    i10: { strict: ['400i'], adjacent: ['400i', '500i'] },
    i11: { strict: ['500i'], adjacent: ['400i', '500i'] },
    i12: { strict: ['600i'], adjacent: ['600i', '700i'] },
    i13: { strict: ['700i'], adjacent: ['600i', '700i'] },
    i14: { strict: ['700i'], adjacent: ['600i', '700i'] },
    u200: { strict: ['800i'], adjacent: ['800i'] },
    r3000g: { strict: ['300a', '400a'], adjacent: ['300a', '400a'] },
    r3000: { strict: ['500a'], adjacent: ['400a', '500a'] },
    r4000g: { strict: ['500a'], adjacent: ['400a', '500a'] },
    r5000: { strict: ['500a'], adjacent: ['400a', '500a'] },
    r7000: { strict: ['600a'], adjacent: ['600a', '800a'] },
    r8000: { strict: ['600a'], adjacent: ['600a', '800a'] },
    r9000: { strict: ['800a'], adjacent: ['600a', '800a'] },
  };
  const GEN_SOCKET = { '300a': 'AM4', '400a': 'AM4', '500a': 'AM4', '600a': 'AM5', '800a': 'AM5', '400i': 'LGA1200', '500i': 'LGA1200', '600i': 'LGA1700', '700i': 'LGA1700', '800i': 'LGA1851' };
  const PLATFORM_DDR = { r3000g: 'DDR4', r3000: 'DDR4', r4000g: 'DDR4', r5000: 'DDR4', r7000: 'DDR5', r8000: 'DDR5', r9000: 'DDR5', u200: 'DDR5', i10: 'DDR4', i11: 'DDR4' };

  // 그래픽카드 급(점수)과 권장 파워(다나와 요약이 없을 때). 점수: 1 보급 … 5 최상급
  const GPU_SCORE = {
    GTX1650: 1, GTX1660: 1.5, GTX1660SUPER: 1.5, GTX1660TI: 1.5, RTX3050: 1, RTX3060: 2, RTX3060TI: 2.5, RTX3070: 3,
    RTX4060: 2, RTX4060TI: 2.5, RTX4070: 3, RTX4070SUPER: 3.5, RTX4070TI: 3.5, RTX4080: 4.5, RTX4090: 5,
    RTX5050: 1.5, RTX5060: 2, RTX5060TI: 2.5, RTX5070: 3, RTX5070TI: 4, RTX5080: 4.5, RTX5090: 5,
    RX6600: 1.5, RX7600: 2, RX7700XT: 2.5, RX7800XT: 3, RX9060XT: 2.5, RX9070GRE: 3, RX9070: 3.5, RX9070XT: 4,
  };
  const GPU_PSU = {
    GTX1650: 300, GTX1660: 450, GTX1660SUPER: 450, GTX1660TI: 450, RTX3050: 550, RTX3060: 550, RTX3060TI: 600, RTX3070: 650,
    RTX4060: 550, RTX4060TI: 550, RTX4070: 650, RTX4070SUPER: 650, RTX4070TI: 700, RTX4080: 750, RTX4090: 850,
    RTX5050: 550, RTX5060: 550, RTX5060TI: 600, RTX5070: 650, RTX5070TI: 750, RTX5080: 850, RTX5090: 1000,
    RX6600: 500, RX7600: 550, RX7700XT: 700, RX7800XT: 700, RX9060XT: 600, RX9070GRE: 650, RX9070: 650, RX9070XT: 750,
  };
  // CPU 급별로 어울리는 그래픽카드 점수 범위 (급 맞추기)
  const GPU_RANGE = { 1: [1, 2.5], 2: [2, 4], 3: [2.5, 5], 4: [3, 5] };

  // 이름 정리용 낱말
  const DISTRIBUTORS = ['대원씨티에스', '대원CTS', '피씨디렉트', '제이씨현', '인텍앤컴퍼니', 'STCOM', '디앤디컴', '디앤디', '에즈윈', '코잇', '이엠텍', '서린씨앤아이', '서린', '파인인포', '웨이코스', '도우정보', '아이티엔조이', '마이크로닉스코리아'];
  const PACKAGING = ['정품트레이', '국내정품', '병행수입', '병행벌크', '멀티팩', '밸류팩', '정품', '벌크', '병행', '수입', '트레이', '국내'];
  const ERP_PREFIX = /^(?:(?:DESK|NOTE|DACE|CPU쿨러|타워쿨러|수냉쿨러|수랭쿨러|쿨러|CPU|RAM|VGA|GPU|SSD|HDD|CASE|POWER|M\/B|메인보드|그래픽카드|파워|케이스)\s+)+/i;
  const VARIANT_NOISE = /해외구매|해외직구|중고|리퍼|전시상품/;

  /* ======================= 작은 도구 ======================= */
  const str = (v) => (v == null ? '' : String(v)).trim();
  const up = (v) => str(v).toUpperCase();
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const uniq = (a) => [...new Set(a)];
  function firstNum(text, re) { const m = String(text || '').match(re); return m ? Number(m[1]) : null; }

  function parseCSV(text) {
    const rows = []; let row = []; let field = ''; let quoted = false;
    const s = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
        continue;
      }
      if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  function csvObjects(text) {
    const rows = parseCSV(text); if (!rows.length) return [];
    const head = rows[0].map(str);
    return rows.slice(1).filter((r) => r.some((v) => v !== '')).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : r[i]])));
  }

  /* ======================= 엑셀 읽기 ======================= */
  function findHeader(rows, needles) {
    for (let r = 0; r < Math.min(rows.length, 20); r++) {
      const row = (rows[r] || []).map(str);
      if (needles.every((n) => row.some((h) => h === n || h.includes(n)))) return r;
    }
    return -1;
  }
  function colOf(head, ...names) {
    for (const n of names) { const i = head.findIndex((h) => h === n); if (i >= 0) return i; }
    for (const n of names) { const i = head.findIndex((h) => h.includes(n)); if (i >= 0) return i; }
    return -1;
  }

  const MAP_TYPE = { CPU: 'cpu', 메인보드: 'mb', RAM: 'ram', VGA: 'gpu', SSD: 'ssd', 케이스: 'case', 쿨러: 'cooler', 파워: 'psu' };
  const PREFIX_TYPE = { WD03: 'cpu', WD17: 'mb', WD05: 'ram', WD19: 'gpu', WN08: 'ssd', WD21: 'psu', WD23: 'case', WN99: 'cooler' };

  function typeOf(code, name, mapped) {
    const n = up(name);
    if (/쿠폰|리퍼|중고/.test(n)) return null;
    let type = null;
    if (mapped) {
      if (/제외|시스템쿨러|노트북/.test(mapped.chip || '')) return null;
      type = MAP_TYPE[up(mapped.cat)] || MAP_TYPE[str(mapped.cat)] || null;
      if (!type) return null; // HDD·제외 등
    } else {
      type = PREFIX_TYPE[up(code).slice(0, 4)] || null;
      if (!type && /NVME|(^|\s)SSD(\s|$)/.test(n)) type = 'ssd';
      if (!type) return null;
    }
    if (type === 'ram' && /NOTE\s*RAM|SODIMM|노트북/.test(n)) return null;
    if (type === 'cooler' && (/브라켓|브래킷|방열판|케이블|PANEL|COOLING BOX|시스템쿨러|서멀|구리스/.test(n) || !/쿨러|수냉|수랭|COOLER|AIO/.test(n))) return null;
    if (type === 'case' && /(^|[\s-])\d+U(\s|$|#)|마이닝|랙마운트/.test(n)) return null;
    if (type === 'gpu' && /라이저|RISER/.test(n)) return null;
    return type;
  }

  // 같은 제품 묶기용 낱말 — 유통사·포장·제품군 말만 다르면 같은 제품
  const GROUP_NOISE = new Set([...DISTRIBUTORS, ...PACKAGING, '지포스', 'GEFORCE', '라데온', 'RADEON', '패키지'].map(up));
  // 낱말 쪼개기: 글자·숫자 경계에서 나누되 용량·와트(2TB, 16GB, 850W)와 램 키트(16GBX2), M.2 는 한 덩어리
  function wordsOf(text) {
    return up(text).replace(/[#＃]/g, ' ').replace(/M\.2/g, 'M2').split(/[^0-9A-Z가-힣.+]+/)
      .flatMap((w) => w.match(/\d+GBX\d|\d+(?:\.\d+)?(?:TB|GB|MB|MHZ|MM|W)(?![A-Z])|(?<![A-Z])M2(?![0-9])|[A-Z]+|\d+(?:\.\d+)?|[가-힣]+/g) || []);
  }
  function colorAlias(t) {
    if (t === 'BLACK' || t === 'BK') return '블랙';
    if (t === 'WHITE') return '화이트';
    if (t === 'PINK') return '핑크';
    if (t === 'GREY' || t === 'GRAY') return '그레이';
    return t;
  }
  function groupKey(type, name) {
    const base = up(name).replace(ERP_PREFIX, '');
    return type + ':' + wordsOf(base).map(colorAlias).filter((t) => !GROUP_NOISE.has(t)).sort().join(' ');
  }

  function loadWorkbook(sheets, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    const mapping = new Map();
    const mrows = sheets.mapping || [];
    const mh = findHeader(mrows, ['상품코드', '카테고리']);
    if (mh >= 0) {
      const head = mrows[mh].map(str);
      const cCode = colOf(head, '상품코드'), cCat = colOf(head, '카테고리'), cChip = colOf(head, '칩셋');
      for (const r of mrows.slice(mh + 1)) { const code = str(r[cCode]); if (code) mapping.set(code, { cat: str(r[cCat]), chip: cChip >= 0 ? str(r[cChip]) : '' }); }
    }
    const sales = new Map();
    const urows = sheets.usage || [];
    const uh = findHeader(urows, ['상품명', '합계']);
    if (uh >= 0) {
      const head = urows[uh].map(str);
      const cCode = colOf(head, '상품코드');
      const sumCols = head.map((h, i) => (/합계/.test(h) && /데탑|컴포/.test(h) ? i : -1)).filter((i) => i >= 0);
      for (const r of urows.slice(uh + 1)) {
        if (str(r[0])) continue; // 카테고리·칩셋 머리 행
        const code = str(r[cCode >= 0 ? cCode : 1]); if (!code) continue;
        sales.set(code, (sales.get(code) || 0) + sumCols.reduce((a, i) => a + num(r[i]), 0));
      }
    }
    const srows = sheets.stock || [];
    let printedAt = '';
    for (const r of srows.slice(0, 3)) { const i = (r || []).map(str).indexOf('출력시간'); if (i >= 0) printedAt = str(r[i + 1]); }
    const sh = findHeader(srows, ['상품코드', '상품명']);
    if (sh < 0) throw new Error('재고 시트에서 상품코드·상품명 머리글을 찾지 못했습니다');
    const head = srows[sh].map(str);
    const cCode = colOf(head, '상품코드'), cName = colOf(head, '상품명'), cWh = colOf(head, '창고코드');
    const cQty = colOf(head, '가용수량') >= 0 ? colOf(head, '가용수량') : colOf(head, '수량');
    const cChip = colOf(head, '칩셋(자동)', '칩셋');
    const items = new Map();
    for (const r of srows.slice(sh + 1)) {
      const code = str(r[cCode]); const name = str(r[cName]).replace(/\s+/g, ' ');
      if (!code || !name) continue;
      if (cWh >= 0 && opts.warehouse && str(r[cWh]) !== String(opts.warehouse)) continue;
      const qty = num(r[cQty]); if (qty <= 0) continue;
      const mapped = mapping.get(code);
      const type = typeOf(code, name, mapped); if (!type) continue;
      const prev = items.get(code);
      if (prev) { prev.stock += qty; continue; }
      const stockChip = cChip >= 0 ? str(r[cChip]) : '';
      const chip = (mapped && mapped.chip) || (stockChip && stockChip !== '미등록' ? stockChip : '');
      items.set(code, { code, name, type, chip, stock: qty, sales: sales.get(code) || 0 });
    }
    const groups = new Map();
    for (const it of items.values()) {
      const key = it.type === 'cpu' && it.chip && !/기타/.test(it.chip) ? 'cpu:' + up(it.chip).replace(/\s+/g, ' ') : groupKey(it.type, it.name);
      let g = groups.get(key);
      if (!g) { g = { key, type: it.type, codes: [], name: it.name, stock: 0, sales: 0, chip: it.chip, danawa: null, spec: {} }; groups.set(key, g); }
      g.codes.push({ code: it.code, name: it.name, stock: it.stock, sales: it.sales });
      g.stock += it.stock; g.sales += it.sales;
    }
    for (const g of groups.values()) {
      g.codes.sort((a, b) => b.stock - a.stock);
      g.name = g.codes[0].name;
      if (!g.chip) g.chip = (items.get(g.codes[0].code) || {}).chip || '';
    }
    return { groups: [...groups.values()], printedAt };
  }

  /* ======================= 다나와 짝 찾기 ======================= */
  // 다나와 이름에 더 붙어 있어도 되는 말(유통사·포장·제품군). ERP 쪽에 있으면 요구 조건에서 뺀다.
  const DIST_WORDS = new Set([...DISTRIBUTORS, '디앤디', '아스크텍', '한성컴퓨터', '씨넷', '유니퀘스트', '데이븐'].map(up));
  const SURPLUS_OK = new Set([...DIST_WORDS, ...PACKAGING, '지포스', '라데온', 'AMD', 'NVIDIA', '인텔', 'INTEL', '패키지'].map(up));
  const COLOR_WORDS = new Set(['블랙', '화이트', '핑크', '그레이', '실버', '스노우', '퍼플', '블루', '레드', '그린', '민트', '베이지']);
  // 분류별로 '있어도 되고 없어도 되는' 꾸밈말 — 모델명·숫자·색은 여기에 넣지 않는다
  const SOFT_MISS = {
    gpu: new Set(['ARGB']),
    case: new Set(['강화유리', '강화', '유리', '타이탄', '글래스', 'GLASS', 'MESH', '메쉬', '아크릴', '풀', '에디션', 'EDITION', 'SCREEN']),
    psu: new Set(['모듈러', '풀모듈러', '플랫', 'EU']),
  };
  const SOFT_SURPLUS = {
    case: new Set(['강화유리', '강화', '유리', '타이탄', '글래스', 'GLASS', 'MESH', '메쉬', 'RGB', 'ARGB', '아크릴', '풀', '에디션', 'EDITION', 'SCREEN']),
    psu: new Set(['80', 'PLUS', 'GOLD', 'BRONZE', 'PLATINUM', 'STANDARD', 'TITANIUM', '모듈러', '풀모듈러', '세미모듈러', '플랫', 'ATX', 'W']),
  };
  const BRAND_ALIAS = [
    [/갤럭시/g, 'GALAX'], [/사파이어/g, 'SAPPHIRE'], [/조텍/g, 'ZOTAC'], [/기가바이트/g, 'GIGABYTE'], [/에이수스/g, 'ASUS'],
    [/컬러풀/g, 'COLORFUL'], [/이엠텍/g, '이엠텍'], [/키오시아/g, 'KIOXIA'], [/커세어/g, 'CORSAIR'], [/킹뱅크/g, 'KINGBANK'],
    [/COOLER\s*MASTER/g, '쿨러마스터'], [/LIAN\s*LI/g, '리안리'], [/에이서/g, 'ACER'], [/프레데터/g, 'PREDATOR'],
    [/벤투스/g, 'VENTUS'], [/쉐도우/g, 'SHADOW'], [/게이밍/g, 'GAMING'], [/트리오/g, 'TRIO'],
  ];

  function matchText(name, type) {
    let t = up(name).replace(ERP_PREFIX, '')
      .replace(/([A-Z0-9])([가-힣])/g, '$1 $2').replace(/([가-힣])([A-Z0-9])/g, '$1 $2')
      .replace(/PC5-(\d{5})/g, (m, n) => 'DDR5-' + Math.round(n / 8))
      .replace(/PC4-(\d{5})/g, (m, n) => 'DDR4-' + Math.round(n / 8))
      .replace(/DDR([45])\s+(\d{4})(?!\d)/g, 'DDR$1-$2')
      .replace(/M\.2/g, 'M2')
      .replace(/FULL\s*MODULAR/g, '풀모듈러')
      .replace(/(^|[^A-Z])TF(?=[^A-Z]|$)/g, '$1TRIPLE FAN')
      .replace(/GEFORCE/g, '지포스').replace(/RADEON/g, '라데온')
      .replace(/SAMSUNG|삼성\s*전자|삼성/g, '삼성전자')
      .replace(/골드/g, 'GOLD').replace(/브론즈/g, 'BRONZE').replace(/플래티넘|플레티넘/g, 'PLATINUM').replace(/스탠다드/g, 'STANDARD')
      .replace(/(^|\s)디앤디(?=\s|$)/g, '$1디앤디컴');
    for (const [re, to] of BRAND_ALIAS) t = t.replace(re, to);
    // 양쪽에서 같이 지우는 규격 말(이름마다 있었다 없었다 한다)
    t = t.replace(/UDIMM|XMP|히트\s*싱크\s*미포함|_/g, ' ');
    if (type === 'ssd') t = t.replace(/GEN\s*[345](?![0-9])/g, ' '); // 보드의 GEN5 는 모델명이라 SSD 만
    if (type === 'gpu') t = t.replace(/(?<![A-Z0-9])D[67]X?(?![A-Z0-9])/g, ' ').replace(/(?<![0-9])(\d{1,2})G(?![A-Z0-9])/g, '$1GB');
    if (type === 'psu') t = t.replace(/\(?\s*PCIE\s*5(?:\.\d)?\s*\)?/g, ' ').replace(/ATX\s*3\.\d/g, 'ATX').replace(/230\s*V/g, ' ');
    if (type === 'ram') {
      t = t.replace(/(?:(\d+)\s*GB?\s*)?\(?\s*(\d+)\s*G?B?\s*[X*×]\s*([24])\s*\)?\)?/g, (m, tot, st, n) => ` ${st * n}GB ${st}GBX${n} `)
        .replace(/\(\s*(\d+)\s*GB\s*X\s*1\s*\)/g, ' ');
    }
    return t;
  }
  function tokenSet(text) { return new Set(wordsOf(text).map(colorAlias)); }
  function cpuClassOf(text) {
    let m;
    if ((m = text.match(/(?:ULTRA|울트라)\s*([3579])/))) return { fam: 'ultra', cls: +m[1] };
    if ((m = text.match(/(?:라이젠|RYZEN)\s*([3579])/))) return { fam: 'ryzen', cls: +m[1] };
    if ((m = text.match(/(?:^|[^A-Z])I([3579])\s*-/))) return { fam: 'core', cls: +m[1] };
    if (/셀러론|CELERON|펜티엄|PENTIUM/.test(text) || /(?:^|[^A-Z0-9])G\d{4}(?![0-9])/.test(text)) return { fam: 'celeron', cls: 1 };
    return null;
  }
  function cpuModelToken(text) {
    let m;
    if ((m = text.match(/(?:ULTRA|울트라)\s*[3579]\s*(?:시리즈\s*2\s*)?(\d{3}(?:KF|K|F|T)?)/))) return m[1];
    if ((m = text.match(/(?:^|[^A-Z0-9])(G\d{4})(?![0-9])/))) return m[1];
    if ((m = text.match(/(?<![0-9A-Z])(\d{4,5}(?:X3D|XT|X|GT|GE|G|KF|KS|K|F|T)?)(?![0-9A-Z])/))) return m[1];
    return null;
  }
  function cpuRowRank(name) {
    if (/\(정품\)\s*$/.test(name) && !/멀티팩/.test(name)) return 0;
    if (/멀티팩/.test(name)) return 1;
    return 2;
  }
  function matchCpu(g, rows) {
    const src = up(`${g.chip} ${g.name}`);
    const cls = cpuClassOf(up(g.chip)) || cpuClassOf(src);
    const model = cpuModelToken(up(g.chip)) || cpuModelToken(src);
    if (!model) return null;
    const pro = /(^|[^A-Z])PRO([^A-Z]|$)/.test(src), plus = /PLUS/.test(src);
    const modelRe = new RegExp(`(?<![0-9A-Z])${model}(?![0-9A-Z])`);
    let best = null;
    for (const c of rows) {
      const t = c.text;
      if (!modelRe.test(t)) continue;
      if (/(^|[^A-Z])PRO([^A-Z]|$)/.test(t) !== pro || /PLUS/.test(t) !== plus) continue;
      if (cls) { const rc = cpuClassOf(t); if (rc && (rc.fam !== cls.fam || rc.cls !== cls.cls)) continue; }
      const rank = cpuRowRank(c.row.product_name);
      if (!best || rank < best.rank || (rank === best.rank && c.row.product_name.length < best.row.product_name.length)) best = { row: c.row, rank };
    }
    return best;
  }
  function matchPart(g, rows) {
    const type = g.type, softMiss = SOFT_MISS[type], softSurplus = SOFT_SURPLUS[type];
    const watt = type === 'psu' ? String(firstNum(g.chip, /^(\d{3,4})\s*W$/i) || '') : '';
    for (const code of g.codes) {
      const erp = matchText(code.name.replace(/\s*\(\s*([A-Z0-9 .\-]+)\s*\)\s*[#＃]?\s*$/i, ' $1 '), type);
      const all = tokenSet(erp);
      const erpDist = [...all].filter((t) => DIST_WORDS.has(t));
      const erpTokens = new Set([...all].filter((t) => !SURPLUS_OK.has(t)));
      if (!erpTokens.size) continue;
      const erpHasColor = [...erpTokens].some((t) => COLOR_WORDS.has(t));
      const erpHasCL = /CL\s?\d/.test(erp);
      let best = null;
      for (const c of rows) {
        const toks = erpHasCL ? (c.toks || (c.toks = tokenSet(c.text))) : (c.toksNoCL || (c.toksNoCL = tokenSet(c.text.replace(/CL\s?\d+(?:-\d+)*/g, ' '))));
        const rowHasColor = c.hasColor != null ? c.hasColor : (c.hasColor = [...toks].some((t) => COLOR_WORDS.has(t)));
        let ok = true, penalty = 0;
        for (const t of erpTokens) {
          if (toks.has(t)) continue;
          if (softMiss && softMiss.has(t)) { penalty += 0.4; continue; }
          if (type === 'ram' && /^[A-Z]$/.test(t)) { penalty += 0.4; continue; }
          if (t === '블랙' && !rowHasColor) { penalty += 0.3; continue; } // 색 안 적힌 다나와 판 = 기본색(블랙)
          ok = false; break;
        }
        if (!ok) continue;
        for (const t of toks) {
          if (erpTokens.has(t)) continue;
          if (SURPLUS_OK.has(t) || t === c.brand) { penalty += 0.01; continue; }
          if (!erpHasColor && t === '블랙') { penalty += 0.1; continue; } // ERP 색 없음 = 기본색. 화이트 판 사진은 쓰지 않는다
          if (softSurplus && (softSurplus.has(t) || (watt && t === watt))) { penalty += 0.3; continue; }
          ok = false; break;
        }
        if (!ok) continue;
        if (erpDist.length && !erpDist.some((d) => toks.has(d))) penalty += 0.05; // 같은 유통사 판을 먼저
        if (!best || penalty < best.penalty || (penalty === best.penalty && c.row.product_name.length < best.row.product_name.length)) best = { row: c.row, penalty };
      }
      if (best) return { ...best, erpCode: code.code };
    }
    return null;
  }
  function attachCatalog(groups, catalogs) {
    const prepared = {};
    for (const g of groups) {
      const slug = CATALOG_SLUG[g.type];
      const rows = catalogs && catalogs[slug];
      if (!rows || !rows.length) continue;
      if (!prepared[slug]) {
        prepared[slug] = rows.filter((r) => r && r.product_code && r.product_name && !VARIANT_NOISE.test(r.product_name))
          .map((r) => { const text = matchText(r.product_name, g.type); return { row: r, text, brand: wordsOf(text)[0] || '' }; });
      }
      const hit = g.type === 'cpu' ? matchCpu(g, prepared[slug]) : matchPart(g, prepared[slug]);
      g.danawa = hit ? {
        code: str(hit.row.product_code), name: str(hit.row.product_name),
        image: str(hit.row.variant_image_url) || str(hit.row.image_url), spec: str(hit.row.spec),
        fromParent: str(hit.row.image_from_parent) === '1' && !str(hit.row.variant_image_url),
        erpCode: hit.erpCode || '',
      } : null;
    }
    return groups;
  }

  /* ======================= 스펙 해석 ======================= */
  function specItems(text) { return String(text || '').split(/\s*\/\s*/).map(str).filter(Boolean); }
  function colorFromText(text) {
    const t = up(text);
    const white = /WHITE|화이트|스노우|SNOW|핑크|PINK/.test(t), black = /BLACK|블랙|(?:^|[^A-Z])BK(?:[^A-Z]|$)/.test(t);
    if (white && !black) return 'white';
    if (black && !white) return 'black';
    if (!white && !black && /(?:^|[^A-Z])ICE(?:[^A-Z]|$)/.test(t)) return 'white';
    return null;
  }
  function normForm(f) {
    const t = up(f).replace(/\s+/g, '');
    if (/^E-?ATX/.test(t)) return 'E-ATX';
    if (/^(M-?ATX|MICRO-?ATX|MATX)/.test(t)) return 'M-ATX';
    if (/^(M-?ITX|MINI-?ITX|ITX)/.test(t)) return 'M-ITX';
    if (/^MINI-?DTX/.test(t)) return 'MINI-DTX';
    if (/^ATX/.test(t)) return 'ATX';
    return null;
  }

  function cpuSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const chip = up(g.chip), src = up(`${g.chip} ${g.name}`);
    const s = { vendor: null, platform: null, socket: null, cls: null, tier: null, igpu: null, tdp: null, short: '', x3d: false };
    let m;
    const probe = (re) => chip.match(re) || src.match(re);
    if ((m = probe(/(?:ULTRA|울트라)\s*([3579])\s*(?:시리즈\s*2\s*)?(\d{3})(KF|K|F|T)?(\s*PLUS)?/))) {
      const suf = m[3] || '';
      Object.assign(s, { vendor: 'intel', platform: 'u200', socket: 'LGA1851', cls: +m[1], igpu: !suf.includes('F'), tdp: suf.includes('K') ? 125 : 65 });
      s.short = `U${m[1]}-${m[2]}${suf}${m[4] ? ' Plus' : ''}`;
      s.tier = { 3: 1, 5: 2, 7: 3, 9: 4 }[s.cls];
    } else if ((m = probe(/(?:^|[^A-Z])I([3579])\s*-\s*(?:\d{1,2}세대\s*)?(\d{4,5})([A-Z]*)/))) {
      const n = m[2], suf = m[3] || '', gen = n.length === 5 ? +n.slice(0, 2) : +n[0];
      Object.assign(s, { vendor: 'intel', cls: +m[1], igpu: !suf.includes('F'), tdp: suf.includes('K') ? 125 : 65 });
      if (gen >= 10 && gen <= 14) { s.platform = 'i' + gen; s.socket = gen <= 11 ? 'LGA1200' : 'LGA1700'; }
      s.short = `i${m[1]}-${n}${suf}`;
      s.tier = { 3: 1, 5: 2, 7: 3, 9: 4 }[s.cls];
      if (gen <= 11) s.tier = Math.max(1, s.tier - 1);
    } else if ((m = probe(/(?:^|[^A-Z0-9])G(\d)(\d{3})(?![0-9])/))) {
      const gen = +m[1] >= 7 ? 12 : 10;
      Object.assign(s, { vendor: 'intel', cls: 1, tier: 1, igpu: true, tdp: 58, platform: 'i' + gen, socket: gen === 12 ? 'LGA1700' : 'LGA1200', short: `G${m[1]}${m[2]}` });
    } else if ((m = probe(/(?:라이젠|RYZEN)\s*([3579])/))) {
      const cls = +m[1];
      const mm = (chip.match(/(?<![0-9])([3-9])(\d{3})(X3D|XT|X|GT|GE|G|F)?(?![0-9A-Z])/) || src.match(/(?<![0-9])([3-9])(\d{3})(X3D|XT|X|GT|GE|G|F)?(?![0-9A-Z])/));
      if (mm) {
        const series = +mm[1], suf = mm[3] || '', pro = /(^|[^A-Z])PRO([^A-Z]|$)/.test(src);
        const am4 = series <= 5;
        s.vendor = 'amd'; s.cls = cls; s.socket = am4 ? 'AM4' : 'AM5';
        s.platform = series === 3 ? (/G/.test(suf) ? 'r3000g' : 'r3000') : series === 4 ? 'r4000g' : series === 5 ? 'r5000' : series === 7 ? 'r7000' : series === 8 ? 'r8000' : 'r9000';
        s.igpu = am4 ? /G/.test(suf) : !/F/.test(suf);
        s.x3d = suf === 'X3D';
        if (suf === 'X3D') s.tdp = cls === 9 ? (series === 9 && /9950/.test(mm[0]) ? 170 : 120) : cls === 5 ? 65 : 120;
        else if (suf === 'X') s.tdp = cls === 9 ? 170 : series === 9 ? 65 : 105;
        else s.tdp = 65;
        s.tier = { 3: 1, 5: 2, 7: 3, 9: 4 }[cls];
        if (am4) s.tier = Math.max(1, s.tier - 1);
        if (s.x3d) s.tier = Math.max(s.tier, cls >= 7 ? 4 : 3); // 7800X3D·9800X3D 는 게이밍 최상급
        s.short = `R${cls}-${pro ? 'PRO ' : ''}${mm[1]}${mm[2]}${suf}`;
      }
    }
    // 다나와 요약이 있으면 그걸 믿는다
    const tdp = firstNum(ds, /TDP:\s*(\d+)\s*W/);
    if (tdp) s.tdp = tdp;
    // 순간 최대 전력 — 인텔 'PBP-MTP: 125-253W', 'TDP: 65~180W', AMD 'PPT: 162W'. 쿨러 고를 때 쓴다
    const mtp = ds.match(/PBP-MTP:\s*\d+\s*-\s*(\d+)\s*W/) || ds.match(/TDP:\s*\d+\s*~\s*(\d+)\s*W/) || ds.match(/PPT:\s*(\d+)\s*W/);
    s.power = mtp ? Number(mtp[1]) : s.tdp;
    const items = specItems(ds);
    if (items.includes('탑재')) s.igpu = true; else if (items.includes('미탑재')) s.igpu = false;
    const sock = ds.match(/소켓\s*(AM\d|\d{4})/);
    if (sock && !s.socket) s.socket = /^AM/.test(sock[1]) ? sock[1] : 'LGA' + sock[1];
    return s;
  }

  function chipsetGen(c) {
    if (!c) return null;
    const L = c[0], d = c[1], d2 = c[2];
    const amd = L === 'A' || L === 'X' || (L === 'B' && (d2 === '4' || d2 === '5'));
    if (!/[3-8]/.test(d)) return null;
    return `${d}00${amd ? 'a' : 'i'}`;
  }
  function mbSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const name = up(g.name).replace(/[#＃]/g, ' ');
    const s = { chipset: null, gen: null, socket: null, ddr: null, form: null, entry: false, color: null };
    let m = ds.match(/(?:AMD|인텔|INTEL)\s+([ABHXZQW]\d{3}E?)(?![0-9A-Z])/i);
    if (m) s.chipset = m[1].toUpperCase();
    const nm = name.match(/(?<![A-Z0-9])([ABHXZQ]\d{3})(E?)([A-Z]*)/);
    if (!s.chipset && nm) s.chipset = nm[1] + nm[2];
    s.gen = chipsetGen(s.chipset);
    s.socket = GEN_SOCKET[s.gen] || null;
    const formItem = specItems(ds).map(normForm).find(Boolean);
    if (formItem) s.form = formItem;
    else if (nm) { const f = nm[3] || ''; s.form = /^A?M/.test(f) ? 'M-ATX' : /^I/.test(f) ? 'M-ITX' : 'ATX'; }
    const dd = ds.match(/(?:^|\/)\s*DDR([45])\s*(?:\/|$)/) || ds.match(/DDR([45])/);
    if (dd) s.ddr = 'DDR' + dd[1];
    else if (/(?:^|[^A-Z0-9])D5(?:[^0-9]|$)|DDR5/.test(name)) s.ddr = 'DDR5';
    else if (/(?:^|[^A-Z0-9])D4(?:[^0-9]|$)|DDR4/.test(name)) s.ddr = 'DDR4';
    else if (s.gen) s.ddr = { '300a': 'DDR4', '400a': 'DDR4', '500a': 'DDR4', '600a': 'DDR5', '800a': 'DDR5', '400i': 'DDR4', '500i': 'DDR4', '800i': 'DDR5' }[s.gen] || null;
    s.entry = !!s.chipset && /^[AH]/.test(s.chipset);
    s.flagship = !!s.chipset && /^X[68]70E$/.test(s.chipset); // X670E·X870E
    s.oc = !!s.chipset && /^Z/.test(s.chipset);
    s.color = colorFromText(name) || (/(?:^|\s)W(?:\s|$)/.test(name) ? 'white' : null);
    s.maxMem = firstNum(ds, /메모리\s*용량\s*:\s*최대\s*(\d+)\s*GB/);
    // 후면 영상 단자 — 내장그래픽으로 쓸 때 필요. 다나와 요약에 후면단자가 없으면 모름(null)
    const rear = ds.match(/후면단자(.*?)(?:\/\s*USB\s*A타입|\/\s*랜\/오디오|\/\s*내부I\/O|$)/);
    s.video = rear ? /HDMI|(?:^|[^A-Z])DP(?:[^A-Z]|$)|D-SUB|DVI|썬더볼트|THUNDERBOLT/i.test(rear[1]) : null;
    return s;
  }

  function ramSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const name = up(g.name), chip = up(g.chip);
    const s = { ddr: null, stickGB: null, perUnit: null, noUltra: /코어울트라\s*미지원/.test(ds), color: null };
    const d = name.match(/DDR([45])|PC([45])-/) || ds.match(/DDR([45])/) || chip.match(/(?:^|\s)D([45])\s/);
    if (d) s.ddr = 'DDR' + (d[1] || d[2]);
    let m = name.match(/(?<![0-9])(\d{1,2})\s*(?:GB|G)?\s*[X*×]\s*2(?![0-9])/);
    if (m) { s.stickGB = +m[1]; s.perUnit = 2; }
    else if ((m = name.match(/(\d{1,3})\s*GB/)) && /패키지/.test(name)) { s.stickGB = +m[1] / 2; s.perUnit = 2; }
    else if ((m = name.match(/(\d{1,3})\s*GB/))) { s.stickGB = +m[1]; s.perUnit = 1; }
    s.color = colorFromText(name);
    return s;
  }

  function gpuSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const src = up(`${g.chip} ${g.name}`);
    const s = { model: null, vram: null, score: null, psuW: null, length: null, color: colorFromText(g.name) };
    const m = src.match(/(RTX|GTX|RX)\s*(\d{3,4})\s*(TI|XT|SUPER|XTX|GRE)?(?![A-Z])/);
    if (m) s.model = m[1] + m[2] + (m[3] || '');
    const v = up(g.name).match(/(?<![0-9])(\d{1,2})\s*GB?(?![A-Z0-9])/) || src.match(/(?<![0-9])(\d{1,2})\s*GB(?![A-Z0-9])/);
    if (v) s.vram = +v[1];
    if (s.model && GPU_SCORE[s.model] != null) {
      s.score = GPU_SCORE[s.model];
      if (s.model === 'RTX5060TI' && s.vram === 16) s.score = 3;
      if (s.model === 'RX9060XT' && s.vram === 8) s.score = 2;
    }
    s.psuW = firstNum(ds, /(\d{3,4})\s*W\s*이상/) || (s.model ? GPU_PSU[s.model] || null : null);
    s.length = firstNum(ds, /가로\s*\(\s*길이\s*\)\s*:\s*(\d+(?:\.\d+)?)\s*mm/) || firstNum(ds, /길이\s*:\s*(\d+(?:\.\d+)?)\s*mm/);
    // 보조전원 — '전원 포트: 8핀 x3' / '16핀(12V2x6) x1'(+ '8핀 to 16핀 커넥터' 동봉). 지포스 16핀은 변환 젠더가 늘 들어 있다
    const port = ds.match(/전원\s*포트\s*:\s*([^/]+)/);
    s.pin8 = port ? firstNum(port[1], /8핀\s*x\s*(\d)/) || 0 : null;
    s.pin16 = port ? /16핀/.test(port[1]) : null;
    s.adapter = /8핀\s*to\s*16핀/.test(ds) || /^RTX/.test(s.model || '');
    return s;
  }

  function caseSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const items = specItems(ds);
    const s = { boards: null, gpuMax: null, coolerMax: null, psu: null, psus: null, size: null, radMax: null, color: colorFromText(g.name) };
    const b = ds.match(/지원\s*보드\s*규격\s*:\s*([^/]+)/);
    if (b) s.boards = uniq(b[1].split(/\s*,\s*/).map(normForm).filter(Boolean));
    if (!s.boards || !s.boards.length) {
      const first = up(items[0] || '');
      if (/^(E-ATX|ATX) 케이스/.test(first)) s.boards = ['ATX', 'M-ATX', 'M-ITX'];
      else if (/^M-ATX 케이스/.test(first)) s.boards = ['M-ATX', 'M-ITX'];
      else if (/ITX 케이스/.test(first)) s.boards = ['M-ITX'];
      else s.boards = null;
    }
    s.gpuMax = firstNum(ds, /VGA\s*(?:장착\s*)?길이\s*:\s*(?:최대\s*)?(\d+)\s*mm/);
    s.coolerMax = firstNum(ds, /CPU\s*쿨러\s*(?:장착\s*)?높이\s*:\s*(?:최대\s*)?(\d+)\s*mm/);
    const p = ds.match(/지원\s*파워\s*규격\s*:\s*([^/]+)/);
    if (p) {
      const t = up(p[1]);
      s.psus = uniq([/ATX|표준/.test(t) ? 'ATX' : null, /SFX-L/.test(t) ? 'SFX-L' : null, /SFX(?!-L)/.test(t) ? 'SFX' : null, /TFX/.test(t) ? 'TFX' : null, /FLEX/.test(t) ? 'FLEX' : null].filter(Boolean));
      s.psu = s.psus[0] || null;
    }
    s.size = items.find((x) => /타워|큐브|슬림|HTPC|테스트벤치|미니ITX/.test(x)) || null;
    const rads = items.filter((x) => /라디에이터/.test(x)).flatMap((x) => (x.match(/(\d{3})\s*mm/g) || []).map((v) => parseInt(v, 10)));
    if (rads.length) s.radMax = Math.max(...rads.filter((r) => r <= 480));
    s.psuLen = firstNum(ds, /파워\s*장착\s*길이\s*:\s*(\d+)\s*mm/);
    return s;
  }

  function coolerSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const name = up(g.name), chip = str(g.chip), items = specItems(ds);
    const s = { kind: null, tdp: null, sockets: null, height: null, radiator: null, color: colorFromText(g.name) };
    s.kind = items.includes('수랭') ? 'aio' : items.includes('공랭') ? 'air' : /수냉|수랭/.test(chip) ? 'aio' : /공랭/.test(chip) ? 'air' : /수냉|수랭|AIO|LIQUID|리퀴드/.test(name) ? 'aio' : 'air';
    s.tdp = firstNum(ds, /TDP\s*:\s*(\d+)\s*W/);
    const sockets = [];
    for (const re of [/인텔\s*소켓\s*:\s*([^/]+)/, /AMD\s*소켓\s*:\s*([^/]+)/]) {
      const m = ds.match(re); if (m) sockets.push(...m[1].split(/\s*,\s*/).map(up).filter((x) => /^(LGA\d|AM\d)/.test(x)));
    }
    if (sockets.length) s.sockets = uniq(sockets);
    s.height = s.kind === 'air' ? firstNum(ds, /높이\s*:\s*(\d+(?:\.\d+)?)\s*mm/) : null;
    s.radiator = firstNum(chip, /(\d{3})/) || (firstNum(ds, /라디에이터\s*:\s*(\d)\s*열/) ? firstNum(ds, /라디에이터\s*:\s*(\d)\s*열/) * 120 : null);
    if (s.kind === 'aio' && !s.radiator) { const r = firstNum(name, /(?<![0-9])(120|240|280|360|420)(?![0-9])/); s.radiator = r || (/(?<![0-9])720(?![0-9])/.test(name) ? 360 : null); }
    // 이름만으로 확실한 것들(번들 쿨러 계열) — 65W 이하 CPU 전용
    if (!s.sockets) {
      if (/AMD\s*정품\s*쿨러|CNPS80G\s*AMD/.test(name)) Object.assign(s, { sockets: ['AM4', 'AM5'], tdp: s.tdp || 65, height: s.height || 70 });
      else if (/1[23]세대\s*쿨러|MF-LPH40/.test(name)) Object.assign(s, { sockets: ['LGA1700', 'LGA1851'], tdp: s.tdp || 65, height: s.height || 60 });
    }
    return s;
  }

  function psuSpec(g) {
    const ds = g.danawa ? g.danawa.spec : '';
    const name = up(g.name), items = specItems(ds);
    const s = { watt: null, form: 'ATX', color: colorFromText(g.name) };
    s.watt = firstNum(g.chip, /^(\d{3,4})\s*W$/i) || firstNum(ds, /(?:^|\/)\s*(\d{3,4})\s*W\s*(?:\/|$)/) || firstNum(name, /(\d{3,4})\s*W(?![A-Z])/);
    const f = up(items[0] || '');
    if (/^TFX/.test(f) || /TFX/.test(name)) s.form = 'TFX';
    else if (/^SFX-L/.test(f) || /SFX-L/.test(name)) s.form = 'SFX-L';
    else if (/^SFX/.test(f) || /SFX/.test(name)) s.form = 'SFX';
    else if (/^FLEX/.test(f) || /FLEX/.test(name)) s.form = 'FLEX';
    s.depth = firstNum(ds, /(?:^|\/)\s*깊이\s*:\s*(\d+)\s*mm/);
    // PCIe 보조전원 단자 수 — 다나와 요약에 PCIe 항목이 있을 때만 안다(없으면 null, 16핀 항목이 없으면 0개)
    if (/PCIe\s*\d+핀/.test(ds)) {
      s.pcie8 = firstNum(ds, /PCIe\s*8핀\s*\(6\+2\)\s*:\s*(\d+)\s*개/) || 0;
      s.pcie16 = firstNum(ds, /PCIe\s*16핀\s*\(12\+4\)\s*:\s*[^/]*?(\d+)\s*개/) || 0;
    } else { s.pcie8 = null; s.pcie16 = null; }
    return s;
  }

  function ssdSpec(g) {
    const src = `${up(g.chip)} ${up(g.name)}`;
    const s = { capGB: null, iface: null };
    const m = src.match(/(\d+(?:\.\d+)?)\s*(TB|GB)/);
    if (m) {
      let gb = m[2] === 'TB' ? Math.round(+m[1] * 1000) : +m[1];
      if (gb === 512) gb = 500; if (gb === 256) gb = 250; if (gb === 1024) gb = 1000; if (gb === 2048) gb = 2000;
      s.capGB = gb;
    }
    const i = src.match(/GEN\s*([345])|SATA/);
    if (i) s.iface = i[1] ? 'Gen' + i[1] : 'SATA';
    return s;
  }

  const SPEC = { cpu: cpuSpec, mb: mbSpec, ram: ramSpec, gpu: gpuSpec, case: caseSpec, cooler: coolerSpec, psu: psuSpec, ssd: ssdSpec };
  function deriveSpecs(groups) {
    for (const g of groups) {
      if (g.none) continue;
      g.spec = SPEC[g.type] ? SPEC[g.type](g) : {};
      // 사내 이름에 색이 없으면 다나와 이름의 색(예: 'DEEPCOOL LS720 ARGB (블랙)')
      if ('color' in g.spec && !g.spec.color && g.danawa && g.danawa.name) g.spec.color = colorFromText(g.danawa.name);
    }
    return groups;
  }

  /* ======================= 호환 판정 ======================= */
  const COLOR_TYPES = ['mb', 'ram', 'gpu', 'case', 'cooler', 'psu'];
  const COLOR_LABEL = { white: '화이트', black: '블랙' };
  const PAIR_ORDER = ['cpu', 'mb', 'ram', 'gpu', 'case', 'cooler', 'psu', 'ssd'];

  /* 램·SSD 용량 — 고정이면 그 값만, '자동'이면 그래픽카드 급에 맞춘다(첫 값이 선호, 나머지는 재고 없을 때 대신).
   * 내장·보급(5060 이하) 16GB·500GB / 중급 32GB·1TB / 상급(5070 Ti·9070 XT 이상) 32GB·2TB / 5090 64GB·2TB */
  function capPlan(build, opts) {
    const gpu = build && build.gpu;
    const sc = !gpu ? null : gpu.none ? 0 : ((gpu.spec || {}).score || 2.5);
    const fixed = (v) => (v === 'auto' || v == null ? null : [Number(v)]);
    const ram = fixed(opts.ramGB) || (sc == null ? null : sc <= 2 ? [16, 32] : sc < 4 ? [32, 48, 16] : sc < 5 ? [32, 48, 64] : [64, 48, 32]);
    const ssd = fixed(opts.ssdGB) || (sc == null ? null : sc <= 2 ? [500, 1000] : sc < 4 ? [1000, 2000] : [2000, 1000]);
    return { ram, ssd };
  }
  function ramTotal(g) { const s = g.spec || {}; return s.stickGB ? s.stickGB * 2 : null; }
  // 최대 전력 170W 넘는 CPU(i9·울트라 K, 9950X3D …)는 파워를 100W 더 본다
  function hiPower(cpu) { const s = (cpu && cpu.spec) || {}; return (s.power || s.tdp || 0) >= 170 ? 1 : 0; }
  // 16핀 그래픽카드를 16핀 없는 파워에 꽂을 때 동봉 변환 젠더가 먹는 8핀 수(표에 없으면 권장 파워로 어림)
  const ADAPTER_8PIN = { RTX5090: 4, RTX4090: 4, RTX5080: 3, RTX4080: 3, RTX4080SUPER: 3, RTX5070TI: 3, RTX4070TISUPER: 2, RTX4070TI: 2, RTX5070: 2, RTX4070: 2, RTX4070SUPER: 2, RTX5060TI: 2, RTX5060: 1, RTX4060TI: 1, RTX4060: 1 };

  function selfCheck(type, g, opts, r, build) {
    const s = g.spec || {};
    const plan = (type === 'ram' || type === 'ssd') ? capPlan(build, opts) : null;
    switch (type) {
      case 'cpu': if (!s.platform) r.unknown('CPU 세대'); break;
      case 'mb': if (!s.gen) r.unknown('보드 칩셋'); if (!s.ddr) r.unknown('보드 메모리 규격(DDR4/DDR5)'); break;
      case 'ram':
        if (!s.ddr || !s.stickGB) r.unknown('램 규격·용량');
        else if (plan.ram && !plan.ram.includes(s.stickGB * 2)) r.fail(`램 용량: ${s.perUnit === 2 ? `${s.stickGB * 2}GB 키트` : `${s.stickGB}GB×2=${s.stickGB * 2}GB`} ≠ ${plan.ram.join('/')}GB${opts.ramGB === 'auto' ? '(급에 맞춤)' : ''}`);
        break;
      case 'gpu': if (!g.none && !s.model) r.unknown('그래픽카드 모델'); break;
      case 'case': if (!s.boards) r.unknown('케이스 지원 보드 규격(다나와 스펙 없음)'); break;
      case 'cooler': if (!s.sockets) r.unknown('쿨러 지원 소켓(다나와 스펙 없음)'); break;
      case 'psu': if (!s.watt) r.unknown('파워 용량'); break;
      case 'ssd': if (!s.capGB) r.unknown('SSD 용량'); else if (plan.ssd && !plan.ssd.includes(s.capGB)) r.fail(`SSD 용량 ${capLabel(s.capGB)} ≠ ${plan.ssd.map(capLabel).join('/')}${opts.ssdGB === 'auto' ? '(급에 맞춤)' : ''}`); break;
      default: break;
    }
  }

  function pairCheck(ta, a, tb, b, build, opts, r) {
    if (PAIR_ORDER.indexOf(ta) > PAIR_ORDER.indexOf(tb)) { [ta, a, tb, b] = [tb, b, ta, a]; }
    const A = a.spec || {}, B = b.spec || {};
    const k = ta + '-' + tb;
    if (k === 'cpu-mb') {
      if (A.platform && B.gen) {
        const allowed = (GEN_TABLE[A.platform] || {})[opts.gen === 'adjacent' ? 'adjacent' : 'strict'] || [];
        if (!allowed.includes(B.gen)) r.fail(`세대 안 맞음: ${A.short} ↔ ${B.chipset}`);
        else if (A.tier >= 3 && B.entry) r.fail(`상급 CPU(${A.short})에 보급형 칩셋 ${B.chipset}`);
        else if (A.tier <= 2 && B.flagship) r.fail(`보급·중급 CPU(${A.short})에 최상급 보드 ${B.chipset}`);
        else if (A.tier <= 2 && B.oc && A.vendor === 'intel' && !/K/.test(A.short)) r.fail(`오버클럭 보드 ${B.chipset}는 K CPU용 (${A.short})`);
      }
    } else if (k === 'cpu-ram') {
      const want = PLATFORM_DDR[A.platform];
      if (want && B.ddr && want !== B.ddr && !build.mb) r.fail(`램 ${B.ddr} ↔ CPU ${want}`);
      if (B.noUltra && A.platform === 'u200') r.fail('코어 울트라 미지원 램');
    } else if (k === 'mb-ram') {
      if (A.ddr && B.ddr && A.ddr !== B.ddr) r.fail(`램 ${B.ddr} ↔ 보드 ${A.ddr}`);
      const total = ramTotal(b);
      if (A.maxMem && total && total > A.maxMem) r.fail(`램 ${total}GB > 보드 최대 ${A.maxMem}GB`);
    } else if (k === 'mb-gpu') {
      if (b.none && A.video === false) r.fail(`내장그래픽인데 보드(${A.chipset || '?'})에 영상 단자가 없음`);
    } else if (k === 'cpu-gpu') {
      if (b.none) { if (A.igpu === false) r.fail(`${A.short}는 내장그래픽 없음`); else if (A.igpu == null) r.unknown('CPU 내장그래픽'); }
      else if (opts.gpuTier && A.tier) {
        if (B.score == null) r.unknown('그래픽카드 급');
        else { const [lo, hi] = GPU_RANGE[A.tier]; if (B.score < lo || B.score > hi) r.fail(`급 안 맞음: ${A.short} ↔ ${B.model}`); }
      }
    } else if (k === 'mb-case') {
      if (A.form && B.boards && !B.boards.includes(A.form)) r.fail(`케이스가 ${A.form} 보드를 못 넣음`);
    } else if (k === 'gpu-case') {
      if (!a.none && A.length && B.gpuMax && A.length > B.gpuMax) r.fail(`그래픽카드 ${A.length}mm > 케이스 ${B.gpuMax}mm`);
    } else if (k === 'cpu-cooler') {
      if (B.sockets && A.socket && !B.sockets.includes(A.socket)) r.fail(`쿨러가 ${A.socket} 미지원`);
      if (A.tdp) {
        // 최대 전력 150W 넘는 CPU(i9·울트라7 K, 7800X3D …)는 그 85%까지 식힐 쿨러
        const need = Math.max(A.tdp, A.power >= 150 ? Math.round(A.power * 0.85) : 0);
        if (B.tdp) { if (B.tdp < need) r.fail(need > A.tdp ? `쿨러 TDP ${B.tdp}W < CPU 최대 ${A.power}W의 85%(${need}W)` : `쿨러 TDP ${B.tdp}W < CPU ${A.tdp}W`); }
        else if (B.kind === 'air' && A.tdp > 65) r.unknown('쿨러 TDP(고발열 CPU)');
      }
      if (B.kind === 'aio' && A.tier === 1) r.fail(`보급 CPU(${A.short})에 수랭 쿨러는 과함`);
      else if (B.kind === 'aio' && A.tier === 2 && (B.radiator || 0) >= 360) r.fail(`중급 CPU(${A.short})에 360 수랭은 과함`);
      if (B.kind === 'air' && A.tier >= 4 && B.tdp && B.tdp < 200) r.fail(`최상급 CPU(${A.short})에 공랭 ${B.tdp}W는 약함 (200W 이상)`);
    } else if (k === 'case-cooler') {
      if (B.kind === 'air' && B.height && A.coolerMax && B.height > A.coolerMax) r.fail(`쿨러 높이 ${B.height}mm > 케이스 ${A.coolerMax}mm`);
      if (B.kind === 'aio' && B.radiator) {
        if (A.radMax) { if (B.radiator > A.radMax) r.fail(`라디에이터 ${B.radiator} > 케이스 ${A.radMax}`); }
        else if (B.radiator >= 360) {
          if (!A.size || !A.boards) r.unknown('케이스 라디에이터 장착');
          else if (!/미들|빅|풀/.test(A.size) || !A.boards.includes('ATX')) r.fail(`360 수랭은 ATX 미들타워 이상만 (${A.size})`);
          else r.warn('360 수랭 장착 위치는 케이스에서 한 번 더 확인');
        } else if (A.size && /슬림|큐브|HTPC/.test(A.size)) r.fail(`수랭 ${B.radiator}이 ${A.size}에 안 들어감`);
      }
    } else if (k === 'gpu-psu') {
      if (B.watt) {
        if (a.none) { if (B.watt < 400 || B.watt > 700) r.fail(`내장그래픽 구성은 400~700W (${B.watt}W)`); }
        else if (A.psuW) {
          const need = A.psuW + (build.cpu && hiPower(build.cpu) ? 100 : 0); // i9·울트라 K·9950X3D 처럼 전력 큰 CPU
          // 여유: 권장 550W 이하(보급 그래픽카드)는 +200W, 그 위는 +300W 까지
          const room = need <= 550 ? 200 : 300;
          if (B.watt < need) r.fail(`파워 ${B.watt}W < 권장 ${need}W`);
          else if (B.watt > need + room) r.fail(`파워 ${B.watt}W 과함 (권장 ${need}W, +${room}W까지)`);
        }
      }
      // 보조전원 단자 — 둘 다 다나와 요약으로 알 때만 본다
      if (!a.none && B.pcie8 != null) {
        if (A.pin8 && B.pcie8 < A.pin8) r.fail(`그래픽카드 8핀 ${A.pin8}개 > 파워 8핀 ${B.pcie8}개`);
        if (A.pin16 && !(B.pcie16 > 0)) {
          if (!A.adapter) r.fail('16핀 그래픽카드인데 파워에 16핀이 없음');
          else {
            const need8 = ADAPTER_8PIN[A.model] || (A.psuW >= 1000 ? 4 : A.psuW >= 750 ? 3 : 2);
            if (B.pcie8 < need8) r.fail(`파워에 16핀이 없고 8핀 ${B.pcie8}개 — 변환 젠더에 8핀 ${need8}개 필요`);
          }
        }
      }
    } else if (k === 'case-psu') {
      const ok = A.psus || ['ATX'];
      if (B.form && !ok.includes(B.form)) r.fail(`케이스가 ${B.form} 파워 미지원`);
      if (A.psuLen && B.depth && B.depth > A.psuLen) r.fail(`파워 깊이 ${B.depth}mm > 케이스 파워 자리 ${A.psuLen}mm`);
    }
    if (opts.color && COLOR_TYPES.includes(ta) && COLOR_TYPES.includes(tb) && A.color && B.color && A.color !== B.color) {
      r.fail(`색 안 맞음: ${TYPE_LABEL[ta]} ${COLOR_LABEL[A.color]} ↔ ${TYPE_LABEL[tb]} ${COLOR_LABEL[B.color]}`);
    }
  }

  function compatible(type, g, build, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    build = build || {};
    const res = { ok: true, reasons: [], unknown: false, warnings: [] };
    const r = {
      fail: (msg) => { res.ok = false; res.reasons.push(msg); },
      unknown: (msg) => { res.ok = false; res.unknown = true; res.reasons.push('확인 필요: ' + msg); },
      warn: (msg) => { res.warnings.push(msg); },
    };
    if (!g) return res;
    selfCheck(type, g, opts, r, build);
    for (const t of PAIR_ORDER) {
      if (t === type) continue;
      const other = build[t];
      if (!other) continue;
      pairCheck(type, g, t, other, build, opts, r);
    }
    res.reasons = uniq(res.reasons);
    return res;
  }

  /* ======================= 정렬·자동 구성·대수 ======================= */
  function compareRank(a, b) {
    const za = (a.sales || 0) > 0 ? 1 : 0, zb = (b.sales || 0) > 0 ? 1 : 0;
    if (za !== zb) return za - zb;
    if ((b.stock || 0) !== (a.stock || 0)) return (b.stock || 0) - (a.stock || 0);
    return String(a.name).localeCompare(String(b.name));
  }
  function rankKey(g) { return [(g.sales || 0) > 0 ? 1 : 0, -(g.stock || 0), String(g.name)]; }

  function needOf(type, g, options) {
    if (!g || g.none) return 0;
    if (type === 'ram') { const s = g.spec || {}; return s.perUnit === 2 ? 1 : 2; }
    return 1;
  }

  function buildSig(build) { return ['cpu', ...ORDER].map((t) => (build[t] ? build[t].key : '')).join('|'); }
  function capOf(type, g, options) { return g.none ? Infinity : Math.floor((g.stock || 0) / Math.max(1, needOf(type, g, options))); }

  /* ======================= 단계 필터 — 남은 조합 세기·정렬 =======================
   * 조합 = CPU·보드·램·그래픽카드(내장그래픽 포함)·케이스·쿨러·파워·SSD 8칸을 다 채운 구성.
   * 맞는 조합 = 8칸 모두 compatible(칸, 부품, 나머지 7칸).ok — 화면 '구성 결과'와 같은 판정.
   * 늘어놓으면 수억 개라서 규칙의 모양을 써서 정확히 센다.
   *  · 색: 색 있는 칸끼리는 전부 같은 색 → '화이트·무색만' + '블랙·무색만' − '무색만'
   *  · CPU·그래픽카드를 정하면 남은 규칙은 램─보드─케이스─{쿨러, 파워} 와 SSD 로 갈라져(나무 모양) 곱셈으로 센다
   * tests 가 작은 재고로 8칸을 전부 늘어놓은 답(compatible 기준)과 조합 수·부품별 조합 수를 맞춰 본다. */
  const STEPS = [
    { no: '1', type: 'cpu' }, { no: '2', type: 'mb' }, { no: '2-2', type: 'case' }, { no: '3', type: 'ram' },
    { no: '3', type: 'ssd' }, { no: '4', type: 'gpu' }, { no: '4-2', type: 'cooler' }, { no: '5', type: 'psu' },
  ];
  // 조합 값 — sales: 부품 판매량 합, units: 만들 수 있는 대수(가장 모자란 부품).
  // 가격을 넣을 때는 여기 price(합)를 더하고 SORTS 에 '저렴한순'을 붙이면 된다.
  const METRICS = {
    sales: { sum: true, of: (t, g) => (g.none ? 0 : g.sales || 0) },
    units: { sum: false, of: (t, g, opts) => capOf(t, g, opts) },
  };
  const SORTS = {
    salesDesc: { label: '판매량 많은순', keys: [['sales', -1], ['units', -1]] },
    salesAsc: { label: '판매량 적은순', keys: [['sales', 1], ['units', -1]] },
    stockDesc: { label: '재고 많은순', keys: [['units', -1], ['sales', 1]] },
    stockAsc: { label: '재고 적은순', keys: [['units', 1], ['sales', 1]] },
  };
  const sortKeys = (key) => (SORTS[key] || SORTS.salesAsc).keys;
  const cmpVal = (x, y) => (x === y ? 0 : x < y ? -1 : 1);

  // 칸 목록 정렬(부품 하나 기준): 판매량 = 그 부품 판매량, 재고 = 그 부품으로 만들 수 있는 대수
  function sortParts(type, list, sortKey, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) }, keys = sortKeys(sortKey);
    return list.slice().sort((a, b) => {
      for (const [m, d] of keys) { const c = cmpVal(METRICS[m].of(type, a, opts), METRICS[m].of(type, b, opts)); if (c) return d * c; }
      return String(a.name).localeCompare(String(b.name));
    });
  }

  /* --- 비트 묶음(칸마다 부품 100개 안팎) --- */
  const words = (n) => Math.max(1, (n + 31) >>> 5);
  const bsEmpty = (n) => new Uint32Array(words(n));
  const setBit = (b, i) => { b[i >>> 5] |= 1 << (i & 31); };
  const has = (b, i) => (b[i >>> 5] >>> (i & 31)) & 1;
  function bsFull(n) { const b = bsEmpty(n); for (let i = 0; i < n; i++) setBit(b, i); return b; }
  function bsAnd(a, b) { const o = new Uint32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] & b[i]; return o; }
  function bsAny(a) { for (let i = 0; i < a.length; i++) if (a[i]) return true; return false; }
  function pop(x) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
  function bsCount(a) { let s = 0; for (let i = 0; i < a.length; i++) s += pop(a[i]); return s; }
  function cnt2(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += pop(a[i] & b[i]); return s; }
  function cnt3(a, b, c) { let s = 0; for (let i = 0; i < a.length; i++) s += pop(a[i] & b[i] & c[i]); return s; }
  function bits(a) {
    const out = [];
    for (let w = 0; w < a.length; w++) { let x = a[w]; while (x) { const t = x & -x; out.push((w << 5) + 31 - Math.clz32(t)); x ^= t; } }
    return out;
  }

  // 두 부품 사이 판정(색 빼고) — 완성된 조합 안에서 보는 것과 같게: 보드는 늘 있고, CPU 전력은 h(0/1)로 준다
  const ANY_MB = Object.freeze({ key: 'mb:*', type: 'mb', spec: Object.freeze({}) });
  const CPU_POWER = [{ spec: { power: 0, tdp: 0 } }, { spec: { power: 999 } }];
  function pairOk(ta, a, tb, b, o, h) {
    let ok = true;
    const r = { fail: () => { ok = false; }, unknown: () => { ok = false; }, warn: () => {} };
    if (tb === 'gpu' && (ta === 'ram' || ta === 'ssd')) selfCheck(ta, a, o, r, { gpu: b }); // 용량은 그래픽카드 급에 따라
    if (ta === 'gpu' && (tb === 'ram' || tb === 'ssd')) selfCheck(tb, b, o, r, { gpu: a });
    pairCheck(ta, a, tb, b, { mb: ANY_MB, cpu: CPU_POWER[h || 0] }, o, r);
    return ok;
  }
  // 규칙이 걸린 칸 쌍(이 밖의 쌍은 색만 본다). 그래픽카드─파워는 CPU 전력까지 셋이 걸려 따로 둔다
  const NET = [['cpu', 'mb'], ['cpu', 'ram'], ['cpu', 'gpu'], ['cpu', 'cooler'], ['mb', 'ram'], ['mb', 'gpu'], ['mb', 'case'],
    ['ram', 'gpu'], ['gpu', 'case'], ['gpu', 'ssd'], ['case', 'cooler'], ['case', 'psu']];

  // 재고·조건으로 칸마다 쓸 수 있는 부품과 부품 사이 판정표를 한 번 만든다(엑셀·조건이 바뀔 때만)
  function prepare(groups, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    const o = { ...opts, color: false };
    const min = Math.max(1, Number(opts.minUnits) || 1);
    const dom = {}, at = {}, out = {};
    for (const t of PAIR_ORDER) {
      dom[t] = []; at[t] = new Map(); out[t] = new Map();
      for (const g of (t === 'gpu' ? [NONE_GPU] : []).concat(groups.filter((x) => x.type === t))) {
        const reasons = compatible(t, g, {}, o).reasons.slice(); // 칸 자체(용량 고정이면 그 값만)
        if (!g.none && capOf(t, g, opts) < min) reasons.unshift(`재고 ${g.stock}개 — 최소 ${min}대에 모자람`);
        if (reasons.length) { out[t].set(g.key, reasons); continue; }
        at[t].set(g.key, dom[t].length);
        dom[t].push(g);
      }
    }
    const COL = { white: 1, black: 2 };
    const col = {}, tmask = {};
    for (const t of PAIR_ORDER) {
      col[t] = dom[t].map((g) => (opts.color && COLOR_TYPES.includes(t) && COL[(g.spec || {}).color]) || 0);
      tmask[t] = [0, 1, 2].map((th) => { const b = bsEmpty(dom[t].length); col[t].forEach((c, i) => { if (c === 0 || c === th) setBit(b, i); }); return b; });
    }
    const rel = {};
    for (const [ta, tb] of NET) {
      const fw = dom[ta].map(() => bsEmpty(dom[tb].length)), bw = dom[tb].map(() => bsEmpty(dom[ta].length));
      dom[ta].forEach((a, i) => dom[tb].forEach((b, j) => { if (pairOk(ta, a, tb, b, o, 0)) { setBit(fw[i], j); setBit(bw[j], i); } }));
      rel[`${ta}>${tb}`] = fw; rel[`${tb}>${ta}`] = bw;
    }
    const gpuPsu = [0, 1].map((h) => dom.gpu.map((a) => { const b = bsEmpty(dom.psu.length); dom.psu.forEach((p, j) => { if (pairOk('gpu', a, 'psu', p, o, h)) setBit(b, j); }); return b; }));
    // 그래픽카드 묶음: 램·보드 제약이 같은 것끼리(세기에서 보드·램 경우의 수를 한 번만 셈), 파워 제약이 같은 것끼리
    const groupBy = (rows) => { const idx = new Map(), list = []; const id = rows.map((r) => { const k = r.map((b) => b.join(',')).join('|'); if (!idx.has(k)) { idx.set(k, list.length); list.push(r); } return idx.get(k); }); return { id, list }; };
    const gg = groupBy(dom.gpu.map((g, i) => [rel['gpu>ram'][i], rel['gpu>mb'][i]]));
    const pg = [0, 1].map((h) => groupBy(gpuPsu[h].map((b) => [b])));
    return {
      opts, dom, at, out, col, tmask, rel, gpuPsu, hi: dom.cpu.map(hiPower),
      gGroup: gg.id, gRows: gg.list.map(([ram, mb]) => ({ ram, mb })), pGroup: pg.map((x) => x.id), pRows: pg.map((x) => x.list.map(([b]) => b)),
      themes: opts.color ? [[1, 1], [2, 1], [0, -1]] : [[-1, 1]],
    };
  }

  function pickMasks(X, picks) {
    const M = {};
    for (const t of PAIR_ORDER) {
      const n = X.dom[t].length, g = picks && picks[t];
      if (!g) { M[t] = bsFull(n); continue; }
      M[t] = bsEmpty(n);
      if (X.at[t].has(g.key)) setBit(M[t], X.at[t].get(g.key));
    }
    return M;
  }

  // 남은 조합 수(total)와 부품마다 그 부품이 들어간 조합 수(n[칸][번호]). picks = { 칸: 묶음 } (고른 칸만)
  function countSpace(X, picks) {
    const n = {};
    for (const t of PAIR_ORDER) n[t] = new Float64Array(X.dom[t].length);
    const base = pickMasks(X, picks);
    let total = 0;
    for (const [th, sign] of X.themes) {
      const M = {};
      for (const t of PAIR_ORDER) M[t] = th < 0 ? base[t] : bsAnd(base[t], X.tmask[t][th]);
      if (PAIR_ORDER.some((t) => !bsAny(M[t]))) continue;
      total += sign * countTheme(X, M, sign, n);
    }
    return { total, n };
  }

  function countTheme(X, M, sign, n) {
    const R = X.rel, nCase = X.dom.case.length, nMb = X.dom.mb.length;
    const caseIdx = bits(M.case), L = new Float64Array(nCase);
    let total = 0;
    for (const c of bits(M.cpu)) {
      const h = X.hi[c];
      const cmb = bsAnd(M.mb, R['cpu>mb'][c]), cram = bsAnd(M.ram, R['cpu>ram'][c]);
      const ccool = bsAnd(M.cooler, R['cpu>cooler'][c]), cg = bsAnd(M.gpu, R['cpu>gpu'][c]);
      if (!bsAny(cmb) || !bsAny(cram) || !bsAny(ccool) || !bsAny(cg)) continue;
      let anyL = false;
      for (const k of caseIdx) { L[k] = cnt2(ccool, R['case>cooler'][k]); if (L[k]) anyL = true; }
      if (!anyL) continue;
      // 그래픽카드 묶음마다: 보드 m 에 꽂을 램 수 Rm[m], 케이스 k 에 들어가는 (보드, 램) 수 Q[k]
      const groups = new Map();
      const group = (id) => {
        let G = groups.get(id);
        if (G) return G;
        const row = X.gRows[id], mbs = bits(bsAnd(cmb, row.mb)), Rm = new Float64Array(nMb), Q = new Float64Array(nCase);
        let any = false;
        for (const m of mbs) {
          Rm[m] = cnt3(cram, R['mb>ram'][m], row.ram);
          if (!Rm[m]) continue;
          for (const k of bits(bsAnd(M.case, R['mb>case'][m]))) { Q[k] += Rm[m]; any = true; }
        }
        G = { mbs, Rm, Q, any, ram: row.ram, wQ: new Float64Array(nCase), used: false };
        groups.set(id, G);
        return G;
      };
      const wL = new Float64Array(nCase), wP = new Map();
      let cTotal = 0;
      for (const g of bits(cg)) {
        const ss = bsAnd(M.ssd, R['gpu>ssd'][g]), sg = bsCount(ss);
        if (!sg) continue;
        const G = group(X.gGroup[g]);
        if (!G.any) continue;
        const pg = bsAnd(M.psu, X.gpuPsu[h][g]);
        if (!bsAny(pg)) continue;
        const gk = R['gpu>case'][g], pid = X.pGroup[h][g];
        let wp = wP.get(pid), Ncg = 0;
        for (const k of caseIdx) {
          if (!L[k] || !G.Q[k] || !has(gk, k)) continue;
          const p = cnt2(pg, R['case>psu'][k]);
          if (!p) continue;
          const v = L[k] * p * G.Q[k];
          Ncg += v;
          n.case[k] += sign * sg * v;
          wL[k] += sg * p * G.Q[k];
          if (!wp) { wp = new Float64Array(nCase); wP.set(pid, wp); }
          wp[k] += sg * L[k] * G.Q[k];
          G.wQ[k] += sg * L[k] * p;
        }
        if (!Ncg) continue;
        G.used = true;
        cTotal += sg * Ncg;
        n.gpu[g] += sign * sg * Ncg;
        for (const s of bits(ss)) n.ssd[s] += sign * Ncg;
      }
      if (!cTotal) continue;
      total += cTotal;
      n.cpu[c] += sign * cTotal;
      for (const k of caseIdx) if (wL[k]) for (const l of bits(bsAnd(ccool, R['case>cooler'][k]))) n.cooler[l] += sign * wL[k];
      for (const [pid, wp] of wP) {
        const row = bsAnd(M.psu, X.pRows[h][pid]);
        for (const k of caseIdx) if (wp[k]) for (const p of bits(bsAnd(row, R['case>psu'][k]))) n.psu[p] += sign * wp[k];
      }
      for (const G of groups.values()) {
        if (!G.used) continue;
        for (const m of G.mbs) {
          if (!G.Rm[m]) continue;
          let x = 0;
          for (const k of bits(bsAnd(M.case, R['mb>case'][m]))) x += G.wQ[k];
          if (!x) continue;
          n.mb[m] += sign * x * G.Rm[m];
          for (const r of bits(bsAnd(bsAnd(cram, R['mb>ram'][m]), G.ram))) n.ram[r] += sign * x;
        }
      }
    }
    return total;
  }

  /* --- 정렬 순서대로 조합 뽑기 ---
   * 조합 키 = SORTS 의 키를 8칸에 걸쳐 합친 값(판매량은 합, 대수는 가장 모자란 부품). 작을수록 앞.
   *  · 조합이 적으면(ENUM_MAX 이하) 전부 늘어놓고 정렬
   *  · 판매량 순: 칸을 하나씩 정하며 '정한 데까지로 만들 수 있는 가장 앞선 조합의 키'를 정확히 계산(bestKey)해
   *    그 키가 작은 쪽부터 파고든다(최선 우선) → 완성된 조합이 정확히 정렬 순서대로 나온다
   *  · 재고 순: 대수가 같은 층마다(대수 = u ⇔ 모든 부품 ≥ u 이고 어느 하나가 = u) 판매량 순으로 위와 같이 뽑는다 */
  const SEARCH = ['cpu', 'gpu', 'mb', 'ram', 'case', 'cooler', 'psu', 'ssd'];
  const SI = Object.fromEntries(SEARCH.map((t, i) => [t, i]));
  const FWD = {
    cpu: [['mb', 'cpu>mb'], ['ram', 'cpu>ram'], ['gpu', 'cpu>gpu'], ['cooler', 'cpu>cooler']],
    gpu: [['mb', 'gpu>mb'], ['ram', 'gpu>ram'], ['case', 'gpu>case'], ['ssd', 'gpu>ssd']],
    mb: [['ram', 'mb>ram'], ['case', 'mb>case']],
    case: [['cooler', 'case>cooler'], ['psu', 'case>psu']],
    ram: [], cooler: [], psu: [], ssd: [],
  };
  const ENUM_MAX = 20000;
  function heapPush(h, x, less) { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(h[i], h[p])) break; [h[i], h[p]] = [h[p], h[i]]; i = p; } }
  function heapPop(h, less) {
    const top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && less(h[l], h[m])) m = l; if (r < h.length && less(h[r], h[m])) m = r; if (m === i) break; [h[i], h[m]] = [h[m], h[i]]; i = m; }
    }
    return top;
  }
  const keyLess = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

  // 칸마다 키 성분 값(방향 곱한 값)을 한 번만 계산해 둔다
  function keyVals(X, keys) {
    const id = keys.map((k) => k.join(':')).join(',');
    X.kv = X.kv || {};
    if (!X.kv[id]) X.kv[id] = keys.map(([m, d]) => Object.fromEntries(PAIR_ORDER.map((t) => [t, Float64Array.from(X.dom[t], (g) => d * METRICS[m].of(t, g, X.opts))])));
    return X.kv[id];
  }
  const keyOps = (keys) => keys.map(([m, d]) => (METRICS[m].sum ? 0 : d < 0 ? 1 : 2)); // 0 합 · 1 큰 쪽 · 2 작은 쪽
  const comb = (op, a, b) => (op === 0 ? a + b : op === 1 ? (a > b ? a : b) : a < b ? a : b);
  function fullKey(X, keys, a) { // a: SEARCH 순서 부품 번호
    const V = keyVals(X, keys), ops = keyOps(keys);
    return V.map((v, j) => SEARCH.reduce((acc, t, i) => (i === 0 ? v[t][a[0]] : comb(ops[j], acc, v[t][a[i]])), 0));
  }

  // 마스크 M(칸 → 비트) 안의 맞는 조합 중 가장 앞선 키(없으면 null).
  // 첫 키가 판매량(합)이거나 키가 하나일 때 정확하다 — 부분마다 가장 앞선 것을 골라 합쳐도 앞뒤가 안 바뀌므로.
  function bestKey(X, M, keys) {
    const V = keyVals(X, keys), K = V.length, ops = keyOps(keys);
    const A = V[0], B = K > 1 ? V[1] : null;
    const c1 = (a, b) => comb(ops[0], a, b), c2 = K > 1 ? (a, b) => comb(ops[1], a, b) : () => 0;
    const b2 = (t, i) => (B ? B[t][i] : 0);
    const R = X.rel, nCase = X.dom.case.length;
    let o1 = 0, o2 = 0;
    const pickBest = (t, bs) => {
      let f = false;
      for (const i of bits(bs)) { const x1 = A[t][i], x2 = b2(t, i); if (!f || x1 < o1 || (x1 === o1 && x2 < o2)) { o1 = x1; o2 = x2; f = true; } }
      return f;
    };
    let found = false, best1 = 0, best2 = 0;
    for (const th of X.opts.color ? [1, 2] : [-1]) { // 색: 화이트·무색 / 블랙·무색 중 더 앞선 쪽
      const MM = {};
      let empty = false;
      for (const t of PAIR_ORDER) { MM[t] = th < 0 ? M[t] : bsAnd(M[t], X.tmask[t][th]); if (!bsAny(MM[t])) empty = true; }
      if (empty) continue;
      const caseIdx = bits(MM.case);
      const cb1 = new Float64Array(nCase), cb2 = new Float64Array(nCase), cok = new Uint8Array(nCase);
      for (const c of bits(MM.cpu)) {
        const h = X.hi[c];
        const cmb = bsAnd(MM.mb, R['cpu>mb'][c]), cram = bsAnd(MM.ram, R['cpu>ram'][c]);
        const ccool = bsAnd(MM.cooler, R['cpu>cooler'][c]), cg = bsAnd(MM.gpu, R['cpu>gpu'][c]);
        if (!bsAny(cmb) || !bsAny(cram) || !bsAny(ccool) || !bsAny(cg)) continue;
        let anyC = false;
        for (const k of caseIdx) { cok[k] = pickBest('cooler', bsAnd(ccool, R['case>cooler'][k])) ? 1 : 0; if (cok[k]) { cb1[k] = o1; cb2[k] = o2; anyC = true; } }
        if (!anyC) continue;
        const gCache = new Map(), pCache = new Map();
        const mbCase = (id) => { // 케이스 k 에 들어갈 (보드 + 그 보드에 꽂을 램) 중 가장 앞선 값
          if (gCache.has(id)) return gCache.get(id);
          const row = X.gRows[id], v1 = new Float64Array(nCase), v2 = new Float64Array(nCase), ok = new Uint8Array(nCase);
          for (const m of bits(bsAnd(cmb, row.mb))) {
            if (!pickBest('ram', bsAnd(bsAnd(cram, R['mb>ram'][m]), row.ram))) continue;
            const m1 = c1(A.mb[m], o1), m2 = c2(b2('mb', m), o2);
            for (const k of bits(bsAnd(MM.case, R['mb>case'][m]))) if (!ok[k] || m1 < v1[k] || (m1 === v1[k] && m2 < v2[k])) { v1[k] = m1; v2[k] = m2; ok[k] = 1; }
          }
          const r = { v1, v2, ok };
          gCache.set(id, r);
          return r;
        };
        const psuCase = (pid) => { // 케이스 k 에 들어갈 파워 중 가장 앞선 값
          if (pCache.has(pid)) return pCache.get(pid);
          const row = bsAnd(MM.psu, X.pRows[h][pid]), v1 = new Float64Array(nCase), v2 = new Float64Array(nCase), ok = new Uint8Array(nCase);
          for (const k of caseIdx) if (pickBest('psu', bsAnd(row, R['case>psu'][k]))) { v1[k] = o1; v2[k] = o2; ok[k] = 1; }
          const r = { v1, v2, ok };
          pCache.set(pid, r);
          return r;
        };
        for (const g of bits(cg)) {
          if (!pickBest('ssd', bsAnd(MM.ssd, R['gpu>ssd'][g]))) continue;
          const s1 = o1, s2 = o2;
          const G = mbCase(X.gGroup[g]), P = psuCase(X.pGroup[h][g]), gk = R['gpu>case'][g];
          let f = false, k1 = 0, k2 = 0;
          for (const k of caseIdx) {
            if (!cok[k] || !G.ok[k] || !P.ok[k] || !has(gk, k)) continue;
            const x1 = c1(c1(c1(A.case[k], cb1[k]), G.v1[k]), P.v1[k]);
            const x2 = c2(c2(c2(b2('case', k), cb2[k]), G.v2[k]), P.v2[k]);
            if (!f || x1 < k1 || (x1 === k1 && x2 < k2)) { k1 = x1; k2 = x2; f = true; }
          }
          if (!f) continue;
          const t1 = c1(c1(c1(A.cpu[c], A.gpu[g]), s1), k1), t2 = c2(c2(c2(b2('cpu', c), b2('gpu', g)), s2), k2);
          if (!found || t1 < best1 || (t1 === best1 && t2 < best2)) { best1 = t1; best2 = t2; found = true; }
        }
      }
    }
    return found ? (K > 1 ? [best1, best2] : [best1]) : null;
  }

  // 칸 i(=t)에 부품 v 를 넣었을 때 뒤 칸 마스크를 좁힌다(맞는 쌍만 남김·색 정하기). 막히면 null
  function narrow(X, m, a, th, i, v) {
    const t = SEARCH[i];
    m = m.slice();
    m[i] = bsEmpty(X.dom[t].length); setBit(m[i], v);
    for (const [u, rk] of FWD[t]) { const ui = SI[u]; m[ui] = bsAnd(m[ui], X.rel[rk][v]); if (!bsAny(m[ui])) return null; }
    if (t === 'gpu') { m[SI.psu] = bsAnd(m[SI.psu], X.gpuPsu[X.hi[a[0]]][v]); if (!bsAny(m[SI.psu])) return null; }
    const c = X.col[t][v];
    if (c && !th) {
      th = c;
      for (let j = i + 1; j < SEARCH.length; j++) {
        const u = SEARCH[j];
        if (!COLOR_TYPES.includes(u)) continue;
        m[j] = bsAnd(m[j], X.tmask[u][c]);
        if (!bsAny(m[j])) return null;
      }
    }
    return { m, th };
  }
  const maskObj = (m) => Object.fromEntries(SEARCH.map((t, i) => [t, m[i]]));

  // 최선 우선: 키 = 그 갈래로 만들 수 있는 가장 앞선 조합의 키(정확) → 완성 조합이 키 순서대로 나온다
  function topExact(X, M0, keys, k, accept, stat) {
    const m0 = SEARCH.map((t) => M0[t]);
    const rootKey = bestKey(X, maskObj(m0), keys);
    if (!rootKey) return [];
    let seq = 0;
    const less = (a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i] < b.key[i]; return a.d !== b.d ? a.d > b.d : a.seq < b.seq; };
    const heap = [{ d: 0, a: [], th: 0, m: m0, key: rootKey, seq: seq++ }], found = [];
    while (heap.length && found.length < k) {
      const node = heapPop(heap, less);
      if (node.d === SEARCH.length) { if (!accept || accept(node.a)) found.push(node); continue; }
      if (stat && ++stat.steps > stat.max) { stat.cut = true; break; }
      for (const v of bits(node.m[node.d])) {
        const nx = narrow(X, node.m, node.a, node.th, node.d, v);
        if (!nx) continue;
        const key = bestKey(X, maskObj(nx.m), keys);
        if (!key) continue;
        heapPush(heap, { d: node.d + 1, a: node.a.concat(v), th: nx.th, m: nx.m, key, seq: seq++ }, less);
      }
    }
    return found.map((n) => ({ a: n.a, key: n.key }));
  }

  // 전부 늘어놓기(조합이 적을 때)
  function enumerate(X, M0, keys) {
    const out = [];
    const rec = (m, a, th) => {
      const i = a.length;
      if (i === SEARCH.length) { out.push({ a: a.slice(), key: fullKey(X, keys, a) }); return; }
      for (const v of bits(m[i])) {
        const nx = narrow(X, m, a, th, i, v);
        if (!nx) continue;
        a.push(v); rec(nx.m, a, nx.th); a.pop();
      }
    };
    rec(SEARCH.map((t) => M0[t]), [], 0);
    return out.sort((x, y) => (keyLess(x.key, y.key) ? -1 : keyLess(y.key, x.key) ? 1 : 0));
  }

  // 재고 순: 대수 층마다(많은순은 위에서, 적은순은 아래에서) 판매량 순으로
  function topByLevels(X, M0, keys, k, stat) {
    const desc = keys[0][1] < 0, rest = keys.slice(1);
    const cap = X.cap;
    const only = (t, mask, pred) => { const b = bsEmpty(X.dom[t].length); for (const i of bits(mask)) if (pred(cap[t][i])) setBit(b, i); return b; };
    const restrict = (preds) => { const M = {}; for (let i = 0; i < SEARCH.length; i++) { const t = SEARCH[i]; M[t] = only(t, M0[t], preds(i)); if (!bsAny(M[t])) return null; } return M; };
    const best = (M, d) => { const r = M && bestKey(X, M, [['units', d]]); return r ? d * r[0] : null; };
    let u = best(M0, desc ? -1 : 1);
    const out = [];
    while (u != null && Number.isFinite(u) && out.length < k) {
      // 대수 = u: 앞 칸들은 > u, j 칸이 처음으로 = u, 뒤 칸들은 ≥ u (서로 겹치지 않게 나눔)
      const runs = [];
      for (let j = 0; j < SEARCH.length; j++) {
        const M = restrict((i) => (i < j ? (c) => c > u : i === j ? (c) => c === u : (c) => c >= u));
        if (M) runs.push(...topExact(X, M, rest, k - out.length, null, stat));
      }
      runs.sort((x, y) => (keyLess(x.key, y.key) ? -1 : keyLess(y.key, x.key) ? 1 : 0));
      for (const r of runs.slice(0, k - out.length)) out.push({ a: r.a, key: fullKey(X, keys, r.a) });
      if (stat && stat.cut) break;
      if (desc) { // 다음 층: 어느 부품이 < u 인 조합 중 가장 큰 대수
        let nu = null;
        for (let j = 0; j < SEARCH.length; j++) {
          const v = best(restrict((i) => (i < j ? (c) => c >= u : i === j ? (c) => c < u : () => true)), -1);
          if (v != null && (nu == null || v > nu)) nu = v;
        }
        u = nu;
      } else u = best(restrict(() => (c) => c > u), 1); // 다음 층: 모든 부품이 > u 인 조합 중 가장 작은 대수
    }
    return out;
  }

  // 정렬 순서대로 맞는 조합 k개 → { builds: [{build, units, limit, sales}], partial }
  // enumMax: 이 수 이하면 전부 늘어놓고 정렬(시험에서 0을 주면 늘 탐색으로)
  function topBuilds(X, picks, sortKey, k, space, enumMax) {
    const keys = sortKeys(sortKey);
    space = space || countSpace(X, picks);
    if (!(space.total > 0)) return { builds: [], partial: false };
    if (!X.cap) X.cap = Object.fromEntries(PAIR_ORDER.map((t) => [t, Float64Array.from(X.dom[t], (g) => capOf(t, g, X.opts))]));
    const M0 = {};
    for (const t of PAIR_ORDER) { M0[t] = bsEmpty(X.dom[t].length); space.n[t].forEach((v, i) => { if (v > 0.5) setBit(M0[t], i); }); }
    const stat = { steps: 0, max: 4000, cut: false };
    const list = space.total <= (enumMax == null ? ENUM_MAX : enumMax) ? enumerate(X, M0, keys).slice(0, k)
      : METRICS[keys[0][0]].sum ? topExact(X, M0, keys, k, null, stat) : topByLevels(X, M0, keys, k, stat);
    const builds = list.map(({ a }) => {
      const build = {};
      SEARCH.forEach((t, i) => { build[t] = X.dom[t][a[i]]; });
      const u = countUnits(build, X.opts);
      return { build, units: u.units, limit: u.limit, sales: SEARCH.reduce((s, t) => s + METRICS.sales.of(t, build[t]), 0) };
    });
    return { builds, partial: stat.cut };
  }

  // 칸 목록에서 빠진 부품의 까닭 — 조건(재고·스펙) → 고른 부품과 안 맞음 → 나머지 칸을 못 채움
  function whyOut(X, picks, type, g) {
    if (X.out[type].has(g.key)) return X.out[type].get(g.key);
    const others = {};
    for (const t of PAIR_ORDER) if (t !== type && picks && picks[t]) others[t] = picks[t];
    const c = compatible(type, g, others, X.opts);
    if (!c.ok) return c.reasons;
    return ['고른 부품과는 맞지만, 나머지 칸까지 맞게 채울 부품이 없어요'];
  }

  function countUnits(build, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    let units = Infinity, limit = null;
    for (const t of ['cpu', ...ORDER]) {
      const g = build && build[t];
      if (!g || g.none) continue;
      const need = needOf(t, g, opts);
      const u = Math.floor((g.stock || 0) / need);
      if (u < units) { units = u; limit = { type: t, group: g, need, stock: g.stock }; }
    }
    return { units: units === Infinity ? 0 : units, limit };
  }

  /* ======================= 표시 이름·타이틀·검색 ======================= */
  function capLabel(gb) { return gb >= 1000 ? `${gb / 1000}TB` : `${gb}GB`; }
  function tidy(t) { return t.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,)])/g, '$1').trim(); }
  function cleanName(name, type) {
    let t = String(name || '').replace(/[#＃]/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(ERP_PREFIX, '');
    t = t.replace(/\(\s*(?:멀티팩\s*\(?\s*정품\s*\)?|수입\s*-\s*벌크|정품|벌크|수입|병행|해외구매|국내정품|멀티팩)\s*\)/g, ' ');
    t = t.replace(/(?:^|\s)(?:정품트레이|병행벌크|멀티팩정품)(?=\s|$)/g, ' ');
    for (const d of DISTRIBUTORS) t = t.replace(new RegExp(`(^|\\s|\\()${d}(?=\\s|$|\\))`, 'g'), '$1');
    // 끝에 붙은 (브랜드) 는 앞으로: "… 8GB(MSI)" → "MSI …"
    const tail = t.match(/\(\s*([A-Za-z][A-Za-z0-9 .\-]*)\s*\)\s*$/);
    if (tail && (type === 'gpu' || type === 'ssd') && !/^(BLACK|WHITE|BK|WH)$/i.test(tail[1].trim())) t = `${tail[1].trim()} ${t.slice(0, tail.index)}`;
    if (type === 'cpu') t = t.replace(/\([^)]*\)/g, ' ').replace(/(?:^|\s)(?:피카소|버미어|라파엘|그래니트\s*릿지|애로우레이크|랩터레이크(?:\s*리프레시)?)(?=\s|$)/g, ' ');
    else t = t.replace(/\(\s*([^()]+?)\s*\)/g, ' $1 ');
    return tidy(t);
  }
  /* ---------- 데스크탑썸네일과 같은 상품명 ----------
   * plugins/desktop-thumbnail.html 의 Matcher(원본 tools/matcher.mjs) 이름 규칙을 그대로 옮겼다.
   * 고치려면 그쪽과 같이 고칠 것 — tests/stock-build-engine.test.js 가 그 파일의 Matcher 를
   * 직접 실행해 결과가 같은지 대조한다. */
  const THUMB = (() => {
    const DISTRIBUTORS = [
      '대원씨티에스', '피씨디렉트', '제이씨현', '인텍앤컴퍼니', '인텍앤컴', '앤컴퍼니',
      'STCOM', '디앤디컴', '에즈윈', '코잇', '도우정보', '이엠텍', '서린', '아이보라',
      '한성컴퓨터', '슈컴', '아스크텍', '파인인포', '아이코다', '컴포인트', '웨이코스',
      '유니바이오', '태진인포텍', '조이젠', '씨넥스존', '이지렉', '엠지솔루션',
    ];
    const PACKAGING = ['정품', '멀티팩', '밸류팩', '벌크', '병행', '병행수입', '국내정품', '수량별배송비'];
    const VARIANT_NOISE = ['중고', '해외구매', '리퍼', '리퍼비시'];
    const NOISE = new Set([...DISTRIBUTORS, ...PACKAGING, ...VARIANT_NOISE].map((s) => s.toUpperCase()));
    const ERP_PREFIXES = /^(?:DESK\s+)?(?:CPU|RAM|VGA|GPU|SSD|HDD|CASE|POWER|COOLER|M\/B|메인보드|그래픽카드|타워쿨러|공랭쿨러|수랭쿨러|쿨러|파워|케이스)\s+/i;
    const ERP_TAIL = /[#＃]\s*$/;
    const RAM_FLUFF = /\s+(?:블랙|화이트|실버|블루|레드)?\s*패키지$/gi;
    const SPEC_FLUFF = /\b(?:UDIMM|SODIMM|DIMM)(?:\s+M)?\b|_?히트싱크\s*미포함/gi;

    function normalize(raw) {
      let s = String(raw ?? '').normalize('NFKC').trim();
      s = s.replace(ERP_TAIL, '').trim();
      let prev;
      do { prev = s; s = s.replace(ERP_PREFIXES, ''); } while (s !== prev);
      s = s.replace(/\bDDR(\d)\s+PC\d-(\d{3,5})/gi, 'DDR$1-$2');
      s = s.replace(/\bPC(\d)-(\d{3,5})/gi, (_, g, sp) => `DDR${Number(g) + 1}-${sp}`);
      s = s.replace(/\bDDR(\d)\s+(\d{4,5})\b/gi, 'DDR$1-$2');
      s = s.replace(SPEC_FLUFF, ' ');
      s = s.replace(/\bTF\b/g, 'Triple Fan');
      return s.replace(/\s+/g, ' ').trim();
    }
    function stripCapacity(s) {
      return String(s ?? '')
        .replace(/\(?\s*\d+\s*[GT]B?\s*\(\s*\d+\s*G?B?\s*[X×]\s*\d+\s*\)\s*\)?/gi, ' ')
        .replace(/\(?\s*\d+\s*(?:GB|TB|G|T)\b\s*\)?/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    function parseCapacity(raw) {
      const s = String(raw ?? '').normalize('NFKC');
      const kit = s.match(/(\d+)\s*([GT])B?\s*\(\s*(\d+)\s*([GT])?B?\s*[X×]\s*(\d+)\s*\)/i);
      if (kit) return { per: Number(kit[3]), unit: (kit[4] || kit[2]).toUpperCase() + 'B', count: Number(kit[5]) };
      const one = s.match(/(\d+)\s*(GB|TB)\b/i);
      if (one) return { per: Number(one[1]), unit: one[2].toUpperCase(), count: 1 };
      return null;
    }
    function formatCapacity(cap) {
      if (!cap) return '';
      if (cap.count <= 1) return `(${cap.per}${cap.unit})`;
      return `(${cap.per * cap.count}${cap.unit}(${cap.per}${cap.unit}x${cap.count}))`;
    }
    function replaceTrailingCapacity(name, capText) {
      if (!capText) return name;
      const stripped = stripCapacity(name).replace(/\s*\(\s*\)\s*$/, '').trim();
      return `${stripped} ${capText}`.replace(/\s+/g, ' ').trim();
    }
    function cleanDanawaName(name) {
      let s = String(name ?? '');
      s = s.replace(/\(([^()]*)\)/g, (whole, inner) => {
        const words = inner.trim().split(/\s+/).filter(Boolean);
        if (words.length && words.every((w) => NOISE.has(w.toUpperCase()))) return ' ';
        return whole;
      });
      for (const w of [...DISTRIBUTORS, ...PACKAGING, ...VARIANT_NOISE]) {
        s = s.replace(new RegExp(`(?:^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'gi'), ' ');
      }
      return s.replace(/\s+/g, ' ').replace(/\s+(?=[)\]])/g, '').trim();
    }
    function cleanErpName(raw, category) {
      let s = normalize(raw);
      if (category === 'ram') s = s.replace(RAM_FLUFF, ' ');
      for (const w of DISTRIBUTORS) {
        s = s.replace(new RegExp(`\\(\\s*${w}\\s*\\)|(?:^|\\s)${w}(?=\\s|$)`, 'gi'), ' ');
      }
      const brandTail = s.match(/^(.*?)\s*\(([A-Za-z][A-Za-z0-9.\s]{1,20})\)\s*$/);
      if (brandTail) s = `${brandTail[2].trim()} ${brandTail[1].trim()}`;
      return s.replace(/\s+/g, ' ').trim();
    }
    const RYZEN_TIER = /(?:라이젠|RYZEN)\s*[-]?\s*([3579])\b/i;
    const RYZEN_MODEL = /\b(\d{4}[A-Z0-9]{0,4})\b/;
    const THREADRIPPER = /(?:스레드리퍼|THREADRIPPER)/i;
    const INTEL_ULTRA = /(?:울트라|ULTRA)\s*[-]?\s*([3579])?/i;
    const INTEL_CORE_I = /\bI\s*([3579])\b|코어\s*I([3579])/i;
    function ultraTierFromModel(model) {
      const tens = Number(String(model)[1]);
      if (tens >= 8) return 9;
      if (tens >= 6) return 7;
      return 5;
    }
    function formatCpuName(raw) {
      const s = normalize(raw).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
      const upper = s.toUpperCase();
      if (THREADRIPPER.test(upper)) {
        const m = upper.match(/\b(\d{4}[A-Z]{0,2})\b/);
        if (!m) return null;
        const pro = /\bPRO\b/.test(upper) ? 'PRO ' : '';
        return { name: `AMD Ryzen™ Threadripper™ ${pro}${m[1]}`, model: m[1] };
      }
      const ryzen = upper.match(RYZEN_TIER);
      if (ryzen) {
        const after = upper.slice(upper.indexOf(ryzen[0]) + ryzen[0].length).replace(/\d\s*세대/g, ' ');
        const m = after.match(RYZEN_MODEL);
        if (!m) return null;
        return { name: `AMD Ryzen™ ${ryzen[1]} ${m[1]}`, model: m[1] };
      }
      if (/울트라|ULTRA/i.test(upper)) {
        const m = upper.replace(/시리즈\s*\d/g, ' ').match(/\b(\d{3})(K?F?)\b/);
        if (!m) return null;
        const model = m[1] + m[2];
        const tierMatch = upper.match(INTEL_ULTRA);
        const tier = (tierMatch && tierMatch[1]) ? Number(tierMatch[1]) : ultraTierFromModel(model);
        const plus = /\bPLUS\b/.test(upper) ? ' Plus' : '';
        return { name: `Intel® Core™ Ultra ${tier} ${model}${plus}`, model };
      }
      const corei = upper.match(INTEL_CORE_I);
      if (corei) {
        const tier = corei[1] || corei[2];
        const after = upper.replace(/\d+\s*세대/g, ' ');
        const m = after.match(/\b(\d{4,5}[A-Z]{0,3})\b/);
        if (!m) return null;
        return { name: `Intel® Core™ i${tier}-${m[1]}`, model: m[1] };
      }
      return null;
    }
    return { normalize, stripCapacity, parseCapacity, formatCapacity, replaceTrailingCapacity, cleanDanawaName, cleanErpName, formatCpuName };
  })();

  // 묶음의 대표 ERP 이름 — 다나와 짝을 찾은 코드가 있으면 그 이름
  function erpNameOf(g) {
    const code = g.danawa && g.danawa.erpCode && g.codes.find((c) => c.code === g.danawa.erpCode);
    return (code || g.codes[0] || { name: g.name }).name || g.name || '';
  }
  /* 다나와 짝이 없는 이름만 — 썸네일 규칙이 못 걷는 사내 표기를 먼저 걷는다.
   * (썸네일은 쿨러·파워를 안 그려서 'CPU쿨러'·'수냉쿨러'·'(BLACK)' 을 모르고, PC4-25600 을 DDR5 로 바꾼다) */
  const PC_SPEED = { 'PC4-19200': 'DDR4-2400', 'PC4-21300': 'DDR4-2666', 'PC4-23400': 'DDR4-2933', 'PC4-25600': 'DDR4-3200', 'PC5-38400': 'DDR5-4800', 'PC5-44800': 'DDR5-5600', 'PC5-51200': 'DDR5-6400' };
  function preCleanErp(raw) {
    let s = str(raw).replace(/[#＃]\s*$/, '').trim();
    s = s.replace(/^(?:(?:DESK|NOTE|DACE|CASE|CPU쿨러|타워쿨러|공랭쿨러|수냉쿨러|수랭쿨러|POWER|RAM|VGA|SSD|메인보드)\s+)+/i, '');
    s = s.replace(/\b(DDR[45])\s+(\d+\s*GB)\s+(PC[45]-\d{5})\b/i, (all, d, cap, pc) => `${PC_SPEED[pc.toUpperCase()] || d} ${cap}`);
    s = s.replace(/\b(PC[45]-\d{5})\b/gi, (pc) => PC_SPEED[pc.toUpperCase()] || pc);
    s = s.replace(/\(\s*\d+\s*GB\s*[xX×]\s*1\s*\)/g, ' ');
    s = s.replace(/\(?\s*(\d+)\s*GB\s*[*xX×]\s*2\s*\)?/g, (all, n) => ` ${Number(n) * 2}GB(${n}GBx2) `);
    s = s.replace(/\(\s*(?:수입|벌크|정품|병행|수입-벌크|멀티팩)\s*\)|(?<=[)\s])(?:수입|벌크)(?=\s|$)/g, ' ');
    s = s.replace(/\(\s*BLACK\s*\)/gi, '(블랙)').replace(/\(\s*WHITE\s*\)/gi, '(화이트)');
    return s.replace(/\s+/g, ' ').trim();
  }
  // 데스크탑썸네일 resolvePart 와 같은 결과: CPU 정식 표기 / 다나와 이름(유통사·포장 제거) / 램·SSD 총용량
  function displayName(type, g, options) {
    if (!g) return '';
    if (g.none) return '내장그래픽';
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    const raw = g.danawa ? erpNameOf(g) : preCleanErp(erpNameOf(g));
    const hit = g.danawa && g.danawa.name ? THUMB.cleanDanawaName(g.danawa.name) : '';
    if (type === 'cpu') {
      // 표기 형식은 썸네일과 같고, 원문은 다나와 이름을 먼저 쓴다(ERP 오기 '라이젠7 9950X3D' 방지)
      const src = (g.danawa && g.danawa.name) || raw;
      const cpu = THUMB.formatCpuName(src) || THUMB.formatCpuName(raw) || (g.chip ? THUMB.formatCpuName(g.chip) : null);
      if (!cpu) return THUMB.cleanErpName(raw, 'cpu');
      // 썸네일 규칙은 일반 라이젠의 PRO 를 떨어뜨린다 — 다른 제품이 되므로 살린다
      const pro = /(^|[^A-Z])PRO([^A-Z]|$)/i.test(THUMB.normalize(src).replace(/\([^)]*\)/g, ' '));
      return pro && !/\bPRO\b/.test(cpu.name) ? cpu.name.replace(` ${cpu.model}`, ` PRO ${cpu.model}`) : cpu.name;
    }
    if (type === 'ram' || type === 'ssd') {
      const cap = THUMB.parseCapacity(raw);
      const modules = type === 'ram' ? Math.max(1, needOf('ram', g, opts)) : 1;
      const total = cap ? { ...cap, count: cap.count * modules } : null;
      if (hit) return THUMB.replaceTrailingCapacity(hit, THUMB.formatCapacity(total));
      let text = THUMB.cleanErpName(raw, type);
      if (total && total.count > 1) {
        text = `${THUMB.stripCapacity(text).replace(/\(\s*\)/g, '').trim()} ${THUMB.formatCapacity(total)}`.replace(/\s+/g, ' ');
      }
      return text;
    }
    return hit || THUMB.cleanErpName(raw, type);
  }
  function gpuLabel(g) {
    if (!g) return '';
    if (g.none) return '내장그래픽';
    const s = g.spec || {};
    if (!s.model) return cleanName(g.name, 'gpu');
    let t = s.model.replace(/TI$/, 'Ti').replace(/SUPER$/, ' SUPER');
    if ((s.model === 'RTX5060TI' && s.vram === 16) || (s.model === 'RX9060XT' && s.vram === 8)) t += ` ${s.vram}GB`;
    return t;
  }
  function makeTitle(build, options) {
    const opts = { ...DEFAULT_OPTS, ...(options || {}) };
    const parts = [];
    const cpu = build.cpu && build.cpu.spec;
    parts.push(cpu && cpu.short ? cpu.short : build.cpu ? cleanName(build.cpu.name, 'cpu') : '');
    if (build.gpu) parts.push(gpuLabel(build.gpu));
    const plan = capPlan(build, opts);
    const ram = build.ram && build.ram.spec && build.ram.spec.stickGB ? build.ram.spec.stickGB * 2 : plan.ram ? plan.ram[0] : null;
    if (ram) parts.push(`${ram}GB`);
    const ssd = build.ssd && build.ssd.spec && build.ssd.spec.capGB ? build.ssd.spec.capGB : plan.ssd ? plan.ssd[0] : null;
    if (ssd) parts.push(capLabel(ssd));
    return parts.filter(Boolean).join(' / ');
  }
  const THUMB_ROWS = [{ key: 'gpu', label: 'GPU' }, { key: 'ssd', label: 'SSD' }, { key: 'ram', label: 'MEMORY' }, { key: 'mb', label: 'M/B' }, { key: 'cpu', label: 'CPU' }];
  function thumbRows(build, options, nameOf) {
    const rows = [];
    for (const { key, label } of THUMB_ROWS) {
      const g = build && build[key];
      if (!g || g.none) continue;
      rows.push({ key, label, text: nameOf ? nameOf(key, g) : displayName(key, g, options) });
    }
    return rows;
  }
  // 대표이미지 파일 이름 — 썸네일 summarize 와 같은 꼴: 9800X3D_RTX5070Ti_32GB
  function thumbFileName(build, options) {
    const bits = [];
    const cpu = build.cpu && THUMB.formatCpuName((build.cpu.danawa && build.cpu.danawa.name) || erpNameOf(build.cpu));
    if (cpu) bits.push(cpu.model);
    if (build.gpu && !build.gpu.none) bits.push(gpuLabel(build.gpu).replace(/\s+/g, ''));
    if (build.ram && build.ram.spec && build.ram.spec.stickGB) bits.push(`${build.ram.spec.stickGB * 2}GB`);
    return bits.join('_').replace(/[^A-Za-z0-9_.-]/g, '') || 'build';
  }

  function search(groups, type, query) {
    const squash = (v) => String(v || '').toLowerCase().replace(/[\s\-_/().,]/g, '');
    const q = String(query || '').trim();
    const whole = squash(q), words = q.split(/\s+/).map(squash).filter(Boolean);
    return groups.filter((g) => {
      if (g.type !== type) return false;
      if (!whole) return true;
      const hay = squash(g.codes.map((c) => `${c.code} ${c.name}`).join(' ') + ' ' + (g.danawa ? g.danawa.name : '') + ' ' + (g.chip || ''));
      return hay.includes(whole) || words.every((w) => hay.includes(w));
    }).sort(compareRank);
  }

  return {
    TYPES, ORDER, TYPE_LABEL, CATALOG_SLUG, DEFAULT_OPTS, NONE_GPU, GEN_TABLE, GPU_RANGE,
    parseCSV, csvObjects, loadWorkbook, attachCatalog, deriveSpecs, compatible, countUnits,
    STEPS, SORTS, sortParts, prepare, countSpace, topBuilds, whyOut, capOf,
    needOf, displayName, makeTitle, gpuLabel, capLabel, rankKey, compareRank, search, cleanName, buildSig, capPlan,
    thumbRows, thumbFileName, THUMB_ROWS,
    thumbNames: THUMB,
  };
});
