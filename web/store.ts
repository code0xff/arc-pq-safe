import type { Backup } from "./types.ts";
// Keys are public Arc addresses. Values contain authenticated, encrypted backups.
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("arc-pq-safe", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("accounts", { keyPath: "account" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function storeAccount(backup: Backup) {
  const database = await db();
  try {
    await new Promise((resolve, reject) => {
      const tx = database.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put({
        account: backup.binding.account,
        backup,
      });
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}
export async function savedAccounts(): Promise<
  { account: string; backup: Backup }[]
> {
  const database = await db();
  try {
    return await new Promise((resolve, reject) => {
      const req = database
        .transaction("accounts")
        .objectStore("accounts")
        .getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    database.close();
  }
}
