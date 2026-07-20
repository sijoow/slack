import cron from "node-cron";
import { config } from "./config.js";
import { logsCol } from "./rag/store.js";
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: config.claude.apiKey });

/** 최근 24시간 질문 로그를 요약해 리포트 문장을 만든다 */
export async function buildReport() {
  const col = await logsCol();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const rows = await col.find({ at: { $gte: since } }).toArray();

  if (!rows.length) return null; // 질문이 없으면 채널을 어지럽히지 않는다

  const notFound = rows.filter((r) => /찾지 못했|검색 결과 없음/.test(r.answer));
  const list = rows.map((r) => `- ${r.question}`).join("\n");

  const res = await client.messages.create({
    model: config.claude.model,
    max_tokens: 1500,
    system:
      "사내 AI 비서에 들어온 질문 목록을 보고 팀에 공유할 일일 리포트를 쓴다.\n" +
      "- 주제별로 묶고, 사내 문서 보강이 필요한 지점을 짚어준다.\n" +
      "- Slack 메시지 본문만 출력한다. 코드블록(```)으로 감싸지 않는다.\n" +
      "- 제목과 건수 요약은 이미 위에 붙으므로 다시 쓰지 않고 본문부터 시작한다.\n" +
      "- 굵게는 *별표* 하나, 목록은 •. 마크다운 #제목 문법은 쓰지 않는다.",
    messages: [
      {
        role: "user",
        content: `최근 24시간 질문 ${rows.length}건 (그중 사내 문서에서 답을 못 찾은 건 ${notFound.length}건):\n\n${list}`,
      },
    ],
  });

  const summary = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .replace(/^\s*```[a-z]*\n?|\n?```\s*$/g, "") // 모델이 코드펜스로 감싸는 경우 제거
    .trim();
  return `*📊 AI 비서 일일 리포트*\n질문 ${rows.length}건 · 미해결 ${notFound.length}건\n\n${summary}`;
}

/**
 * 리포트 예약. Slack 을 직접 import 하지 않고 전송 함수를 주입받는다 —
 * 그래야 `npm run report` 로 Slack 없이도 리포트를 검증할 수 있다.
 * @param {(text: string) => Promise<unknown>} send
 */
export function scheduleReport(send) {
  if (!cron.validate(config.report.cron)) {
    console.warn(`[report] 잘못된 CRON 식: ${config.report.cron} — 리포트를 끕니다`);
    return;
  }
  cron.schedule(
    config.report.cron,
    async () => {
      try {
        const text = await buildReport();
        if (text) await send(text);
      } catch (e) {
        console.error("[report] 실패:", e.message);
      }
    },
    { timezone: "Asia/Seoul" },
  );
  console.log(`[report] 예약됨: ${config.report.cron} (Asia/Seoul) → ${config.report.channel}`);
}
