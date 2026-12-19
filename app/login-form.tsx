"use client";

import { useState, type FormEvent } from "react";
import { getSupabase } from "@/lib/supabase-browser";

// 로그인 화면. 사장님 계정은 이미 만들었으므로 새 계정 만들기는 닫았다.
// (Supabase 설정에서도 새 가입을 막아 두었다. 낯선 사람이 계정을 만들어 장부 주인이 되는 일을 막으려고)
// 계정이 하나뿐이라 이메일은 설정값(NEXT_PUBLIC_LEDGER_EMAIL)으로 정해 두고 비밀번호만 받는다.
// 공개 저장소에 이메일이 올라가지 않게 코드에 적지 않는다. 설정값이 없으면 예전처럼 이메일 칸을 보여 준다.
const FIXED_EMAIL = process.env.NEXT_PUBLIC_LEDGER_EMAIL || "";

export default function LoginForm() {
  const [email, setEmail] = useState(FIXED_EMAIL);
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
          ? FIXED_EMAIL ? "비밀번호가 맞지 않습니다." : "이메일 또는 비밀번호가 맞지 않습니다."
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
        {FIXED_EMAIL ? (
          // 화면에는 안 보이지만, 휴대폰·맥의 비밀번호 저장 기능이 어느 계정의 비밀번호인지 알 수 있게 둔다
          <input type="email" name="username" autoComplete="username" value={FIXED_EMAIL} readOnly hidden />
        ) : (
          <div className="f">
            <label htmlFor="em">이메일</label>
            <input id="em" className="inp" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        )}
        <div className="f">
          <label htmlFor="pw">비밀번호</label>
          <input
            id="pw"
            className="inp"
            type="password"
            autoComplete="current-password"
            minLength={6}
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <p className="hint" style={{ margin: 0 }}>
          {FIXED_EMAIL
            ? "비밀번호만 넣으면 됩니다. 사장님과 직원이 같은 비밀번호로 휴대폰·PC에서 씁니다."
            : "사장님 계정 하나를 직원과 같이 씁니다. 휴대폰과 PC에서 같은 이메일·비밀번호로 로그인하세요."}
        </p>
        {msg && <div className="banner" style={{ margin: 0 }}>{msg}</div>}
        <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 46 }}>
          {busy ? "잠시만요…" : "로그인"}
        </button>
      </form>
    </main>
  );
}
