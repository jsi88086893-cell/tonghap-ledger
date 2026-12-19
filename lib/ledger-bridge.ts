import type { SupabaseClient } from "@supabase/supabase-js";

// 원래 Claude 앱의 장부 코드(public/ledger/app.js)는 window.claude.use("db") 같은 Claude 전용 기능으로 저장했다.
// 장부 코드를 거의 그대로 쓰기 위해, 같은 모양의 기능을 Supabase로 만들어 window.claude에 붙여 준다.
//  - db: 장부 저장 (Supabase 표 docs)
//  - assets: 첨부 사진·서류 (Supabase 비공개 보관함 attachments)
//  - downloads: 백업·엑셀 파일 내려받기
//  - user: 쓰기 권한 (장부 주인이므로 항상 가능)

type Data = Record<string, unknown>;
type DocSnap = { id: string; exists: boolean; data: () => Data };
type QuerySnap = { docs: DocSnap[] };
type ErrFn = (e: { message?: string }) => void;

const TABLE = "docs";
const BUCKET = "attachments";

function snap(id: string, data: Data | undefined): DocSnap {
  return { id, exists: data !== undefined, data: () => ({ ...(data || {}) }) };
}

export function createLedgerBridge(supabase: SupabaseClient) {
  // 묶음(col)별로 받아 둔 문서들. 실시간 알림이 오면 여기를 고치고 화면에 다시 알려 준다.
  const cache = new Map<string, Map<string, Data>>();
  const listeners = new Map<string, Set<() => void>>();
  let channelStarted = false;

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
      .subscribe();
  }

  async function loadCol(col: string, max: number) {
    const { data, error } = await supabase.from(TABLE).select("id,data").eq("col", col).limit(max);
    if (error) throw error;
    const b = bucket(col);
    b.clear();
    for (const r of data as { id: string; data: Data }[]) b.set(r.id, r.data || {});
  }

  async function setDoc(col: string, id: string, data: Data) {
    const { error } = await supabase
      .from(TABLE)
      .upsert({ col, id, data, updated_at: new Date().toISOString() });
    if (error) throw error;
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
            loadCol(col, max).then(emit, (e) => onErr && onErr(e));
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
      const type = opts.type || blob.type || "application/octet-stream";
      if (blob.size > 20 * 1024 * 1024) throw { code: "too_large" };
      const ext = (type.split("/")[1] || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
      const id = `${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(id, blob, { contentType: type });
      if (error) throw error;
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

  const caps: Record<string, unknown> = { db, assets, downloads, user };
  return {
    use: async (name: string) => caps[name] ?? null,
  };
}
