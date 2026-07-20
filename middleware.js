import { NextResponse } from "next/server";

// 관리자 화면·API 를 비밀번호로 막는다.
// 배포하면 URL 을 아는 누구나 문서를 지우거나 챗으로 API 토큰을 소모할 수 있으므로
// ADMIN_PASSWORD 가 설정돼 있으면 Basic 인증을 요구한다.
//
// 예외 두 곳:
//  - /api/slack/events : Slack 이 Basic 인증을 못 보낸다. 대신 서명(HMAC)으로 검증한다.
//  - /api/cron/report  : Vercel Cron 이 보낸다. 대신 CRON_SECRET 으로 검증한다.

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

const OPEN_PATHS = ["/api/slack/events", "/api/cron/report"];

export function middleware(req) {
  const { pathname } = req.nextUrl;
  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const password = process.env.ADMIN_PASSWORD;
  if (!password) return NextResponse.next(); // 로컬 개발에서는 그냥 통과

  const header = req.headers.get("authorization") || "";
  if (header.startsWith("Basic ")) {
    // atob 는 latin1 만 다루므로 비밀번호는 ASCII 를 권장
    const [, pass] = atob(header.slice(6)).split(":");
    if (safeEqual(pass, password)) return NextResponse.next();
  }

  // ⚠ HTTP 헤더는 latin1(ByteString)만 담을 수 있다.
  //   realm 에 한글을 넣으면 헤더 생성 자체가 TypeError 로 터져 401 대신 500 이 나가고,
  //   그러면 브라우저에 로그인 창이 뜨지 않아 아무도 들어올 수 없다. ASCII 로만 쓸 것.
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="AI Assistant Admin"' },
  });
}

// 길이 차이로 비밀번호를 추측당하지 않도록 상수 시간 비교
function safeEqual(a = "", b = "") {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
