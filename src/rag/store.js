import { MongoClient } from "mongodb";
import { config } from "../config.js";

// 문서 저장 + 검색.
// 임베딩 대신 BM25 계열 키워드 스코어링을 쓴다 — 사내 문서(수백~수천 청크) 규모에서는
// 임베딩 API 비용·지연 없이도 충분히 정확하고, 한국어 고유명사(제품명·부서명) 검색에 오히려 강하다.

let cached = global._slackAgentMongo;
if (!cached) cached = global._slackAgentMongo = { client: null, promise: null };

export async function getDb() {
  if (!config.mongo.url) throw new Error("MONGODB_URL 이 설정되지 않았습니다 (.env)");
  if (cached.client) return cached.client.db(config.mongo.db);
  if (!cached.promise) cached.promise = new MongoClient(config.mongo.url).connect();
  cached.client = await cached.promise;
  return cached.client.db(config.mongo.db);
}

export const docsCol = async () => (await getDb()).collection("docs");
export const logsCol = async () => (await getDb()).collection("logs");
// 서버리스(Vercel)에서는 호출마다 프로세스가 새로 뜨므로 스레드 맥락을 메모리에 둘 수 없다.
export const threadsCol = async () => (await getDb()).collection("threads");

// 한국어/영문 혼용 토크나이저. 조사를 거칠게 떼어 "휴가는"과 "휴가"가 같이 잡히게 한다.
const JOSA = /(은|는|이|가|을|를|에|에서|으로|로|와|과|의|도|만|까지|부터|에게|한테|처럼|보다|라도|이나|나)$/;
export function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^가-힣a-z0-9]+/)
    .filter((t) => t.length > 1)
    .map((t) => (/[가-힣]/.test(t) ? t.replace(JOSA, "") : t))
    .filter((t) => t.length > 1);
}

/** 긴 문서를 문단 경계 기준으로 청크 분할 (검색 단위) */
export function chunk(text, size = 700) {
  const paras = String(text || "").split(/\n{2,}/);
  const out = [];
  let buf = "";
  for (const p of paras) {
    if ((buf + "\n\n" + p).length > size && buf) {
      out.push(buf.trim());
      buf = p;
    } else {
      buf = buf ? `${buf}\n\n${p}` : p;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter((c) => c.length > 30);
}

/** 문서 추가 — 같은 source 는 교체(재색인) */
export async function addDocument({ source, title, text }) {
  const col = await docsCol();
  await col.deleteMany({ source });
  const chunks = chunk(text).map((body, i) => ({
    source,
    title,
    idx: i,
    body,
    tokens: tokenize(`${title} ${body}`),
    createdAt: new Date().toISOString(),
  }));
  if (chunks.length) await col.insertMany(chunks);
  return chunks.length;
}

/** BM25 검색 — 상위 k개 청크 반환 */
export async function search(query, k = 4) {
  const col = await docsCol();
  const all = await col.find({}).toArray();
  if (!all.length) return [];

  const qTokens = [...new Set(tokenize(query))];
  if (!qTokens.length) return [];

  const N = all.length;
  const avgLen = all.reduce((s, d) => s + d.tokens.length, 0) / N;
  // 각 토큰이 몇 개 문서에 나오는지 (역문서빈도)
  const df = {};
  for (const t of qTokens) df[t] = all.filter((d) => d.tokens.includes(t)).length;

  const k1 = 1.5, b = 0.75;
  const scored = all.map((d) => {
    let score = 0;
    for (const t of qTokens) {
      const f = d.tokens.filter((x) => x === t).length;
      if (!f) continue;
      const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.tokens.length) / avgLen)));
    }
    return { ...d, score };
  });

  return scored
    .filter((d) => d.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k);
}
