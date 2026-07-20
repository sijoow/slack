import { WebClient } from "@slack/web-api";
import { config } from "../config.js";
import { ask } from "../agent/agent.js";
import { threadsCol } from "../rag/store.js";

// Socket Mode(로컬)와 HTTP Events(Vercel) 양쪽에서 공유하는 응답 로직.
// 어느 경로로 들어오든 동작이 같아야 하므로 여기 한 곳에만 둔다.

const MAX_HISTORY = 12;

export const slack = () => new WebClient(config.slack.botToken);

/**
 * Slack 이벤트 하나를 처리해 답변을 올린다.
 * @param {{channel:string, text:string, ts:string, thread_ts?:string}} ev
 */
export async function replyTo(ev) {
  const text = String(ev.text || "").replace(/<@[^>]+>/g, "").trim();
  if (!text) return;

  const web = slack();
  const threadTs = ev.thread_ts || ev.ts;
  const key = `${ev.channel}:${threadTs}`;

  // Claude 응답이 4~6초 걸린다. 먼저 자리를 잡아두고 나중에 교체해야
  // 사용자가 "먹통인가?" 하고 다시 묻지 않는다.
  const placeholder = await web.chat.postMessage({
    channel: ev.channel,
    thread_ts: threadTs,
    text: "_생각 중…_",
  });

  try {
    const history = await loadHistory(key);
    const { text: answer, messages } = await ask(text, history);
    await saveHistory(key, messages.slice(-MAX_HISTORY));
    await web.chat.update({ channel: ev.channel, ts: placeholder.ts, text: answer });
  } catch (e) {
    await web.chat.update({
      channel: ev.channel,
      ts: placeholder.ts,
      text: `⚠️ 처리 중 오류가 발생했습니다: ${e.message}`,
    });
  }
}

async function loadHistory(key) {
  const col = await threadsCol();
  const row = await col.findOne({ _id: key });
  return row?.messages ?? [];
}

async function saveHistory(key, messages) {
  const col = await threadsCol();
  await col.updateOne(
    { _id: key },
    { $set: { messages, at: new Date().toISOString() } },
    { upsert: true },
  );
}
