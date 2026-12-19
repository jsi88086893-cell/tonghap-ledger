import { describe, expect, it } from "vitest";
import { quickContracts } from "./quick";

const customers = [
  { id: "u1", name: "청원구 5678", phone: "010-1234-5678" },
  { id: "u2", name: "김민수", phone: "010-2222-3333" },
];
const contracts = [
  { id: "a", date: "2026-12-01", customerId: "u1", deliveryStatus: "예정", deliveryDate: "2026-12-25", bal: 500000 },
  { id: "b", date: "2026-12-10", customerId: "u2", deliveryStatus: "완료", bal: 300000 },
  { id: "c", date: "2026-11-05", customerId: "u2", deliveryStatus: "예정", deliveryDate: "2026-12-20", bal: 0 },
  { id: "d", date: "2026-12-12", customerId: "u1", deliveryStatus: "미정", bal: 100, status: "취소" },
  { id: "e", date: "2026-12-15", customerId: "u2", deliveryStatus: "미정", bal: 0 },
];
const balanceOf = (c: { bal: number }) => c.bal;

describe("입금 받기 목록", () => {
  it("잔금이 남은 계약만 최근 순서로 (취소 제외)", () => {
    expect(quickContracts(contracts, { mode: "pay", customers, balanceOf }).map((c) => c.id)).toEqual(["b", "a"]);
  });
  it("고객 이름 2글자로 좁힌다", () => {
    expect(quickContracts(contracts, { mode: "pay", query: "김민", customers, balanceOf }).map((c) => c.id)).toEqual(["b"]);
  });
  it("전화번호 끝자리로 좁힌다", () => {
    expect(quickContracts(contracts, { mode: "pay", query: "5678", customers, balanceOf }).map((c) => c.id)).toEqual(["a"]);
  });
});

describe("배송 완료 목록", () => {
  it("배송이 안 끝난 계약을 배송일 빠른 순서로, 배송일 없는 것은 맨 뒤", () => {
    expect(quickContracts(contracts, { mode: "delivery", customers, balanceOf }).map((c) => c.id)).toEqual(["c", "a", "e"]);
  });
});
