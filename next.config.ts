import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 장부에 저장된 첨부 주소(/_blob/파일이름)를 첨부 열기 API로 연결한다.
  // (밑줄로 시작하는 폴더는 Next.js 주소로 쓸 수 없어서 이렇게 돌려 준다)
  async rewrites() {
    return [{ source: "/_blob/:path*", destination: "/api/blob/:path*" }];
  },
};

export default nextConfig;
