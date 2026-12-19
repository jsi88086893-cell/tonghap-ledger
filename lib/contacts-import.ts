// 휴대폰 연락처 파일(.vcf)을 읽어 고객·계약으로 옮기기 위한 규칙
// 사장님 연락처 이름 칸 형식: "연도.월 지역 총금액"  예) "25.1 청원구 3,500,000"

export type VCard = {
  name: string; // 연락처 이름 (그대로)
  phones: string[]; // 전화번호들 (적힌 그대로)
  photo?: { base64: string; type: string }; // 프로필 사진 (계약서 사진)
  note?: string; // 메모 칸
};

export type ParsedName = {
  year: number; // 2025
  month: number; // 1~12
  region: string; // 지역
  total: number; // 총금액(원)
};

// 이 달에 계약한 것만 "잔금 남음", 나머지는 모두 "완납" (2026-12-19 사장님 결정)
export const UNPAID_MONTHS = ["2025-12"];

// ---------- 1) 연락처 파일 읽기 ----------

// 사진으로 받아 주는 파일 종류. 이 밖의 종류가 적혀 있으면 jpeg로 저장한다
// (연락처 파일에 적힌 종류를 그대로 믿으면, 사진이 아닌 웹페이지 같은 파일이 들어올 수 있어서)
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif"];
export function safePhotoType(t: string) {
  const v = String(t || "").toLowerCase().replace("image/jpg", "image/jpeg");
  return PHOTO_TYPES.includes(v) ? v : "image/jpeg";
}

// vCard 글자 되돌리기: \n → 줄바꿈, \, \; \\ → 그대로
function unescapeValue(v: string) {
  return v.replace(/\\([nN,;\\])/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

export function parseVcf(text: string): VCard[] {
  // 줄 이어 붙이기: 공백·탭으로 시작하는 줄은 앞 줄에 이어진 것
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const cards: VCard[] = [];
  let cur: (VCard & { n?: string }) | null = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^BEGIN:VCARD$/i.test(line)) {
      cur = { name: "", phones: [] };
      continue;
    }
    if (/^END:VCARD$/i.test(line)) {
      if (cur) {
        if (!cur.name && cur.n) cur.name = cur.n;
        cards.push({ name: cur.name.trim(), phones: cur.phones, photo: cur.photo, note: cur.note });
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    // "item1.TEL;type=CELL" → 이름표 "TEL", 설정 "type=CELL"
    const head = line.slice(0, colon).replace(/^item\d+\./i, "");
    const value = line.slice(colon + 1);
    const [key, ...params] = head.split(";");
    const k = key.toUpperCase();
    const p = params.join(";").toUpperCase();

    if (k === "FN") cur.name = unescapeValue(value);
    else if (k === "N") {
      // 성;이름;중간이름;앞;뒤 → 한국식으로 성+이름 붙이기
      const [fam = "", giv = "", mid = ""] = value.split(";").map(unescapeValue);
      cur.n = [fam + giv, mid].filter(Boolean).join(" ").trim();
    } else if (k === "TEL") {
      if (value.trim()) cur.phones.push(value.trim());
    } else if (k === "NOTE") cur.note = unescapeValue(value);
    else if (k === "PHOTO") {
      const dataUri = value.match(/^data:([^;,]+);base64,(.*)$/i);
      if (dataUri) cur.photo = { type: safePhotoType(dataUri[1]), base64: dataUri[2] };
      else if (/ENCODING=(B|BASE64)/.test(p)) {
        const t = (p.match(/TYPE=([A-Z]+)/) || [])[1] || "JPEG";
        cur.photo = { type: safePhotoType("image/" + t.toLowerCase()), base64: value.replace(/\s/g, "") };
      }
    }
  }
  return cards;
}

// ---------- 2) 이름 칸 나누기 ----------

// "25.1 청원구 3,500,000" / "25.12 오창읍 350만" / "25.01 율량동 1200000원"
export function parseContactName(name: string): ParsedName | null {
  const m = name
    .trim()
    .replace(/\s+/g, " ")
    .match(/^(\d{2})\.(\d{1,2})\.?\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s*(만\s*원?|원)?$/);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  let total = Number(m[4].replace(/,/g, ""));
  if (m[5] && m[5].startsWith("만")) total = Math.round(total * 10000);
  if (!total) return null;
  return { year: 2000 + Number(m[1]), month, region: m[3].trim(), total };
}

export const digits = (s: string) => String(s || "").replace(/\D/g, "");

// 한국 휴대폰 번호로 맞추기: +82 10-... → 010...
export function normalizePhone(s: string) {
  let d = digits(s);
  if (d.startsWith("82") && d.length >= 11) d = "0" + d.slice(2);
  return d;
}

// ---------- 3) 옮기기 목록 만들기 ----------

export type ImportRow = {
  key: string; // 같은 계약인지 알아보는 표시 (전화번호 + 계약월 + 총금액. 이름 칸 띄어쓰기·지역 표기를 고쳐도 같게 본다)
  rawName: string;
  phone: string; // 숫자만
  parsed: ParsedName | null;
  photo?: VCard["photo"];
  pick: boolean; // 가져올지 (형식이 맞는 연락처만 처음에 체크)
  paid: boolean; // 완납인지
  already: boolean; // 이미 옮겨 온 연락처
  existingCustomerId?: string; // 같은 전화번호의 고객이 이미 있으면 그 고객
  photoFixContractId?: string; // 이미 가져왔지만 계약서 사진이 빠진 계약 (사진만 다시 올릴 수 있음)
};

type Existing = {
  customers: { id: string; phone?: string }[];
  contracts: { id?: string; importKey?: string; attachments?: unknown[] }[];
};

export function buildImportRows(cards: VCard[], existing: Existing): ImportRow[] {
  const byKey = new Map(existing.contracts.filter((c) => c.importKey).map((c) => [c.importKey!, c]));
  const seen = new Set<string>();
  return cards.map((c) => {
    const phone = normalizePhone(c.phones[0] || "");
    const parsed = parseContactName(c.name);
    const oldKey = `vcf:${phone}:${c.name.replace(/\s+/g, " ").trim()}`; // 예전 방식 (이름 전체)
    const key = parsed && phone ? `vcf:${phone}:${parsed.year}-${parsed.month}:${parsed.total}` : oldKey;
    const done = byKey.get(key) || byKey.get(oldKey);
    const already = !!done || seen.has(key);
    seen.add(key);
    const ym = parsed ? `${parsed.year}-${String(parsed.month).padStart(2, "0")}` : "";
    const cust = phone ? existing.customers.find((x) => normalizePhone(x.phone || "") === phone) : undefined;
    return {
      key,
      rawName: c.name,
      phone,
      parsed,
      photo: c.photo,
      pick: !!parsed && !already,
      paid: !!parsed && !UNPAID_MONTHS.includes(ym),
      already,
      existingCustomerId: cust?.id,
      photoFixContractId:
        done && c.photo && !(done.attachments && done.attachments.length) ? done.id : undefined,
    };
  });
}

// 고객 이름: 연락처에 이름이 없으므로 "지역 + 전화번호 끝 4자리"
export function customerNameFor(row: Pick<ImportRow, "parsed" | "phone" | "rawName">) {
  if (!row.parsed) return row.rawName;
  const tail = row.phone.slice(-4);
  return tail ? `${row.parsed.region} ${tail}` : row.parsed.region;
}

export function base64ToBlob(base64: string, type: string): Blob {
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
