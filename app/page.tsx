"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase-browser";
import { isSessionGone } from "@/lib/account";
import LoginForm from "./login-form";
import LedgerView from "./ledger-view";

// 첫 화면: 로그인했으면 장부를, 아니면 로그인 화면을 보여 준다.
export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // 로그아웃하면 화면을 새로 불러 장부 코드를 깨끗이 내린다 (다시 로그인할 때 두 번 실행되지 않게)
      if (event === "SIGNED_OUT") {
        window.location.reload();
        return;
      }
      setSession(s);
    });

    // 다른 기기에서 "모든 기기 로그아웃"을 누르면, 이 기기도 앱을 다시 볼 때(화면 켜기·1분마다) 로그인 화면으로 보낸다.
    // 이미 받은 출입증(토큰)도 Supabase 설정에서 10분이면 끝나게 해 두어, 늦어도 10분 뒤에는 장부를 못 연다.
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      const { error } = await supabase.auth.getUser();
      if (isSessionGone(error)) await supabase.auth.signOut({ scope: "local" });
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    const timer = setInterval(check, 60 * 1000);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      clearInterval(timer);
    };
  }, []);

  if (session === undefined) {
    return <div className="empty" style={{ margin: 24 }}>불러오는 중입니다…</div>;
  }
  if (!session) return <LoginForm />;
  // 계정이 바뀌면 장부 화면을 새로 그린다.
  return <LedgerView key={session.user.id} />;
}
