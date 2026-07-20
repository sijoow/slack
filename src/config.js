import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// .env 를 직접 읽는다 (dotenv 의존을 최소화하고, 없어도 죽지 않게)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_PATH = path.join(ROOT, ".env");
if (fs.existsSync(ENV_PATH)) {
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

export const ROOT_DIR = ROOT;

export const config = {
  slack: {
    botToken: process.env.SLACK_BOT_TOKEN,
    appToken: process.env.SLACK_APP_TOKEN,
    signingSecret: process.env.SLACK_SIGNING_SECRET,
  },
  claude: {
    apiKey: process.env.ANTHROPIC_API_KEY,
    model: process.env.CLAUDE_MODEL || "claude-sonnet-5",
  },
  mongo: {
    url: process.env.MONGODB_URL,
    db: process.env.SLACK_AGENT_DB || "slack_agent",
  },
  notion: {
    token: process.env.NOTION_TOKEN,
    parentPageId: process.env.NOTION_PARENT_PAGE_ID,
  },
  report: {
    channel: process.env.REPORT_CHANNEL || "#general",
    cron: process.env.REPORT_CRON || "0 9 * * 1-5",
  },
};

/** 필수 설정이 빠졌으면 뭐가 없는지 알려준다 (기동 시 진단용) */
export function missingKeys() {
  const miss = [];
  if (!config.claude.apiKey) miss.push("ANTHROPIC_API_KEY");
  if (!config.mongo.url) miss.push("MONGODB_URL");
  if (!config.slack.botToken) miss.push("SLACK_BOT_TOKEN");
  if (!config.slack.appToken) miss.push("SLACK_APP_TOKEN");
  return miss;
}
