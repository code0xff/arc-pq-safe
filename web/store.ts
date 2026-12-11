import type { Backup } from "./types.ts";
// Only encrypted backups are stored. "keys" holds backups that are not yet bound
// to an account (keyed by PQ public key); "accounts" holds account-bound backups.
// `downloaded` records whether the user has saved the backup outside the browser.
export interface SavedKey {
  publicKey: string;
  backup: Backup;
  downloaded: boolean;
}
export interface SavedAccount {
  account: string;
  backup: Backup;
  downloaded?: boolean;
}
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("arc-pq-safe", 2);
    request.onupgradeneeded = () => {
      const d = request.result;
      if (!d.objectStoreNames.contains("accounts"))
        d.createObjectStore("accounts", { keyPath: "account" });
      if (!d.objectStoreNames.contains("keys"))
        d.createObjectStore("keys", { keyPath: "publicKey" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run<T>(
  store: "accounts" | "keys",
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  const database = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}
export const storeAccount = (backup: Backup, downloaded = false) =>
  run("accounts", "readwrite", (s) => {
    s.put({ account: backup.binding.account, backup, downloaded });
  });
// Backups from older versions (separate browser wallet) are no longer usable.
export const savedAccounts = async () =>
  (await run<SavedAccount[]>("accounts", "readonly", (s) => s.getAll())).filter(
    (a) => a.backup?.version === 2,
  );
export const storeKey = (backup: Backup, downloaded = false) =>
  run("keys", "readwrite", (s) => {
    s.put({ publicKey: backup.publicKey, backup, downloaded });
  });
export const savedKeys = async () =>
  (await run<SavedKey[]>("keys", "readonly", (s) => s.getAll())).filter(
    (k) => k.backup?.version === 2,
  );
/** Drop an unbound key once an account-bound backup of it exists. */
export const removeKey = (publicKey: string) =>
  run("keys", "readwrite", (s) => {
    s.delete(publicKey);
  });
/** Record that a stored backup was downloaded. */
export async function markDownloaded(kind: "key" | "account", id: string) {
  const store = kind === "key" ? "keys" : "accounts";
  const item = await run<SavedKey | SavedAccount | undefined>(
    store,
    "readonly",
    (s) => s.get(id),
  );
  if (item)
    await run(store, "readwrite", (s) => {
      s.put({ ...item, downloaded: true });
    });
}
