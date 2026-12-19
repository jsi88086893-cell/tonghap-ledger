// 홈 화면 빠른 입력에서 고를 계약 목록 만들기
//  - 입금 받기: 받을 잔금이 남은 계약 (최근 계약 먼저)
//  - 배송 완료: 아직 배송이 끝나지 않은 계약 (배송일 빠른 것 먼저, 배송일 없는 것은 맨 뒤)
// 고객 이름·전화번호·계약번호·지역 일부(2글자 이상)로 좁힐 수 있다.

type Customer = { id: string; name?: string; phone?: string; address?: string };
type Contract = {
  id: string;
  no?: string;
  date?: string;
  status?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryStatus?: string;
  deliveryDate?: string;
  deliveryAddress?: string;
};

const squash = (s: unknown) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export function quickContracts<T extends Contract>(
  contracts: T[],
  opts: { mode: "pay" | "delivery"; query?: string; customers: Customer[]; balanceOf: (c: T) => number; limit?: number },
): T[] {
  const q = squash(opts.query);
  const qd = onlyDigits(opts.query);
  const byId = new Map(opts.customers.map((c) => [c.id, c]));
  let list = contracts.filter((c) => c.status !== "취소");
  list =
    opts.mode === "pay"
      ? list.filter((c) => opts.balanceOf(c) > 0)
      : list.filter((c) => (c.deliveryStatus || "") !== "완료");
  if (q.length >= 2) {
    list = list.filter((c) => {
      const cu = c.customerId ? byId.get(c.customerId) : undefined;
      const text = squash([cu?.name, c.customerName, c.no, cu?.address, c.deliveryAddress].join(" "));
      const phone = onlyDigits([cu?.phone, c.customerPhone].join(" "));
      return text.includes(q) || (qd.length >= 2 && qd.length === q.length && phone.includes(qd));
    });
  }
  const sorted = list.slice().sort((a, b) => {
    if (opts.mode === "pay") return String(b.date || "").localeCompare(String(a.date || ""));
    const da = a.deliveryDate || "9999";
    const db = b.deliveryDate || "9999";
    return da.localeCompare(db) || String(a.date || "").localeCompare(String(b.date || ""));
  });
  return sorted.slice(0, opts.limit ?? 30);
}
