// Lưu và đọc lại kết quả phân tích ngay trong trình duyệt (IndexedDB) để xem lại,
// sửa xác nhận của giáo viên mà không cần chạy lại AI. Dữ liệu không rời khỏi máy.
const DB_NAME = "ai-coach", DB_VER = 1;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains("results")) d.createObjectStore("results", { keyPath: "id" });
        if (!d.objectStoreNames.contains("videos")) d.createObjectStore("videos");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error("Ghi dữ liệu bị hủy (có thể bộ nhớ trình duyệt đã đầy)."));
  });
}

export function newId() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${Math.random().toString(16).slice(2, 8)}`;
}

/** Nén dữ liệu khung xương thành mảng số thực 32 bit (như raw.npz của bản Python). */
export function packRaw(raw) {
  const tracks = {};
  for (const [tid, tr] of Object.entries(raw.tracks)) {
    const n = tr.k.length, img = new Float32Array(n * 99), world = new Float32Array(n * 99);
    for (let j = 0; j < n; j++) for (let i = 0; i < 33; i++) for (let c = 0; c < 3; c++) {
      img[j * 99 + i * 3 + c] = tr.img[j][i][c];
      world[j * 99 + i * 3 + c] = tr.world[j][i][c];
    }
    tracks[tid] = { k: Int32Array.from(tr.k), img, world, hands: tr.hands || null };
  }
  return { ...raw, tracks };
}
export function unpackRaw(p) {
  const tracks = {};
  for (const [tid, tr] of Object.entries(p.tracks)) {
    const n = tr.k.length, img = new Array(n), world = new Array(n);
    for (let j = 0; j < n; j++) {
      img[j] = new Array(33); world[j] = new Array(33);
      for (let i = 0; i < 33; i++) {
        const o = j * 99 + i * 3;
        img[j][i] = [tr.img[o], tr.img[o + 1], tr.img[o + 2]];
        world[j][i] = [tr.world[o], tr.world[o + 1], tr.world[o + 2]];
      }
    }
    tracks[tid] = { k: Array.from(tr.k), img, world, hands: tr.hands || null };
  }
  return { ...p, tracks };
}

export const saveResult = (rec) => tx("results", "readwrite", (s) => s.put(rec));
export const getResult = (id) => tx("results", "readonly", (s) => s.get(id));
export const saveVideo = (id, blob) => tx("videos", "readwrite", (s) => s.put(blob, id));
export const getVideo = (id) => tx("videos", "readonly", (s) => s.get(id));
export async function listResults() {
  const all = await tx("results", "readonly", (s) => s.getAll());
  return (all || []).map((r) => r.meta).sort((a, b) => (a.id < b.id ? 1 : -1));
}
export async function deleteResult(id) {
  await tx("results", "readwrite", (s) => s.delete(id));
  await tx("videos", "readwrite", (s) => s.delete(id));
}
export async function storageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    const e = await navigator.storage.estimate();
    return { used_mb: Math.round((e.usage || 0) / 1048576), quota_mb: Math.round((e.quota || 0) / 1048576) };
  }
  return null;
}
