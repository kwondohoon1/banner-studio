# 배너 스튜디오 스킬 (`banner-studio`)

AI 코딩 도구(Claude Code, Codex 등)에 넣으면, 그 AI가 배너 스튜디오 규칙을 알고 작업한다.
- 배너를 부탁하면 먼저 **이미 있는 플러그인**에서 맞는 걸 찾아 쓰는 법을 안내한다(원하면 대신 돌려 SVG까지). 없으면 플러그인 제작을 제안한다.
- 에디터에 붙는 **배너 생성 플러그인**을 새로 만든다.
- 기존 플러그인을 **고친다.**
- 에디터에서 바로 고칠 수 있는 **배너 SVG**를 만든다.

스킬 폴더: [`skills/banner-studio/`](banner-studio/)

```
banner-studio/
├── SKILL.md                    # 작업 순서와 꼭 지킬 약속
├── references/                 # 필요할 때만 읽는 자세한 규칙
│   ├── plugin-contract.md      #   에디터 연결·이미지·정식 등록·기존 플러그인 고칠 때
│   ├── svg-rules.md            #   에디터에서 고칠 수 있는 SVG 규칙
│   ├── fonts.md                #   폰트 고르기(주소 확인된 목록)·넣는 법·자가진단
│   └── ui-design.md            #   플러그인 화면 베이지 톤 디자인
├── assets/plugin-template.html # 실제 에디터에서 동작 확인한 플러그인 견본
└── scripts/
    ├── list_plugins.py         # 지금 등록된 플러그인 목록(새로 만들기 전에 찾기)
    ├── check_plugin.py         # 플러그인 검사(정적 + --run: 실제로 띄워 SVG 받아 검사, 사이트 주소도 가능)
    └── check_svg.py            # SVG 검사(--online: 폰트 주소 확인, --render: 그려서 넘침·겹침 확인)
```

## 설치

### Claude Code

Claude Code 대화창에 차례로 입력한다.

```
/plugin marketplace add kwondohoon1/banner-studio
/plugin install banner-studio@banner-studio
```

터미널이라면 `claude plugin marketplace add kwondohoon1/banner-studio` → `claude plugin install banner-studio@banner-studio`.
설치 뒤 새 대화부터 적용된다. 배너 플러그인을 만들어 달라고 하면 알아서 쓰고, 직접 부를 때는 `/banner-studio:banner-studio`.
업데이트: `/plugin marketplace update banner-studio`

### Codex

Codex 대화창에 입력한다.

```
$skill-installer install https://github.com/kwondohoon1/banner-studio/tree/main/skills/banner-studio
```

설치 뒤 Codex를 다시 시작한다. 직접 부를 때는 `$banner-studio`.

### 어느 도구든 한 줄로 (Node.js 필요)

```
npx skills add kwondohoon1/banner-studio -g
```

`-g`는 내 컴퓨터 전체에 설치한다. 빼면 지금 폴더(프로젝트)에만 설치한다.
도구를 고르려면 `-a claude-code -a codex`를 붙인다.

### claude.ai · Claude 데스크톱 앱(채팅)

1. [banner-studio.zip](https://github.com/kwondohoon1/banner-studio/releases/download/skill/banner-studio.zip)을 받는다. `skills/banner-studio`가 바뀔 때마다 자동으로 최신이 된다.
2. claude.ai 스킬 관리 화면(사용자 지정 → 스킬 → 추가 → 스킬 업로드)에 ZIP을 그대로 올린다.

팀 요금제에서는 관리자가 사용자 스킬을 허용해 둬야 업로드 메뉴가 보인다.

### 직접 복사

`skills/banner-studio` 폴더를 통째로 아래 위치에 복사한다.

| 도구 | 위치 |
|---|---|
| Claude Code | `~/.claude/skills/banner-studio/` |
| Codex | `~/.agents/skills/banner-studio/` |

Windows에서 `~`는 `C:\Users\<이름>`이다.

## 검사 스크립트만 쓰기

스킬 없이도 바로 돌릴 수 있다. Python 3가 필요하고, `--run`에는 Playwright가 추가로 필요하다.

```
python skills/banner-studio/scripts/check_plugin.py plugins/gift.html --repo --run
python skills/banner-studio/scripts/check_svg.py 배너.svg --online --render
python skills/banner-studio/scripts/list_plugins.py 사은품
```

## 스킬을 고칠 때

- `skills/banner-studio/` 안만 고치면 된다. 위 설치 방법 모두가 이 폴더를 가져간다.
- 기존 플러그인 계약 문서 [`PLUGIN_SPEC.md`](../PLUGIN_SPEC.md)와 내용이 겹친다. 에디터 계약이 바뀌면 둘 다 고친다.
- 플러그인 Claude Code 버전은 `.claude-plugin/marketplace.json`의 `version`이다. 올려야 설치한 사람이 업데이트를 받는다.
