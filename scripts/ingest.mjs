// 로컬 파일/폴더를 사내 문서로 색인한다.
//   node scripts/ingest.mjs ./docs
//   node scripts/ingest.mjs ./docs/사규.md
import fs from "fs";
import path from "path";
import { addDocument } from "../src/rag/store.js";

const target = process.argv[2];
if (!target) {
  console.error("사용법: node scripts/ingest.mjs <파일 또는 폴더>");
  process.exit(1);
}

const EXT = new Set([".md", ".txt", ".markdown"]);

function collect(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return EXT.has(path.extname(p).toLowerCase()) ? [p] : [];
  return fs.readdirSync(p).flatMap((f) => collect(path.join(p, f)));
}

const files = collect(path.resolve(target));
if (!files.length) {
  console.error("색인할 .md / .txt 파일이 없습니다.");
  process.exit(1);
}

for (const f of files) {
  const text = fs.readFileSync(f, "utf8");
  // 첫 번째 # 제목을 문서 제목으로, 없으면 파일명
  const title = text.match(/^#\s+(.+)$/m)?.[1] ?? path.basename(f, path.extname(f));
  const n = await addDocument({ source: path.relative(process.cwd(), f), title, text });
  console.log(`✓ ${title} — ${n}개 조각`);
}
process.exit(0);
