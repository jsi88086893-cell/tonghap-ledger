// 계정(같이 쓰기) 관련 규칙
// 사장님과 직원이 계정 하나를 같이 쓰므로, 직원이 그만두면
// "비밀번호 바꾸기 → 모든 기기 로그아웃" 순서로 다른 기기를 막는다.

export const MIN_PASSWORD = 8;

// 새 비밀번호 확인: 문제가 있으면 쉬운 말로 이유를, 괜찮으면 null
export function checkNewPassword(pw: string, again: string): string | null {
  if (!pw) return "새 비밀번호를 넣어 주세요.";
  if (pw.length < MIN_PASSWORD) return `비밀번호는 ${MIN_PASSWORD}자 이상으로 정해 주세요.`;
  if (/^\d+$/.test(pw)) return "숫자만으로는 쉽게 풀립니다. 글자를 섞어 주세요.";
  if (pw !== again) return "두 칸의 비밀번호가 서로 다릅니다.";
  return null;
}

// 다른 기기에서 "모든 기기 로그아웃"을 눌러 이 기기의 로그인이 끝났는지 알아보는 규칙
export function isSessionGone(err: { status?: number; code?: string; message?: string } | null | undefined) {
  if (!err) return false;
  if (err.code === "session_not_found" || err.code === "refresh_token_not_found") return true;
  if (err.status === 401 || err.status === 403) return true;
  return /session.*(not.*found|does not exist|missing)/i.test(err.message || "");
}
