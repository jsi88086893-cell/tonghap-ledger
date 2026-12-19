import { describe, expect, it } from "vitest";
import { buildImportRows, customerNameFor, parseContactName, parseVcf } from "./contacts-import";

// 아이폰이 내보내는 모양을 흉내 낸 연락처 파일 (사진은 짧게 줄임, 긴 줄은 다음 줄에 공백으로 이어짐)
const SAMPLE = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "N:;25.1 청원구 3\\,500\\,000;;;",
  "FN:25.1 청원구 3\\,500\\,000",
  "item1.TEL;type=pref:010-1234-5678",
  "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ",
  " SkZJRg==",
  "END:VCARD",
  "BEGIN:VCARD",
  "VERSION:3.0",
  "FN:25.12 오창읍 350만",
  "TEL;type=CELL:+82 10-2222-3333",
  "END:VCARD",
  "BEGIN:VCARD",
  "VERSION:3.0",
  "FN:우리 엄마",
  "TEL;type=CELL:010-9999-0000",
  "END:VCARD",
].join("\r\n");

describe("연락처 이름 칸 나누기", () => {
  it("연도.월 지역 총금액을 나눈다", () => {
    expect(parseContactName("25.1 청원구 3,500,000")).toEqual({ year: 2025, month: 1, region: "청원구", total: 3500000 });
    expect(parseContactName("25.12 오창읍 350만")).toEqual({ year: 2025, month: 12, region: "오창읍", total: 3500000 });
    expect(parseContactName("24.07 청주 율량동 1200000원")).toEqual({ year: 2024, month: 7, region: "청주 율량동", total: 1200000 });
  });
  it("형식이 다르면 고객으로 보지 않는다", () => {
    expect(parseContactName("우리 엄마")).toBeNull();
    expect(parseContactName("25.13 청원구 100000")).toBeNull();
  });
});

describe("연락처 파일 읽기와 옮기기 목록", () => {
  const cards = parseVcf(SAMPLE);

  it("이름·전화·사진을 읽는다", () => {
    expect(cards).toHaveLength(3);
    expect(cards[0].name).toBe("25.1 청원구 3,500,000");
    expect(cards[0].phones).toEqual(["010-1234-5678"]);
    expect(cards[0].photo).toEqual({ type: "image/jpeg", base64: "/9j/4AAQSkZJRg==" });
  });

  it("25.12만 잔금 남음, 형식이 다른 연락처는 체크하지 않는다", () => {
    const rows = buildImportRows(cards, { customers: [], contracts: [] });
    expect(rows.map((r) => [r.pick, r.paid])).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ]);
    expect(rows[1].phone).toBe("01022223333");
    expect(customerNameFor(rows[0])).toBe("청원구 5678");
  });

  it("이미 옮긴 연락처는 다시 넣지 않고, 같은 전화번호 고객은 그대로 쓴다", () => {
    const first = buildImportRows(cards, { customers: [], contracts: [] });
    const rows = buildImportRows(cards, {
      customers: [{ id: "c1", phone: "010-1234-5678" }],
      contracts: [{ importKey: first[0].key }],
    });
    expect(rows[0].already).toBe(true);
    expect(rows[0].pick).toBe(false);
    expect(rows[0].existingCustomerId).toBe("c1");
    expect(rows[1].already).toBe(false);
  });
});
