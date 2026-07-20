import { NextResponse } from "next/server";
import { ask } from "../../../src/agent/agent.js";

export const runtime = "nodejs";
export const maxDuration = 60;

/** 관리자 화면에서 Slack 없이 봇을 테스트한다 (문서 색인 직후 확인용) */
export async function POST(req) {
  const { question, history = [] } = await req.json();
  if (!question?.trim()) {
    return NextResponse.json({ error: "질문을 입력하세요." }, { status: 400 });
  }
  try {
    const { text, toolsUsed, messages } = await ask(question, history);
    return NextResponse.json({ text, toolsUsed, history: messages.slice(-12) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
