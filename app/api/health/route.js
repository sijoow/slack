import { NextResponse } from "next/server";
import { config } from "../../../src/config.js";
import { docsCol } from "../../../src/rag/store.js";

export const runtime = "nodejs";

/** 배포 후 무엇이 연결됐고 무엇이 비었는지 한눈에 보여준다 */
export async function GET() {
  const env = {
    claude: !!config.claude.apiKey,
    mongo: !!config.mongo.url,
    slackBot: !!config.slack.botToken,
    slackSigning: !!config.slack.signingSecret,
    notion: !!config.notion.token,
  };
  let docs = null;
  try {
    docs = await (await docsCol()).countDocuments();
  } catch (e) {
    return NextResponse.json({ env, mongoError: e.message }, { status: 200 });
  }
  return NextResponse.json({ env, docs, model: config.claude.model });
}
