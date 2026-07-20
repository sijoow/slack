import { search, addDocument, docsCol } from "../rag/store.js";
import { config } from "../config.js";

// Claude 가 호출할 수 있는 도구들.
// 각 도구는 { def, run } 형태 — def 는 API 스펙, run 은 실제 실행 함수.

const searchDocs = {
  def: {
    name: "search_docs",
    description:
      "사내 문서에서 질문과 관련된 내용을 찾는다. 사규·매뉴얼·정책·업무 가이드처럼 " +
      "회사 내부 정보가 필요한 질문이면 추측하지 말고 반드시 먼저 이 도구를 호출할 것.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "검색할 키워드나 질문" },
        k: { type: "integer", description: "가져올 문서 조각 수 (기본 4)" },
      },
      required: ["query"],
    },
  },
  async run({ query, k = 4 }) {
    const hits = await search(query, k);
    if (!hits.length) return "검색 결과 없음. 사내 문서에 관련 내용이 없습니다.";
    return hits
      .map((h, i) => `[${i + 1}] 출처: ${h.title} (${h.source})\n${h.body}`)
      .join("\n\n---\n\n");
  },
};

const listDocs = {
  def: {
    name: "list_docs",
    description: "색인된 사내 문서 목록을 확인한다. '무슨 문서 있어?' 같은 질문에 사용.",
    input_schema: { type: "object", properties: {} },
  },
  async run() {
    const col = await docsCol();
    const rows = await col
      .aggregate([{ $group: { _id: { source: "$source", title: "$title" }, chunks: { $sum: 1 } } }])
      .toArray();
    if (!rows.length) return "색인된 문서가 없습니다.";
    return rows.map((r) => `- ${r._id.title} (${r._id.source}, ${r.chunks}조각)`).join("\n");
  },
};

const saveNote = {
  def: {
    name: "save_note",
    description:
      "대화 중 정리된 내용을 사내 문서로 저장해 다음부터 검색되게 한다. " +
      "사용자가 '저장해줘' '정리해서 남겨줘' 라고 할 때만 사용.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "문서 제목" },
        text: { type: "string", description: "본문 (마크다운)" },
      },
      required: ["title", "text"],
    },
  },
  async run({ title, text }) {
    const source = `note:${title}`;
    const n = await addDocument({ source, title, text });
    return `"${title}" 저장 완료 (${n}개 조각으로 색인).`;
  },
};

const createNotionPage = {
  def: {
    name: "create_notion_page",
    description:
      "회의록·리포트 등을 Notion 페이지로 만든다. 사용자가 Notion 에 남겨달라고 할 때 사용.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string", description: "본문 텍스트 (문단은 빈 줄로 구분)" },
      },
      required: ["title", "body"],
    },
  },
  async run({ title, body }) {
    if (!config.notion.token || !config.notion.parentPageId) {
      return "Notion 이 설정되지 않았습니다 (.env 의 NOTION_TOKEN / NOTION_PARENT_PAGE_ID).";
    }
    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.notion.token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { page_id: config.notion.parentPageId },
        properties: { title: { title: [{ text: { content: title } }] } },
        children: body
          .split(/\n{2,}/)
          .filter(Boolean)
          .slice(0, 90) // Notion children 100개 제한
          .map((p) => ({
            object: "block",
            type: "paragraph",
            paragraph: { rich_text: [{ type: "text", text: { content: p.slice(0, 1900) } }] },
          })),
      }),
    });
    if (!res.ok) return `Notion 생성 실패: ${res.status} ${await res.text()}`;
    const json = await res.json();
    return `Notion 페이지 생성 완료: ${json.url}`;
  },
};

export const TOOLS = [searchDocs, listDocs, saveNote, createNotionPage];
export const TOOL_DEFS = TOOLS.map((t) => t.def);

export async function runTool(name, input) {
  const tool = TOOLS.find((t) => t.def.name === name);
  if (!tool) return { content: `알 수 없는 도구: ${name}`, isError: true };
  try {
    return { content: await tool.run(input || {}), isError: false };
  } catch (e) {
    // 도구가 죽어도 대화는 계속돼야 한다 — 에러를 결과로 돌려주면 Claude 가 스스로 복구한다.
    return { content: `도구 실행 오류: ${e.message}`, isError: true };
  }
}
