import { describe, expect, it } from "vitest";
import { payables, receivables, todayTasks } from "./home-summary";

const T = "2026-12-19";
const contracts = [
  // 오늘 배송, 잔금 50만
  { id: "a", deliveryStatus: "예정", deliveryDate: T, bal: 500000 },
  // 어제 배송인데 아직 안 끝남(지연), 오늘 받기로 한 중도금 20만, 잔금 80만
  { id: "b", deliveryStatus: "예정", deliveryDate: "2026-12-18", bal: 800000, payments: [{ planned: true, date: T, amount: 200000 }] },
  // 다음 주 배송, 잔금 30만 (오늘 받을 돈 아님)
  { id: "c", deliveryStatus: "예정", deliveryDate: "2026-12-26", bal: 300000 },
  // 배송 끝, 완납
  { id: "d", deliveryStatus: "완료", deliveryDate: T, bal: 0 },
  // 취소된 계약은 빼기
  { id: "e", status: "취소", deliveryStatus: "예정", deliveryDate: T, bal: 999 },
];
const balanceOf = (c: { bal: number }) => c.bal;

describe("오늘 할 일", () => {
  const t = todayTasks(contracts, T, balanceOf);
  it("오늘 배송과 지연 배송을 나눈다 (취소·완료 제외)", () => {
    expect(t.deliveries.map((c) => c.id)).toEqual(["a"]);
    expect(t.late.map((c) => c.id)).toEqual(["b"]);
  });
  it("오늘 받을 잔금: 오늘 배송은 잔금 전부, 예정 입금은 그 금액", () => {
    expect(t.collect.map((x) => [x.contract.id, x.amount])).toEqual([
      ["a", 500000],
      ["b", 200000],
    ]);
    expect(t.collectTotal).toBe(700000);
  });
});

describe("받을 돈 · 줄 돈 합계는 목록을 더한 값과 같다", () => {
  it("받을 돈", () => {
    const r = receivables(contracts, balanceOf);
    expect(r.list.map((x) => x.contract.id)).toEqual(["b", "a", "c"]);
    expect(r.total).toBe(r.list.reduce((a, x) => a + x.amount, 0));
    expect(r.total).toBe(1600000);
  });
  it("줄 돈 (거래처별, 다 낸 것과 기타매출 제외)", () => {
    const p = payables([
      { id: "1", type: "매입", vendorId: "v1", amount: 1000000, paid: 400000 },
      { id: "2", type: "매입", vendorId: "v1", amount: 200000, paid: 0 },
      { id: "3", type: "경비", vendorId: "v2", amount: 50000, paid: 50000 },
      { id: "4", type: "경비", vendorId: "", amount: "30,000", paid: 0 },
      { id: "5", type: "기타매출", vendorId: "v3", amount: 70000, paid: 0 },
    ]);
    expect(p.groups).toEqual([
      { vendorId: "v1", amount: 800000, count: 2 },
      { vendorId: "", amount: 30000, count: 1 },
    ]);
    expect(p.total).toBe(830000);
  });
});
