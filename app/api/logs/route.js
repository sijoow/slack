import { NextResponse } from "next/server";
import { logsCol } from "../../../src/rag/store.js";

export const runtime = "nodejs";

const UNRESOLVED = /찾지 못했|검색 결과 없음/;

export async function GET() {
  const col = await logsCol();
  const rows = await col.find({}).sort({ at: -1 }).limit(200).toArray();

  const logs = rows.map((r) => ({
    id: String(r._id),
    question: r.question,
    answer: r.answer,
    toolsUsed: r.toolsUsed || [],
    unresolved: UNRESOLVED.test(r.answer || ""),
    at: r.at,
  }));

  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const week = logs.filter((l) => l.at >= since);

  return NextResponse.json({
    logs,
    stats: {
      total: logs.length,
      week: week.length,
      unresolved: logs.filter((l) => l.unresolved).length,
    },
  });
}
