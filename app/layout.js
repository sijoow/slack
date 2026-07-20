import "./globals.css";

export const metadata = {
  title: "사내 AI 업무비서 · 관리자",
  description: "Slack RAG 봇의 문서와 질문 로그를 관리합니다",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
