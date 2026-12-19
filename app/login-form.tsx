"use client";

import { useState, type FormEvent } from "react";
import { getSupabase } from "@/lib/supabase-browser";

// 로그인 화면. 사장님 계정은 이미 만들었으므로 새 계정 만들기는 닫았다.
// (Supabase 설정에서도 새 가입을 막아 두었다. 낯선 사람이 계정을 만들어 장부 주인이 되는 일을 막으려고)
export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setMsg(
        /invalid login/i.test(error.message)
          ? "이메일 또는 비밀번호가 맞지 않습니다."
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
            autoComplete="current-password"
            minLength={6}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <p className="hint" style={{ margin: 0 }}>
          사장님 계정 하나를 직원과 같이 씁니다. 휴대폰과 PC에서 같은 이메일·비밀번호로 로그인하세요.
        </p>
        {msg && <div className="banner" style={{ margin: 0 }}>{msg}</div>}
        <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 46 }}>
          {busy ? "잠시만요…" : "로그인"}
        </button>
      </form>
    </main>
  );
}
