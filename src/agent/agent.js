import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import { TOOL_DEFS, runTool } from "./tools.js";
import { logsCol } from "../rag/store.js";

const client = new Anthropic({ apiKey: config.claude.apiKey });

const SYSTEM = `당신은 사내 업무를 돕는 AI 비서입니다. Slack 에서 동료들의 질문에 답합니다.

원칙:
- 사내 규정·정책·업무 절차에 대한 질문은 반드시 search_docs 로 근거를 찾은 뒤 답한다. 기억에 의존해 지어내지 않는다.
- 답변 끝에 "출처: 문서명" 형식으로 근거를 밝힌다. 검색 결과가 없으면 "사내 문서에서 찾지 못했습니다"라고 솔직히 말한다.
- Slack 메시지이므로 간결하게. 3~5문장이면 충분한 질문에 문서를 쓰지 않는다.
- 마크다운은 Slack 이 지원하는 수준(*굵게*, \`코드\`, 목록)만 쓴다. #제목 문법은 쓰지 않는다.`;

const MAX_TURNS = 8; // 도구 호출 무한루프 방지

/**
 * 한 번의 질문에 대해 도구 호출까지 포함한 전체 대화를 돌려 최종 답변을 만든다.
 * @param {string} question
 * @param {Array} history 이전 대화 (Anthropic messages 포맷)
 * @returns {{ text: string, toolsUsed: string[], messages: Array }}
 */
export async function ask(question, history = []) {
  const messages = [...history, { role: "user", content: question }];
  const toolsUsed = [];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    // 도구 결과가 길어질 수 있어 스트리밍으로 받는다 (HTTP 타임아웃 회피).
    const stream = client.messages.stream({
      model: config.claude.model,
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      system: SYSTEM,
      tools: TOOL_DEFS,
      messages,
    });
    const res = await stream.finalMessage();

    messages.push({ role: "assistant", content: res.content });

    if (res.stop_reason === "pause_turn") continue; // 서버측 도구 재개
    if (res.stop_reason !== "tool_use") {
      const text = res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      await log({ question, answer: text, toolsUsed, usage: res.usage });
      return { text: text || "(응답이 비어 있습니다)", toolsUsed, messages };
    }

    const calls = res.content.filter((b) => b.type === "tool_use");
    const results = [];
    for (const call of calls) {
      toolsUsed.push(call.name);
      const { content, isError } = await runTool(call.name, call.input);
      results.push({ type: "tool_result", tool_use_id: call.id, content, is_error: isError });
    }
    // 병렬 호출 결과는 반드시 한 개의 user 메시지에 모아 보낸다.
    messages.push({ role: "user", content: results });
  }

  return { text: "처리가 너무 길어져 중단했습니다. 질문을 좀 더 좁혀서 다시 물어봐 주세요.", toolsUsed, messages };
}

async function log(entry) {
  try {
    const col = await logsCol();
    await col.insertOne({ ...entry, at: new Date().toISOString() });
  } catch {
    // 로깅 실패로 답변을 막지 않는다
  }
}
