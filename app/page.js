"use client";

import { useEffect, useRef, useState } from "react";

const TABS = [
  ["docs", "📄 문서"],
  ["logs", "💬 질문 로그"],
  ["test", "🧪 봇 테스트"],
];

export default function Home() {
  const [tab, setTab] = useState("docs");
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="wrap">
      <header className="top">
        <h1>사내 AI 업무비서</h1>
        <span className="sub">관리자</span>
      </header>

      <Health health={health} />

      <nav className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === "docs" && <Docs />}
      {tab === "logs" && <Logs />}
      {tab === "test" && <Test />}
    </div>
  );
}

function Health({ health }) {
  if (!health) return null;
  const { env, docs, mongoError } = health;

  if (mongoError) {
    return <div className="banner warn">⚠️ MongoDB 연결 실패 — {mongoError}</div>;
  }
  const missing = [
    !env.claude && "ANTHROPIC_API_KEY",
    !env.slackBot && "SLACK_BOT_TOKEN",
    !env.slackSigning && "SLACK_SIGNING_SECRET",
  ].filter(Boolean);

  if (missing.length) {
    return (
      <div className="banner warn">
        ⚠️ 환경변수 미설정: <b>{missing.join(", ")}</b> — 설정 전까지 Slack 연동이 동작하지 않습니다
        (웹 테스트는 가능). 색인된 조각 {docs}개.
      </div>
    );
  }
  return <div className="banner ok">✅ Slack · Claude · MongoDB 모두 연결됨 · 색인 {docs}조각</div>;
}

/* ─────────────────────────── 문서 ─────────────────────────── */

function Docs() {
  const [docs, setDocs] = useState([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = () => fetch("/api/docs").then((r) => r.json()).then((d) => setDocs(d.docs || []));
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, text }),
    });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg(`⚠️ ${j.error}`);
    setMsg(`✅ "${title}" 색인 완료 (${j.chunks}조각) — 이제 봇이 이 내용을 근거로 답합니다`);
    setTitle("");
    setText("");
    load();
  }

  async function remove(source, docTitle) {
    if (!confirm(`"${docTitle}" 문서를 삭제할까요?\n봇이 더 이상 이 내용을 참고하지 않습니다.`)) return;
    await fetch(`/api/docs?source=${encodeURIComponent(source)}`, { method: "DELETE" });
    load();
  }

  return (
    <>
      <div className="card">
        <h2>문서 추가</h2>
        <p className="hint">
          여기 올린 내용만 봇이 근거로 씁니다. 같은 제목으로 다시 올리면 교체(재색인)됩니다.
        </p>
        <form onSubmit={add}>
          <div className="field">
            <label>제목</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 연차 및 휴가 규정"
            />
          </div>
          <div className="field">
            <label>본문</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"문단은 빈 줄로 구분하세요.\n\n## 연차 부여\n1년 이상 근속 시 15일이 부여됩니다..."}
            />
          </div>
          <button className="primary" disabled={busy || !title.trim() || !text.trim()}>
            {busy ? "색인 중…" : "색인하기"}
          </button>
          {msg && <span style={{ marginLeft: 12, fontSize: 13 }}>{msg}</span>}
        </form>
      </div>

      <div className="card">
        <h2>색인된 문서 <span className="tag blue">{docs.length}</span></h2>
        <p className="hint">봇이 검색할 수 있는 문서 목록입니다.</p>
        {docs.length === 0 ? (
          <div className="empty">아직 문서가 없습니다. 위에서 하나 추가해 보세요.</div>
        ) : (
          docs.map((d) => (
            <div className="row" key={d.source}>
              <div className="main">
                <div className="title">{d.title}</div>
                <div className="meta">
                  {d.source} · {d.chunks}조각 · {d.chars.toLocaleString()}자
                </div>
              </div>
              <button className="ghost" onClick={() => remove(d.source, d.title)}>삭제</button>
            </div>
          ))
        )}
      </div>
    </>
  );
}

/* ───────────────────────── 질문 로그 ───────────────────────── */

function Logs() {
  const [data, setData] = useState(null);
  const [onlyUnresolved, setOnlyUnresolved] = useState(false);

  useEffect(() => {
    fetch("/api/logs").then((r) => r.json()).then(setData).catch(() => {});
  }, []);

  if (!data) return <div className="card"><div className="empty">불러오는 중…</div></div>;

  const logs = onlyUnresolved ? data.logs.filter((l) => l.unresolved) : data.logs;

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="n">{data.stats.total}</div><div className="k">전체 질문</div></div>
        <div className="stat"><div className="n">{data.stats.week}</div><div className="k">최근 7일</div></div>
        <div className="stat alert"><div className="n">{data.stats.unresolved}</div><div className="k">문서에 없어 답 못한 질문</div></div>
      </div>

      <div className="card">
        <h2>질문 기록</h2>
        <p className="hint">
          답을 못 한 질문이 곧 <b>보강해야 할 문서</b>입니다. 아래에서 확인하고 문서 탭에서 추가하세요.
        </p>
        <label style={{ fontWeight: 500, marginBottom: 16 }}>
          <input
            type="checkbox"
            checked={onlyUnresolved}
            onChange={(e) => setOnlyUnresolved(e.target.checked)}
            style={{ marginRight: 6 }}
          />
          답 못한 질문만 보기
        </label>

        {logs.length === 0 ? (
          <div className="empty">
            {onlyUnresolved ? "답 못한 질문이 없습니다 👍" : "아직 질문 기록이 없습니다."}
          </div>
        ) : (
          logs.map((l) => (
            <div className="row" key={l.id}>
              <div className="main">
                <div className="title">
                  {l.question}{" "}
                  {l.unresolved && <span className="tag red">미해결</span>}
                </div>
                <div className="meta">
                  {(l.answer || "").slice(0, 110)}
                  {(l.answer || "").length > 110 ? "…" : ""}
                </div>
                <div className="meta">
                  {new Date(l.at).toLocaleString("ko-KR")}
                  {l.toolsUsed.length > 0 && ` · 도구: ${l.toolsUsed.join(", ")}`}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}

/* ───────────────────────── 봇 테스트 ───────────────────────── */

function Test() {
  const [msgs, setMsgs] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const historyRef = useRef([]);
  const boxRef = useRef(null);

  useEffect(() => {
    boxRef.current?.scrollTo(0, boxRef.current.scrollHeight);
  }, [msgs]);

  async function send(e) {
    e.preventDefault();
    const question = q.trim();
    if (!question || busy) return;
    setQ("");
    setMsgs((m) => [...m, { role: "me", text: question }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: historyRef.current }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      historyRef.current = j.history;
      setMsgs((m) => [...m, { role: "bot", text: j.text, tools: j.toolsUsed }]);
    } catch (err) {
      setMsgs((m) => [...m, { role: "bot", text: `⚠️ ${err.message}` }]);
    }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>봇 테스트</h2>
      <p className="hint">
        Slack 없이 바로 확인합니다. 문서를 추가한 뒤 제대로 답하는지 여기서 검증하세요.
      </p>

      <div className="chat" ref={boxRef}>
        {msgs.length === 0 && (
          <div className="empty">예: &ldquo;연차 신청은 언제까지 해야 돼?&rdquo;</div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.text}
            {m.tools?.length > 0 && <span className="tools">🔧 {m.tools.join(", ")}</span>}
          </div>
        ))}
        {busy && <div className="msg bot">생각 중…</div>}
      </div>

      <form className="chatbar" onSubmit={send}>
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="질문을 입력하세요"
          disabled={busy}
        />
        <button className="primary" disabled={busy || !q.trim()}>보내기</button>
      </form>
    </div>
  );
}
