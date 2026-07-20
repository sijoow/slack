import { NextResponse } from "next/server";
import { buildReport } from "../../../../src/report.js";
import { slack } from "../../../../src/slack/reply.js";
import { config } from "../../../../src/config.js";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Vercel Cron 이 호출하는 일일 리포트 엔드포인트.
 * 서버리스에는 상시 프로세스가 없어 node-cron 이 동작하지 않으므로,
 * 스케줄은 vercel.json 의 crons 가 담당한다.
 */
export async function GET(req) {
  // Vercel Cron 요청에는 이 헤더가 붙는다. 외부에서 임의로 호출하지 못하게 막는다.
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("unauthorized", { status: 401 });
  }

  const text = await buildReport();
  if (!text) return NextResponse.json({ ok: true, skipped: "최근 24시간 질문 없음" });

  if (!config.slack.botToken) {
    return NextResponse.json({ ok: true, posted: false, preview: text });
  }
  await slack().chat.postMessage({ channel: config.report.channel, text });
  return NextResponse.json({ ok: true, posted: true, channel: config.report.channel });
}
