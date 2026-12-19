import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

// 첨부 사진·서류 열기: 로그인한 장부 주인이면 잠깐(5분) 쓸 수 있는 주소를 만들어 그쪽으로 보낸다.
// 로그인하지 않았거나 장부 주인이 아니면 Supabase 보안 규칙 때문에 주소를 만들 수 없다.
export async function GET(_req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const key = path.map(decodeURIComponent).join("/");
  const store = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        // 로그인 출입증이 만료되어 새로 받았으면 쿠키에 저장한다 (첨부 열기 실패·뜻밖의 로그아웃을 막으려고)
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // 쿠키를 못 쓰는 경우에도 첨부 열기는 계속한다
          }
        },
      },
    },
  );
  const { data, error } = await supabase.storage.from("attachments").createSignedUrl(key, 300);
  if (error || !data) {
    return new NextResponse("첨부 파일을 열 수 없습니다. 로그인했는지 확인해 주세요.", { status: 404 });
  }
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
