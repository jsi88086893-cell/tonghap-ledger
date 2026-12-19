"use client";

import { useEffect, useRef } from "react";
import { getSupabase } from "@/lib/supabase-browser";
import { createLedgerBridge } from "@/lib/ledger-bridge";
import { LEDGER_MARKUP } from "@/lib/ledger-markup";
import * as contactsImport from "@/lib/contacts-import";
import * as autofill from "@/lib/autofill";
import * as quick from "@/lib/quick";
import * as homeSummary from "@/lib/home-summary";

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> };
    ledgerTools?: typeof contactsImport & typeof autofill & typeof quick & typeof homeSummary;
  }
}

// integrity: 외부 파일이 한 글자라도 바뀌면 실행하지 않게 하는 안전 검사 값
function loadScript(src: string, integrity?: string) {
  return new Promise<void>((resolve) => {
    const s = document.createElement("script");
    s.src = src;
    if (integrity) {
      s.integrity = integrity;
      s.crossOrigin = "anonymous";
    }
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
    // 연락처 가져오기·자동 채우기·빠른 입력·홈 요약 규칙을 장부 코드(public/ledger/app.js)에서 쓸 수 있게 건네준다
    window.ledgerTools = { ...contactsImport, ...autofill, ...quick, ...homeSummary };
    (async () => {
      await loadScript(
        "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
        "sha512-CNgIRecGo7nphbeZ04Sc13ka07paqdeTu0WR1IM4kNcpmBAUSHSQX0FslNhTDadL4O5SAGapGt4FodqL8My0mA==",
      );
      await loadScript("/ledger/app.js");
    })();
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: LEDGER_MARKUP }} />;
}
