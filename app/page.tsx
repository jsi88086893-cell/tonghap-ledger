"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase-browser";
import LoginForm from "./login-form";
import LedgerView from "./ledger-view";

// 첫 화면: 로그인했으면 장부를, 아니면 로그인 화면을 보여 준다.
export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return <div className="empty" style={{ margin: 24 }}>불러오는 중입니다…</div>;
  }
  if (!session) return <LoginForm />;
  // 계정이 바뀌면 장부 화면을 새로 그린다.
  return <LedgerView key={session.user.id} />;
}
