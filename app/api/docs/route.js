import { NextResponse } from "next/server";
import { docsCol, addDocument } from "../../../src/rag/store.js";

export const runtime = "nodejs";

/** 색인된 문서 목록 (source 기준으로 묶어서) */
export async function GET() {
  const col = await docsCol();
  const rows = await col
    .aggregate([
      {
        $group: {
          _id: "$source",
          title: { $first: "$title" },
          chunks: { $sum: 1 },
          chars: { $sum: { $strLenCP: "$body" } },
          createdAt: { $max: "$createdAt" },
        },
      },
      { $sort: { createdAt: -1 } },
    ])
    .toArray();
  return NextResponse.json({
    docs: rows.map((r) => ({ source: r._id, title: r.title, chunks: r.chunks, chars: r.chars, createdAt: r.createdAt })),
  });
}

/** 문서 추가 · 같은 source 면 교체(재색인) */
export async function POST(req) {
  const { source, title, text } = await req.json();
  if (!title?.trim() || !text?.trim()) {
    return NextResponse.json({ error: "제목과 본문을 입력하세요." }, { status: 400 });
  }
  const key = (source?.trim() || `web/${title.trim()}`).slice(0, 200);
  const chunks = await addDocument({ source: key, title: title.trim(), text });
  if (!chunks) {
    // chunk() 가 30자 이하 조각을 버리므로 너무 짧으면 0개가 나온다
    return NextResponse.json({ error: "본문이 너무 짧아 색인되지 않았습니다 (30자 이상)." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, source: key, chunks });
}

/** 문서 삭제 — /api/docs?source=... */
export async function DELETE(req) {
  const source = new URL(req.url).searchParams.get("source");
  if (!source) return NextResponse.json({ error: "source 가 필요합니다." }, { status: 400 });
  const col = await docsCol();
  const { deletedCount } = await col.deleteMany({ source });
  return NextResponse.json({ ok: true, deleted: deletedCount });
}
