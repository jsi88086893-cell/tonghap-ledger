"use client";

import { useState, type FormEvent } from "react";
import { getSupabase } from "@/lib/supabase-browser";

// 로그인 화면. 맨 처음 한 번은 "처음 사용(계정 만들기)"로 사장님 계정을 만든다.
// 맨 처음 만든 계정만 장부를 볼 수 있다(그 뒤에 만든 계정은 장부가 보이지 않는다).
export default function LoginForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const supabase = getSupabase();
    const { error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      setMsg(
        /invalid login/i.test(error.message)
          ? "이메일 또는 비밀번호가 맞지 않습니다."
          : /already registered/i.test(error.message)
            ? "이미 만든 계정입니다. 로그인해 주세요."
            : /at least/i.test(error.message)
              ? "비밀번호는 6자 이상으로 정해 주세요."
              : "다시 시도해 주세요: " + error.message,
      );
    }
  }

  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: "48px 20px" }}>
      <form className="panel sec" onSubmit={submit}>
        <h1 style={{ fontSize: 22 }}>
          청원가구마을 통합대장
          <span className="hint" style={{ display: "block", fontWeight: 400 }}>
            109호 · 110호
          </span>
        </h1>
        <div className="vtabs" style={{ marginBottom: 0 }}>
          <button type="button" aria-pressed={mode === "login"} onClick={() => setMode("login")}>
            로그인
          </button>
          <button type="button" aria-pressed={mode === "signup"} onClick={() => setMode("signup")}>
            처음 사용
          </button>
        </div>
        <div className="f">
          <label htmlFor="em">이메일</label>
          <input id="em" className="inp" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="pw">비밀번호</label>
          <input
            id="pw"
            className="inp"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={6}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {mode === "signup" && (
          <p className="hint" style={{ margin: 0 }}>
            맨 처음 만든 계정 하나만 장부를 볼 수 있습니다. 휴대폰과 PC에서 같은 이메일·비밀번호로 로그인하세요.
          </p>
        )}
        {msg && <div className="banner" style={{ margin: 0 }}>{msg}</div>}
        <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 46 }}>
          {busy ? "잠시만요…" : mode === "login" ? "로그인" : "계정 만들고 시작하기"}
        </button>
      </form>
    </main>
  );
}
