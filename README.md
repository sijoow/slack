# Slack 사내 AI 업무비서 (RAG + Tool Calling Agent)

Slack 에서 `@봇` 을 부르면 **사내 문서를 근거로** 답하는 AI 비서. 추측하지 않고 검색한 뒤 출처를 밝히며,
필요하면 메모 저장·Notion 페이지 생성 같은 실제 행동까지 수행한다. 매일 아침엔 전날 질문을 요약해 리포트를 올린다.

## 왜 만들었나

사내 규정·배포 절차 같은 질문은 답이 문서에 있는데도 매번 사람에게 물어보게 된다.
일반 챗봇에 물으면 그럴듯하지만 **틀린 답**을 하기 때문에 오히려 위험하다.
그래서 "모르면 모른다고 말하는" 것을 1순위 요구사항으로 잡고 설계했다.

## 아키텍처

```
Slack (Socket Mode)
   │  @멘션 / DM
   ▼
Bolt 핸들러 ──▶ Agent 루프 (Claude claude-sonnet-5)
   │              │  stop_reason === "tool_use" 인 동안 반복 (최대 8턴)
   │              ▼
   │           Tools ── search_docs ─▶ MongoDB (BM25 검색)
   │                  ├ list_docs
   │                  ├ save_note   ─▶ 대화 내용을 문서로 재색인
   │                  └ create_notion_page ─▶ Notion API
   │
   └──▶ logs 컬렉션 ──▶ node-cron (매일 09:00 KST) ──▶ 일일 리포트
```

## 설계에서 고민한 것

**1. 임베딩 대신 BM25를 썼다.**
사내 문서는 수백~수천 청크 규모다. 이 규모에서 임베딩은 색인 API 비용과 재색인 지연을 만드는 데 비해
검색 품질 이득이 크지 않았다. 오히려 "연차", "코어타임" 같은 **한국어 고유명사·사내 용어**는
키워드 매칭이 더 정확하다. 조사(은/는/이/가…)를 떼는 토크나이저를 붙여 `"휴가는"` 과 `"휴가"` 가 함께 잡히게 했다.

```js
const JOSA = /(은|는|이|가|을|를|에|에서|으로|로|와|과|의|도|만|까지|부터|…)$/;
// "휴가는 어떻게 신청하나요?" → ['휴가', '어떻게', '신청하나요']
```

**2. 환각 방지는 프롬프트가 아니라 구조로.**
"사내 규정 질문은 반드시 `search_docs` 를 먼저 호출하라"를 시스템 프롬프트에 넣고,
검색 결과가 없으면 솔직히 말하도록 했다. 실제 테스트에서 문서에 없는 "주차비 지원"을 물었을 때
세 번 재검색한 뒤 *"사내 문서에서 찾지 못했습니다"* 로 답했다 — 지어내지 않았다.

**3. 도구가 죽어도 대화는 살아야 한다.**
`runTool` 은 예외를 잡아 `is_error: true` 로 돌려준다. Notion 토큰이 없어도 봇은 멈추지 않고
"Notion 이 설정되지 않았습니다"라고 안내한 뒤 대화를 이어간다.

**4. 리포트를 Slack 에서 분리했다.**
`scheduleReport(send)` 는 전송 함수를 주입받는다. 덕분에 Slack 토큰 없이도 `npm run report` 로
리포트 로직만 검증할 수 있고, 나중에 이메일·Teams 로 보내도 리포트 코드는 그대로다.

**5. 응답 지연을 UX로 흡수했다.**
Claude 응답은 4~6초 걸린다. 먼저 `_생각 중…_` 을 올린 뒤 `chat.update` 로 교체해,
사용자가 "먹통인가?" 하고 다시 묻는 상황을 없앴다.

## 실행

```bash
npm install
cp .env.example .env      # 값 채우기
npm run seed              # 데모 문서 색인
npm start                 # Slack 토큰이 있으면 봇, 없으면 CLI 모드
```

| 명령 | 설명 |
|---|---|
| `npm start` | 봇 실행 (Socket Mode). 토큰이 없으면 CLI 대화 모드로 폴백 |
| `npm run seed` | 데모용 사내 문서 4종 색인 |
| `npm run ingest ./docs` | 로컬 `.md`/`.txt` 폴더를 색인 |
| `npm run report` | 일일 리포트를 지금 생성해 출력 |

## Slack 앱 설정

1. api.slack.com/apps → **Create New App** → From scratch
2. **Socket Mode** ON → App-Level Token 발급 (`connections:write`) → `SLACK_APP_TOKEN`
3. **OAuth & Permissions** → Bot Token Scopes: `app_mentions:read`, `chat:write`, `im:history`, `im:read`, `im:write`
4. **Event Subscriptions** → Subscribe to bot events: `app_mention`, `message.im`
5. 워크스페이스에 설치 → Bot User OAuth Token → `SLACK_BOT_TOKEN`

## 동작 예시

```
나 > 3년차인데 연차 며칠이야?
봇 > 3년 차부터는 15일에서 가산이 시작되는 시점이라 *16일*입니다.
     (1년 이상 15일 기본, 3년 차부터 2년마다 1일씩 가산, 최대 25일)
     출처: 연차 및 휴가 규정
     (도구: search_docs)

나 > 회사 주차비 지원해줘?
봇 > 주차비 지원 관련 내용은 사내 문서에서 찾지 못했습니다.
     복리후생 담당 부서에 직접 문의해보시는 게 정확할 것 같아요.
     (도구: search_docs, search_docs, search_docs)
```

## 기술 스택

Node.js 20+ · Slack Bolt (Socket Mode) · Claude API (Tool Calling, Adaptive Thinking, Streaming) ·
MongoDB · node-cron · Notion API
