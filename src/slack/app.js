import pkg from "@slack/bolt";
import { config } from "../config.js";
import { ask } from "../agent/agent.js";

const { App } = pkg;

// 스레드별 대화 맥락. 프로세스 메모리라 재시작 시 초기화된다 —
// Slack 스레드는 대부분 짧게 끝나므로 DB까지 쓰지 않았다.
const threads = new Map();
const MAX_HISTORY = 12; // 메시지 개수 (오래된 건 잘라 토큰 비용을 막는다)

export function createSlackApp() {
  const app = new App({
    token: config.slack.botToken,
    appToken: config.slack.appToken,
    socketMode: true, // 공개 URL 없이 로컬/사내망에서 바로 동작
  });

  // 멘션(@봇) 또는 DM 에 반응
  app.event("app_mention", (args) => handle(args, true));
  app.message(async (args) => {
    if (args.message.channel_type === "im" && !args.message.bot_id) await handle(args, false);
  });

  app.error(async (err) => console.error("[slack] ", err));
  return app;
}

async function handle({ event, message, say, client }, isMention) {
  const ev = event || message;
  const text = String(ev.text || "").replace(/<@[^>]+>/g, "").trim();
  if (!text) return;

  const threadTs = ev.thread_ts || ev.ts;
  const key = `${ev.channel}:${threadTs}`;

  // 처리 중임을 즉시 알린다 (Claude 응답까지 몇 초 걸린다)
  const placeholder = await say({ text: "_생각 중…_", thread_ts: threadTs });

  try {
    const { text: answer, messages } = await ask(text, threads.get(key) || []);
    threads.set(key, messages.slice(-MAX_HISTORY));

    await client.chat.update({
      channel: ev.channel,
      ts: placeholder.ts,
      text: answer,
    });
  } catch (e) {
    await client.chat.update({
      channel: ev.channel,
      ts: placeholder.ts,
      text: `⚠️ 처리 중 오류가 발생했습니다: ${e.message}`,
    });
  }
}

/** 리포트 등 봇이 먼저 말을 거는 경우 */
export async function postMessage(app, channel, text) {
  return app.client.chat.postMessage({ channel, text });
}
