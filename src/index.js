import readline from "readline";
import { config, missingKeys } from "./config.js";
import { ask } from "./agent/agent.js";
import { createSlackApp, postMessage } from "./slack/app.js";
import { scheduleReport } from "./report.js";

const miss = missingKeys();
const core = miss.filter((k) => k === "ANTHROPIC_API_KEY" || k === "MONGODB_URL");
if (core.length) {
  console.error(`❌ 필수 설정 누락: ${core.join(", ")} — .env 를 확인하세요`);
  process.exit(1);
}

const hasSlack = config.slack.botToken && config.slack.appToken;

if (hasSlack) {
  const app = createSlackApp();
  scheduleReport((text) => postMessage(app, config.report.channel, text));
  await app.start();
  console.log("✅ Slack 봇 실행 중 (Socket Mode). 채널에서 @봇 을 멘션하거나 DM 하세요.");
} else {
  // Slack 토큰이 없어도 에이전트 자체는 검증할 수 있어야 한다.
  console.log("ℹ️  Slack 토큰이 없어 CLI 모드로 실행합니다. (종료: Ctrl+C)\n");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let history = [];
  let busy = false;
  let closed = false;

  // 파이프(`echo "질문" | npm start`)로 넣으면 한 줄 뒤 바로 EOF가 온다.
  // 답변 생성 중이면 끝날 때까지 기다렸다가 종료해야 결과가 잘리지 않는다.
  rl.on("close", () => {
    closed = true;
    if (!busy) process.exit(0);
  });

  const prompt = () => {
    if (closed) return process.exit(0);
    rl.question("나 > ", async (q) => {
      if (!q.trim()) return prompt();
      busy = true;
      try {
        const { text, toolsUsed, messages } = await ask(q, history);
        history = messages.slice(-12);
        console.log(`\n봇 > ${text}`);
        if (toolsUsed.length) console.log(`     (도구: ${toolsUsed.join(", ")})`);
        console.log();
      } catch (e) {
        console.error(`\n⚠️  ${e.message}\n`);
      }
      busy = false;
      prompt();
    });
  };
  prompt();
}
