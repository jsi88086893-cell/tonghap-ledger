// 홈 화면 맨 위 "오늘 할 일 → 받을 돈 → 줄 돈"에 보여 줄 숫자와 목록을 만드는 규칙
// 홈의 합계 숫자는 반드시 아래 목록을 더한 값과 같아야 한다 (성공 기준 3번).

type Payment = { amount?: number | string; date?: string; planned?: boolean };
type Contract = {
  id: string;
  date?: string;
  status?: string;
  deliveryStatus?: string;
  deliveryDate?: string;
  deliveryTime?: string;
  payments?: Payment[];
};
type Ledger = { id: string; type?: string; vendorId?: string; amount?: number | string; paid?: number | string };

const toNum = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const active = <T extends Contract>(cs: T[]) => cs.filter((c) => c.status !== "취소");

// 오늘 할 일: 오늘 배송(+ 날짜가 지났는데 아직 안 끝난 배송), 오늘 받을 잔금
export function todayTasks<T extends Contract>(contracts: T[], today: string, balanceOf: (c: T) => number) {
  const act = active(contracts);
  const open = act.filter((c) => (c.deliveryStatus || "") !== "완료" && c.deliveryDate);
  const byTime = (a: T, b: T) =>
    String(a.deliveryDate || "").localeCompare(String(b.deliveryDate || "")) ||
    String(a.deliveryTime || "").localeCompare(String(b.deliveryTime || ""));
  const deliveries = open.filter((c) => c.deliveryDate === today).sort(byTime);
  const late = open.filter((c) => String(c.deliveryDate) < today).sort(byTime);

  // 오늘 받을 잔금: 받기로 한 날(예정 입금)이 오늘이거나 지났으면 그 금액, 오늘 배송이면 남은 잔금 전부
  const collect = act
    .map((c) => {
      const bal = balanceOf(c);
      if (bal <= 0) return null;
      const planned = (c.payments || [])
        .filter((p) => p.planned && p.date && p.date <= today)
        .reduce((a, p) => a + toNum(p.amount), 0);
      const deliveryToday = c.deliveryDate === today && (c.deliveryStatus || "") !== "완료";
      const amount = Math.min(bal, Math.max(planned, deliveryToday ? bal : 0));
      return amount > 0 ? { contract: c, amount } : null;
    })
    .filter((x): x is { contract: T; amount: number } => !!x)
    .sort((a, b) => b.amount - a.amount);

  return {
    deliveries,
    late,
    collect,
    collectTotal: collect.reduce((a, x) => a + x.amount, 0),
  };
}

// 받을 돈: 잔금이 남은 모든 계약 (많이 남은 순서)
export function receivables<T extends Contract>(contracts: T[], balanceOf: (c: T) => number) {
  const list = active(contracts)
    .map((contract) => ({ contract, amount: balanceOf(contract) }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  return { list, total: list.reduce((a, x) => a + x.amount, 0) };
}

// 줄 돈: 매입·경비 중 아직 안 낸 돈을 거래처별로 묶음 (많은 순서)
export function payables(ledger: Ledger[]) {
  const map = new Map<string, { vendorId: string; amount: number; count: number }>();
  for (const l of ledger) {
    if (l.type === "기타매출") continue;
    const due = toNum(l.amount) - toNum(l.paid);
    if (due <= 0) continue;
    const k = l.vendorId || "";
    const g = map.get(k) || { vendorId: k, amount: 0, count: 0 };
    g.amount += due;
    g.count += 1;
    map.set(k, g);
  }
  const groups = [...map.values()].sort((a, b) => b.amount - a.amount);
  return { groups, total: groups.reduce((a, g) => a + g.amount, 0) };
}
