import { describe, expect, it } from "vitest";
import { findCustomers, lastItemPrice } from "./autofill";

const customers = [
  { id: "a", name: "청원구 5678", phone: "010-1234-5678", address: "청원구" },
  { id: "b", name: "김민수", phone: "010-2222-3333", address: "율량동" },
  { id: "c", name: "오창 김민", phone: "010-9999-5678", address: "오창읍" },
];

describe("고객 찾기", () => {
  it("이름 일부로 찾고, 이름이 그 글자로 시작하는 고객을 먼저 보여 준다", () => {
    expect(findCustomers(customers, "김민").map((c) => c.id)).toEqual(["b", "c"]);
    expect(findCustomers(customers, "청원").map((c) => c.id)).toEqual(["a"]);
  });
  it("숫자만 치면 전화번호로 찾는다", () => {
    expect(findCustomers(customers, "5678").map((c) => c.id)).toEqual(["a", "c"]);
    expect(findCustomers(customers, "2222").map((c) => c.id)).toEqual(["b"]);
  });
  it("한 글자는 찾지 않는다", () => {
    expect(findCustomers(customers, "김")).toEqual([]);
  });
});

describe("지난번 가격 찾기", () => {
  const contracts = [
    { date: "2026-10-01", items: [{ brand: "삼익가구", name: "호텔침대 퀸", price: 1200000, cost: 700000 }] },
    { date: "2026-11-20", items: [{ brand: "삼익가구", name: "호텔침대  퀸", price: 1300000, cost: 0 }] },
    { date: "2026-12-01", status: "취소", items: [{ brand: "삼익가구", name: "호텔침대 퀸", price: 999 }] },
  ];
  const prices = { 삼익가구: [{ name: "호텔침대 퀸", cost: 720000 }] };

  it("가장 최근에 판 가격을 쓰고(취소 계약 제외), 원가가 비면 가격표 원가를 쓴다", () => {
    expect(lastItemPrice(contracts, prices, "삼익가구", "호텔침대퀸")).toMatchObject({ price: 1300000, cost: 720000 });
  });
  it("브랜드가 달라도 이름이 같으면 그 브랜드로 알려 준다", () => {
    expect(lastItemPrice(contracts, undefined, "아진인테리어가구", "호텔침대 퀸")).toMatchObject({ brand: "삼익가구", price: 1300000 });
  });
  it("처음 파는 제품이면 아무것도 채우지 않는다", () => {
    expect(lastItemPrice(contracts, prices, "삼익가구", "새 소파")).toBeNull();
  });
});
