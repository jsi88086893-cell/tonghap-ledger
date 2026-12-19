"use client";

import { useEffect, useRef } from "react";
import { getSupabase } from "@/lib/supabase-browser";
import { createLedgerBridge } from "@/lib/ledger-bridge";
import { LEDGER_MARKUP } from "@/lib/ledger-markup";

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> };
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => resolve(); // QR 코드 도구를 못 불러와도 장부는 열리게 한다
    document.body.appendChild(s);
  });
}

// 장부 화면: 원래 앱의 뼈대 HTML을 놓고, Supabase 저장 기능을 연결한 뒤 원래 장부 코드를 실행한다.
export default function LedgerView() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    window.claude = createLedgerBridge(getSupabase());
    (async () => {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js");
      await loadScript("/ledger/app.js");
    })();
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: LEDGER_MARKUP }} />;
}
