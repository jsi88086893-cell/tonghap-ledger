import { describe, expect, it } from "vitest";
import { checkNewPassword, isSessionGone } from "./account";

describe("새 비밀번호 확인", () => {
  it("짧거나, 숫자만이거나, 두 칸이 다르면 이유를 알려 준다", () => {
    expect(checkNewPassword("abc12", "abc12")).toMatch(/8자 이상/);
    expect(checkNewPassword("12345678", "12345678")).toMatch(/숫자만/);
    expect(checkNewPassword("furniture109", "furniture110")).toMatch(/서로 다릅니다/);
  });
  it("괜찮으면 통과", () => {
    expect(checkNewPassword("furniture109", "furniture109")).toBeNull();
  });
});

describe("다른 기기에서 로그아웃당했는지", () => {
  it("세션이 없어졌다는 응답이면 로그아웃으로 본다", () => {
    expect(isSessionGone({ status: 403, code: "session_not_found" })).toBe(true);
    expect(isSessionGone({ message: "Session from session_id claim in JWT does not exist" })).toBe(true);
  });
  it("인터넷이 잠깐 끊긴 것 같은 오류는 로그아웃으로 보지 않는다", () => {
    expect(isSessionGone({ message: "Failed to fetch" })).toBe(false);
    expect(isSessionGone(null)).toBe(false);
  });
});
