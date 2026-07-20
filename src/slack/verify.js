import crypto from "crypto";
import { config } from "../config.js";

// Slack 요청 서명 검증. 이게 없으면 누구나 우리 엔드포인트로 가짜 이벤트를 쏠 수 있다.
// https://api.slack.com/authentication/verifying-requests-from-slack

const FIVE_MIN = 60 * 5;

/**
 * @param {string} raw   요청 본문 원문 (JSON.parse 전!)
 * @param {string} sig   x-slack-signature 헤더
 * @param {string} ts    x-slack-request-timestamp 헤더
 */
export function verifySlack(raw, sig, ts) {
  const secret = config.slack.signingSecret;
  if (!secret) return { ok: false, reason: "SLACK_SIGNING_SECRET 미설정" };
  if (!sig || !ts) return { ok: false, reason: "서명 헤더 없음" };

  // 재전송 공격 방지 — 5분 지난 요청은 거부
  if (Math.abs(Date.now() / 1000 - Number(ts)) > FIVE_MIN) {
    return { ok: false, reason: "요청이 너무 오래됨" };
  }

  const mine = "v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:${raw}`).digest("hex");
  const a = Buffer.from(mine);
  const b = Buffer.from(sig);
  // 길이가 다르면 timingSafeEqual 이 예외를 던지므로 먼저 확인
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  return ok ? { ok: true } : { ok: false, reason: "서명 불일치" };
}
