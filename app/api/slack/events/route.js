import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { verifySlack } from "../../../../src/slack/verify.js";
import { replyTo } from "../../../../src/slack/reply.js";
import { threadsCol } from "../../../../src/rag/store.js";

export const runtime = "nodejs";
export const maxDuration = 60; // Claude 응답까지 여유

/**
 * Slack Events API 수신부 (Vercel 배포용).
 *
 * Slack 은 3초 안에 200 을 못 받으면 실패로 보고 최대 3번 재시도한다.
 * Claude 응답은 4~6초 걸리므로 **먼저 200 을 돌려주고** 실제 처리는
 * waitUntil 로 응답 이후에 이어서 돌린다.
 */
export async function POST(req) {
  const raw = await req.text();

  // 재시도로 들어온 요청은 무시 — 안 그러면 같은 질문에 답이 3번 달린다
  if (req.headers.get("x-slack-retry-num")) {
    return new NextResponse("ok", { status: 200 });
  }

  const v = verifySlack(
    raw,
    req.headers.get("x-slack-signature"),
    req.headers.get("x-slack-request-timestamp"),
  );
  if (!v.ok) return new NextResponse(`unauthorized: ${v.reason}`, { status: 401 });

  const body = JSON.parse(raw);

  // Slack 이 Request URL 을 검증할 때 보내는 challenge
  if (body.type === "url_verification") {
    return NextResponse.json({ challenge: body.challenge });
  }

  const ev = body.event;
  if (ev && shouldAnswer(ev)) {
    // 중복 처리 방지 — Slack 이 같은 event_id 를 두 번 보내는 경우가 있다
    const fresh = await claimEvent(body.event_id);
    if (fresh) waitUntil(replyTo(ev).catch((e) => console.error("[slack] reply 실패:", e)));
  }

  return new NextResponse("ok", { status: 200 });
}

function shouldAnswer(ev) {
  if (ev.bot_id || ev.subtype) return false; // 봇 자신의 말·수정/삭제 이벤트는 제외
  if (ev.type === "app_mention") return true;
  return ev.type === "message" && ev.channel_type === "im";
}

/** event_id 를 선점한 경우에만 true — 이미 처리했으면 false */
async function claimEvent(eventId) {
  if (!eventId) return true;
  const col = await threadsCol();
  try {
    await col.insertOne({ _id: `evt:${eventId}`, at: new Date().toISOString() });
    return true;
  } catch {
    return false; // duplicate key = 이미 처리됨
  }
}
