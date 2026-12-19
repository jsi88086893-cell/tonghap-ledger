import type { NextConfig } from "next";

// 보안 헤더 (2026-12-19 배포 후 점검 A3)
// - Content-Security-Policy: 우리 앱이 실제로 쓰는 주소에서만 스크립트·글꼴·사진·연결을 허용한다.
//   스크립트가 끼어들어도 로그인 정보를 다른 사이트로 보내지 못하게 연결(connect-src)·사진(img-src) 주소를 좁힌다.
//   Next.js가 화면에 넣는 짧은 스크립트 때문에 'unsafe-inline'은 남긴다 (Next.js 16 안내서의 nonce 없는 방식).
// - frame-ancestors 'none' + X-Frame-Options: 다른 사이트가 우리 화면을 안에 끼워 넣지 못하게 한다.
// - X-Content-Type-Options: 파일 종류를 추측해 실행하지 않게 한다.
const isDev = process.env.NODE_ENV === "development";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://rpzerfvvjbelieezmsih.supabase.co";
const supabaseWs = supabase.replace(/^https:/, "wss:");

const csp = [
  "default-src 'self'",
  // QR 코드 도구(cdnjs)는 integrity 검사와 함께 불러온다 (app/ledger-view.tsx)
  `script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  // 첨부 사진: /_blob 주소가 Supabase 보관함의 5분짜리 주소로 넘겨 준다
  `img-src 'self' data: blob: ${supabase}`,
  // 장부 저장·로그인(https)과 다른 기기 실시간 반영(wss)
  `connect-src 'self' ${supabase} ${supabaseWs}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  // 장부에 저장된 첨부 주소(/_blob/파일이름)를 첨부 열기 API로 연결한다.
  // (밑줄로 시작하는 폴더는 Next.js 주소로 쓸 수 없어서 이렇게 돌려 준다)
  async rewrites() {
    return [{ source: "/_blob/:path*", destination: "/api/blob/:path*" }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
