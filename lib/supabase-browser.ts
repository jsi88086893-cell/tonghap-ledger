import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

// 브라우저(휴대폰·PC 화면)에서 쓰는 Supabase 연결. 한 번만 만들어 같이 쓴다.
// 공개해도 되는 주소와 공개 키만 쓴다. 장부는 Supabase의 보안 규칙(RLS)으로 장부 주인만 볼 수 있다.
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}
