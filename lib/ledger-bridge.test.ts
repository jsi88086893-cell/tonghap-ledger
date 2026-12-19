import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createLedgerBridge } from "./ledger-bridge";

// Supabase 대신 쓰는 작은 가짜 서버 (표 docs 하나만 흉내 낸다)
type Row = { col: string; id: string; data: Record<string, unknown> };
function fakeSupabase(rows: Row[]) {
  function query() {
    const f: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" = "select";
    let payload: Partial<Row> = {};
    let range: [number, number] | null = null;
    const field = (r: Row, k: string) =>
      k.startsWith("data->>") ? (r.data[k.slice(7)] == null ? null : String(r.data[k.slice(7)])) : (r as Record<string, unknown>)[k];
    const run = () => {
      if (op === "insert") {
        if (rows.some((r) => r.col === payload.col && r.id === payload.id)) return { data: null, error: { code: "23505", message: "dup" } };
        rows.push(payload as Row);
        return { data: [payload], error: null };
      }
      const hit = rows.filter((r) => f.every((fn) => fn(r)));
      if (op === "update") {
        hit.forEach((r) => (r.data = payload.data!));
        return { data: hit.map((r) => ({ id: r.id })), error: null };
      }
      const out = range ? hit.slice(range[0], range[1] + 1) : hit;
      return { data: out.map((r) => ({ id: r.id, data: r.data })), error: null };
    };
    const q = {
      select: () => q,
      insert: (p: Row) => ((op = "insert"), (payload = p), Promise.resolve(run())),
      update: (p: Partial<Row>) => ((op = "update"), (payload = p), q),
      eq: (k: string, v: unknown) => (f.push((r) => field(r, k) === v), q),
      is: (k: string, v: unknown) => (f.push((r) => field(r, k) === v), q),
      order: () => q,
      range: (a: number, b: number) => ((range = [a, b]), q),
      maybeSingle: () => Promise.resolve({ data: run().data?.[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  }
  const channel = { on: () => channel, subscribe: () => channel };
  return { from: () => query(), channel: () => channel } as unknown as SupabaseClient;
}

type Db = {
  collection: (c: string) => {
    limit: (n: number) => { onSnapshot: (cb: (s: { docs: { id: string }[] }) => void) => void };
    doc: (id: string) => { set: (d: Record<string, unknown>) => Promise<void> };
  };
};
async function openDb(rows: Row[]) {
  const db = (await createLedgerBridge(fakeSupabase(rows)).use("db")) as Db;
  let count = 0;
  await new Promise<void>((done) => db.collection("contracts").limit(1000).onSnapshot((s) => ((count = s.docs.length), done())));
  return { db, count: () => count };
}

describe("장부 저장", () => {
  it("1000건이 넘어도 모두 불러온다", async () => {
    const rows = Array.from({ length: 2345 }, (_, i) => ({ col: "contracts", id: "c" + String(i).padStart(5, "0"), data: {} }));
    const { count } = await openDb(rows);
    expect(count()).toBe(2345);
  });

  it("내가 본 그대로면 저장된다", async () => {
    const rows: Row[] = [{ col: "contracts", id: "a", data: { updatedAt: 1, memo: "처음" } }];
    const { db } = await openDb(rows);
    await db.collection("contracts").doc("a").set({ updatedAt: 2, memo: "고침" });
    await db.collection("contracts").doc("a").set({ updatedAt: 3, memo: "또 고침" });
    expect(rows[0].data.memo).toBe("또 고침");
  });

  it("그사이 다른 기기가 고쳤으면 덮어쓰지 않는다 (다른 기기의 입금이 지워지지 않게)", async () => {
    const rows: Row[] = [{ col: "contracts", id: "a", data: { updatedAt: 1, payments: [] } }];
    const { db } = await openDb(rows);
    rows[0].data = { updatedAt: 5, payments: [{ amount: 800000 }] }; // 다른 기기에서 입금 기록
    await expect(db.collection("contracts").doc("a").set({ updatedAt: 6, payments: [], memo: "옛 화면" })).rejects.toThrow(/다른 기기/);
    expect(rows[0].data.payments).toEqual([{ amount: 800000 }]);
  });

  it("같은 번호의 새 문서가 이미 있으면 덮어쓰지 않는다", async () => {
    const rows: Row[] = [];
    const { db } = await openDb(rows);
    rows.push({ col: "contracts", id: "n", data: { updatedAt: 9, memo: "다른 기기" } });
    await expect(db.collection("contracts").doc("n").set({ updatedAt: 10, memo: "내 것" })).rejects.toThrow(/다른 기기/);
    expect(rows[0].data.memo).toBe("다른 기기");
  });

  it("DB 금액 검사에 걸리면 쉬운 말로 알려 준다", async () => {
    const rows: Row[] = [];
    const sb = fakeSupabase(rows) as unknown as { from: () => Record<string, unknown> };
    const realFrom = sb.from;
    sb.from = () => {
      const q = realFrom();
      return { ...q, insert: () => Promise.resolve({ data: null, error: { code: "23514", message: "violates check constraint" } }) };
    };
    const db = (await createLedgerBridge(sb as unknown as SupabaseClient).use("db")) as Db;
    await expect(db.collection("contracts").doc("x").set({ updatedAt: 1, items: [{ price: -1 }] })).rejects.toThrow(/0 이상 숫자/);
  });
});
