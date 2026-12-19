import type { SupabaseClient } from "@supabase/supabase-js";
import { checkNewPassword } from "./account";

// 원래 Claude 앱의 장부 코드(public/ledger/app.js)는 window.claude.use("db") 같은 Claude 전용 기능으로 저장했다.
// 장부 코드를 거의 그대로 쓰기 위해, 같은 모양의 기능을 Supabase로 만들어 window.claude에 붙여 준다.
//  - db: 장부 저장 (Supabase 표 docs)
//  - assets: 첨부 사진·서류 (Supabase 비공개 보관함 attachments)
//  - downloads: 백업·엑셀 파일 내려받기
//  - user: 쓰기 권한 (장부 주인이므로 항상 가능)
//  - account: 비밀번호 바꾸기, 로그아웃 (같이 쓰는 계정 관리)

type Data = Record<string, unknown>;
type DocSnap = { id: string; exists: boolean; data: () => Data };
type QuerySnap = { docs: DocSnap[] };
type ErrFn = (e: { message?: string }) => void;

const TABLE = "docs";
const PAGE = 1000; // Supabase가 한 번에 주는 최대 건수. 이보다 많으면 여러 번 나눠 받는다.
const BUCKET = "attachments";

function snap(id: string, data: Data | undefined): DocSnap {
  return { id, exists: data !== undefined, data: () => ({ ...(data || {}) }) };
}

export function createLedgerBridge(supabase: SupabaseClient) {
  // 묶음(col)별로 받아 둔 문서들. 실시간 알림이 오면 여기를 고치고 화면에 다시 알려 준다.
  const cache = new Map<string, Map<string, Data>>();
  const listeners = new Map<string, Set<() => void>>();
  let channelStarted = false;
  const loadedCols = new Set<string>(); // 화면이 쓰고 있는 묶음 (다시 연결될 때 새로 받는다)
  let resyncing = false;

  function bucket(col: string) {
    if (!cache.has(col)) cache.set(col, new Map());
    return cache.get(col)!;
  }
  function notify(col: string) {
    listeners.get(col)?.forEach((fn) => fn());
  }
  function listen(col: string, fn: () => void) {
    if (!listeners.has(col)) listeners.set(col, new Set());
    listeners.get(col)!.add(fn);
    return () => listeners.get(col)!.delete(fn);
  }

  // 다른 기기에서 바꾼 내용을 바로 받는다.
  function startRealtime() {
    if (channelStarted) return;
    channelStarted = true;
    supabase
      .channel("ledger-docs")
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE }, (p) => {
        const row = (p.eventType === "DELETE" ? p.old : p.new) as { col?: string; id?: string; data?: Data };
        if (!row || !row.col || !row.id) return;
        if (p.eventType === "DELETE") bucket(row.col).delete(row.id);
        else bucket(row.col).set(row.id, row.data || {});
        notify(row.col);
      })
      .subscribe((status) => {
        // 휴대폰 잠자기 등으로 끊겼다가 다시 연결되면, 그동안 다른 기기에서 바뀐 내용을 새로 받는다
        if (status === "SUBSCRIBED") void resync();
      });
    if (typeof window !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void resync();
      });
      window.addEventListener("online", () => void resync());
    }
  }

  // 화면이 쓰는 모든 묶음을 서버에서 다시 받아 화면을 고친다
  async function resync() {
    if (resyncing || !loadedCols.size) return;
    resyncing = true;
    try {
      for (const col of loadedCols) {
        try {
          await loadCol(col);
          notify(col);
        } catch {
          // 인터넷이 아직 안 되면 다음 기회에 다시 받는다
        }
      }
    } finally {
      resyncing = false;
    }
  }

  // 묶음 하나를 빠짐없이 받는다 (1000건씩 나눠서)
  async function loadCol(col: string) {
    const rows: { id: string; data: Data }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(TABLE)
        .select("id,data")
        .eq("col", col)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...(data as { id: string; data: Data }[]));
      if (!data || data.length < PAGE) break;
    }
    const b = bucket(col);
    b.clear();
    for (const r of rows) b.set(r.id, r.data || {});
    loadedCols.add(col);
  }

  // 서버에 있는 문서 하나를 다시 받아 화면에 알린다
  async function reloadDoc(col: string, id: string) {
    const { data } = await supabase.from(TABLE).select("data").eq("col", col).eq("id", id).maybeSingle();
    if (data) bucket(col).set(id, (data as { data: Data }).data || {});
    else bucket(col).delete(id);
    notify(col);
  }

  const CONFLICT = "다른 기기에서 먼저 고친 내용이 있어 새로 불러왔습니다. 확인한 뒤 다시 고쳐 주세요.";
  // DB 금액 검사(db/schema.sql의 docs_amounts_ok)에 걸리면 쉬운 말로 바꾼다
  const BAD_AMOUNT = "금액·수량·원가는 0 이상 숫자로 넣어 주세요 (1000억 원 이하).";
  const friendly = (e: { code?: string }) => (e.code === "23514" ? new Error(BAD_AMOUNT) : e);

  // 저장: 내가 보고 있던 것과 서버 내용이 같을 때만 덮어쓴다.
  // 그사이 다른 기기에서 고쳤다면 저장하지 않고 새 내용을 불러온다 (다른 기기의 입금 등이 지워지지 않게).
  async function setDoc(col: string, id: string, data: Data) {
    const before = bucket(col).get(id);
    const now = new Date().toISOString();
    try {
      if (before === undefined) {
        const { error } = await supabase.from(TABLE).insert({ col, id, data, updated_at: now });
        if (error) {
          if (error.code === "23505") {
            await reloadDoc(col, id);
            throw new Error(CONFLICT);
          }
          throw friendly(error);
        }
      } else {
        let q = supabase.from(TABLE).update({ data, updated_at: now }).eq("col", col).eq("id", id);
        const seen = before.updatedAt;
        q = seen === undefined || seen === null ? q.is("data->>updatedAt", null) : q.eq("data->>updatedAt", String(seen));
        const { data: rows, error } = await q.select("id");
        if (error) throw friendly(error);
        if (!rows || rows.length === 0) {
          await reloadDoc(col, id);
          throw new Error(CONFLICT);
        }
      }
    } catch (e) {
      // 저장이 안 됐으면 화면도 서버 내용으로 되돌린다 (저장된 것처럼 보이지 않게)
      notify(col);
      throw e;
    }
    bucket(col).set(id, data);
  }

  async function deleteDoc(col: string, id: string) {
    const { error } = await supabase.from(TABLE).delete().eq("col", col).eq("id", id);
    if (error) throw error;
    bucket(col).delete(id);
  }

  // 원래 장부 코드가 부르는 모양: db.collection("contracts").limit(1000).onSnapshot(...)
  function collection(col: string) {
    const ref = {
      limit(max: number) {
        return {
          onSnapshot(cb: (s: QuerySnap) => void, onErr?: ErrFn) {
            const emit = () => cb({ docs: [...bucket(col)].map(([id, d]) => snap(id, d)) });
            const off = listen(col, emit);
            startRealtime();
            void max; // 원래 코드는 1000건까지만 받았지만, 이제는 모두 받는다
            loadCol(col).then(emit, (e) => onErr && onErr(e));
            return off;
          },
        };
      },
      doc(id: string) {
        return {
          set: (data: Data) => setDoc(col, id, data),
          delete: () => deleteDoc(col, id),
        };
      },
    };
    return ref;
  }

  // 원래 장부 코드가 부르는 모양: db.doc("meta/settings").onSnapshot(...) / .set(...)
  function doc(path: string) {
    const [col, id] = path.split("/");
    return {
      onSnapshot(cb: (s: DocSnap) => void, onErr?: ErrFn) {
        const emit = () => cb(snap(id, bucket(col).get(id)));
        const off = listen(col, emit);
        startRealtime();
        supabase
          .from(TABLE)
          .select("data")
          .eq("col", col)
          .eq("id", id)
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) return onErr && onErr(error);
            if (data) bucket(col).set(id, (data as { data: Data }).data || {});
            emit();
          });
        return off;
      },
      set: (data: Data) => setDoc(col, id, data),
    };
  }

  const db = { collection, doc };

  // 첨부 파일: 비공개 보관함에 올리고, 화면에는 "/_blob/파일이름" 주소로 보여 준다.
  // 이 주소는 app/api/blob 가 로그인한 장부 주인에게만 열어 준다.
  const assets = {
    async upload(blob: Blob, opts: { type?: string } = {}) {
      let type = opts.type || blob.type || "application/octet-stream";
      // 웹페이지·스크립트로 열릴 수 있는 종류는 "그냥 파일"로 저장한다 (열면 실행되지 않고 내려받기만 됨)
      if (/html|xml|svg|javascript|ecmascript/i.test(type)) type = "application/octet-stream";
      if (blob.size > 20 * 1024 * 1024) throw { code: "too_large" };
      const ext = (type.split("/")[1] || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
      const id = `${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(id, blob, { contentType: type });
      if (error) {
        // 서버(보관함)가 받지 않는 파일 종류·크기면 쉬운 말로 알려 준다
        if (/mime|type.*not.*(allowed|supported)/i.test(error.message)) throw { code: "unsupported_type" };
        if (/size|too large|exceeded/i.test(error.message)) throw { code: "too_large" };
        throw error;
      }
      return { id, url: `/_blob/${id}`, contentType: type, sizeBytes: blob.size };
    },
  };

  // 백업 파일·목록 내려받기
  const downloads = {
    async save({ filename, data }: { filename: string; data: Blob }) {
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  };

  const user = { can: async () => true };

  // 계정: 같이 쓰는 계정의 이메일 보기, 비밀번호 바꾸기, 로그아웃
  const account = {
    async email() {
      const { data } = await supabase.auth.getSession();
      return data.session?.user.email || "";
    },
    async changePassword(pw: string, again: string) {
      const problem = checkNewPassword(pw, again);
      if (problem) return problem;
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (!error) return null;
      if (/different from the old/i.test(error.message)) return "지금 비밀번호와 다른 비밀번호로 정해 주세요.";
      if (/weak|at least/i.test(error.message)) return "더 길고 어려운 비밀번호로 정해 주세요.";
      return "비밀번호를 바꾸지 못했습니다: " + error.message;
    },
    // scope "global": 이 기기를 포함해 이 계정으로 로그인한 모든 기기
    async signOut(all: boolean) {
      const { error } = await supabase.auth.signOut({ scope: all ? "global" : "local" });
      if (error) await supabase.auth.signOut({ scope: "local" });
    },
  };

  const caps: Record<string, unknown> = { db, assets, downloads, user, account };
  return {
    use: async (name: string) => caps[name] ?? null,
  };
}
