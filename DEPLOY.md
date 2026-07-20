# 배포 인수인계

## 현재 상태

| 항목 | 상태 |
|---|---|
| Vercel 프로젝트 | ✅ `sijoows-projects/slack-ai-assistant` |
| 프로덕션 배포 | ✅ https://slack-ai-assistant-mu.vercel.app |
| 환경변수 8개 | ✅ ANTHROPIC_API_KEY · CLAUDE_MODEL · MONGODB_URL · SLACK_AGENT_DB · NOTION_TOKEN · REPORT_CHANNEL · ADMIN_PASSWORD · CRON_SECRET |
| Deployment Protection | 🔴 **켜져 있음 → 꺼야 Slack이 들어옴** |
| SLACK_BOT_TOKEN / SLACK_SIGNING_SECRET | 🔴 아직 없음 |

관리자 비밀번호는 `.env` 의 `ADMIN_PASSWORD` 참고 (아이디는 비우고 비밀번호만 입력).

---

## 남은 작업 4단계

### 1. Deployment Protection 끄기 ⚠️ 필수

https://vercel.com/sijoows-projects/slack-ai-assistant/settings/deployment-protection

→ **Vercel Authentication** → **Disabled** → Save

Vercel 기본 보호는 우리 앱보다 앞단에서 모든 요청을 막는다. Slack 서버는 Vercel SSO 로그인을
할 수 없으므로 이걸 켜둔 채로는 봇이 절대 동작하지 않는다.

대신 아래 세 가지가 각 경로를 지킨다 (로컬 검증 완료):

| 경로 | 보호 수단 |
|---|---|
| 관리자 화면 · 문서 API | `ADMIN_PASSWORD` Basic 인증 |
| `/api/slack/events` | HMAC 서명 검증 (단위테스트 6/6) |
| `/api/cron/report` | `CRON_SECRET` |

### 2. Slack 앱 만들고 토큰 발급

https://api.slack.com/apps → **Create New App** → From scratch

| 메뉴 | 할 일 | 얻는 값 |
|---|---|---|
| **Basic Information** | Signing Secret 복사 | `SLACK_SIGNING_SECRET` |
| **OAuth & Permissions** | Bot Token Scopes: `app_mentions:read`, `chat:write`, `im:history`, `im:read`, `im:write` | |
| **Install App** | Install to Workspace | `SLACK_BOT_TOKEN` (`xoxb-...`) |

> Socket Mode 는 **끈 채로 둔다.** 켜면 Request URL 을 안 쓴다.

### 3. Vercel에 토큰 2개 추가 후 재배포

https://vercel.com/sijoows-projects/slack-ai-assistant/settings/environment-variables

`SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` 추가 (Production/Preview/Development 모두 체크).

**환경변수는 추가만으로 반영되지 않는다 — 반드시 재배포:**

```bash
cd "C:\Users\Yogibo Design\Desktop\slackAgent"
npx vercel --prod
```

또는 Vercel 대시보드 → Deployments → 최신 배포 → **Redeploy**

### 4. Slack Request URL 연결

**Event Subscriptions** → Enable Events → Request URL:

```
https://slack-ai-assistant-mu.vercel.app/api/slack/events
```

`Verified ✓` 가 떠야 한다. 안 뜨면 1번(보호 해제)이나 3번(재배포)을 건너뛴 것이다.

→ **Subscribe to bot events**: `app_mention`, `message.im` → Save Changes
→ 워크스페이스에 앱 재설치 안내가 뜨면 재설치

---

## 확인

```bash
# 배포 상태 (env 연결 여부가 한눈에)
curl -u ":<ADMIN_PASSWORD>" https://slack-ai-assistant-mu.vercel.app/api/health
```

`{"env":{"claude":true,"mongo":true,"slackBot":true,"slackSigning":true,...}}` 이면 완료.

그다음 Slack 에서 봇에게 DM: **"3년차인데 연차 며칠이야?"**

---

## 안 될 때

| 증상 | 원인 |
|---|---|
| Request URL 검증 실패 | Deployment Protection 이 아직 켜져 있음 |
| 봇이 무응답 | `SLACK_SIGNING_SECRET` 추가 후 재배포를 안 함 → 요청이 전부 401 |
| 같은 질문에 답이 여러 번 | 정상적으로는 차단됨. 계속되면 MongoDB 연결 확인 |
| `/api/health` 에 `mongoError` | MongoDB Atlas → Network Access 에 `0.0.0.0/0` 허용 필요 |
| 리포트가 안 옴 | Vercel Cron 은 UTC 기준. `vercel.json` 의 `0 0 * * 1-5` = 한국시간 09:00 |
