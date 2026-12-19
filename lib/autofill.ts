// 계약을 적을 때 자동으로 채워 주는 규칙
//  - 고객 찾기: 이름 일부나 전화번호 일부(2글자 이상)로 기존 고객을 찾는다
//  - 제품 가격: 같은 제품을 지난번에 얼마에 팔았고 원가가 얼마였는지 찾는다

type Customer = { id: string; name?: string; phone?: string; address?: string; updatedAt?: number };
type Item = { brand?: string; name?: string; price?: number | string; cost?: number | string };
type Contract = { date?: string; status?: string; items?: Item[] };
type PriceList = Record<string, { name?: string; cost?: number | string }[]>;

const squash = (s: unknown) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const toNum = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function findCustomers<T extends Customer>(customers: T[], query: string, limit = 6): T[] {
  const q = squash(query);
  const qd = onlyDigits(query);
  if (q.length < 2) return [];
  const scored: { c: T; score: number }[] = [];
  for (const c of customers) {
    const name = squash(c.name);
    const phone = onlyDigits(c.phone);
    let score = 0;
    if (name.startsWith(q)) score = 3;
    else if (name.includes(q)) score = 2;
    else if (qd.length >= 2 && qd.length === q.length && phone.includes(qd)) score = 1; // 숫자만 친 경우 전화번호로 찾기
    if (score) scored.push({ c, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || (b.c.updatedAt || 0) - (a.c.updatedAt || 0))
    .slice(0, limit)
    .map((x) => x.c);
}

export type LastPrice = { brand: string; price: number; cost: number; from: string };

// 같은 제품(이름의 띄어쓰기·대소문자 무시)을 가장 최근에 판 계약에서 가격·원가를 찾는다.
// 브랜드가 같은 것을 먼저 찾고, 없으면 브랜드가 달라도 이름이 같은 것을 쓴다.
// 원가가 비어 있으면 설정의 가격표(본사 원가)를 쓴다.
export function lastItemPrice(contracts: Contract[], prices: PriceList | undefined, brand: string, name: string): LastPrice | null {
  const key = squash(name);
  if (!key) return null;
  const sorted = contracts
    .filter((c) => c.status !== "취소")
    .slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  let hit: { item: Item; date: string } | null = null;
  for (const sameBrand of [true, false]) {
    for (const c of sorted) {
      const it = (c.items || []).find((i) => squash(i.name) === key && toNum(i.price) > 0 && (!sameBrand || (i.brand || "") === brand));
      if (it) {
        hit = { item: it, date: c.date || "" };
        break;
      }
    }
    if (hit) break;
  }
  const hitBrand = hit ? hit.item.brand || brand : brand;
  let cost = hit ? toNum(hit.item.cost) : 0;
  let from = hit ? `지난 계약(${hit.date})` : "";
  if (!cost && prices) {
    const p = (prices[hitBrand] || []).find((x) => squash(x.name) === key);
    if (p && toNum(p.cost)) {
      cost = toNum(p.cost);
      from = from ? from + " · 원가는 가격표" : "가격표";
    }
  }
  if (!hit && !cost) return null;
  return { brand: hitBrand, price: hit ? toNum(hit.item.price) : 0, cost, from };
}
