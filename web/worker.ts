import type { Backup, AccountBinding, WorkerRequest } from "./types.ts";
import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import { getBytes, hexlify } from "ethers";
let pair: ReturnType<typeof pq.keygen> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sessionKey: CryptoKey | undefined;
let sessionSalt: string | undefined;
function lock() {
  pair?.secretKey.fill(0);
  pair = undefined;
  sessionKey = undefined;
  sessionSalt = undefined;
  clearTimeout(timer);
}
function touch() {
  clearTimeout(timer);
  timer = setTimeout(lock, 300000);
}
const aad = (pub: string, binding?: AccountBinding) =>
  new TextEncoder().encode(
    "Arc PQ Safe | 5042002 | backup v1 | " +
      pub +
      (binding ? " | " + JSON.stringify(binding) : ""),
  );
async function key(password: string, salt: Uint8Array<ArrayBufferLike>) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 600000,
      salt: new Uint8Array(salt),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id, op } = data;
  try {
    let result: Backup | string | undefined;
    if (op === "create") {
      const { password } = data;
      if (password.length < 12) throw Error("Use at least 12 characters.");
      lock();
      pair = pq.keygen();
      const publicKey = hexlify(pair.publicKey);
      const salt = crypto.getRandomValues(new Uint8Array(16)),
        iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(publicKey) },
        await key(password, salt),
        pair.secretKey as Uint8Array<ArrayBuffer>,
      );
      result = {
        version: 1,
        publicKey,
        salt: hexlify(salt),
        iv: hexlify(iv),
        cipher: hexlify(new Uint8Array(cipher)),
      };
      lock();
    } else if (op === "restore") {
      const { password, backup } = data;
      lock();
      if (
        backup.version !== 1 ||
        !/^0x[0-9a-f]{160}$/.test(backup.cipher) ||
        getBytes(backup.salt).length !== 16 ||
        getBytes(backup.iv).length !== 12 ||
        getBytes(backup.publicKey).length !== 32
      )
        throw Error("Invalid backup");
      sessionSalt = backup.salt;
      sessionKey = await key(password, getBytes(backup.salt));
      const secretKey = new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: new Uint8Array(getBytes(backup.iv)),
            additionalData: aad(backup.publicKey, backup.binding),
          },
          sessionKey,
          new Uint8Array(getBytes(backup.cipher)),
        ),
      );
      const publicKey = secretKey.slice(32);
      if (hexlify(publicKey) !== backup.publicKey) {
        secretKey.fill(0);
        throw Error("Key mismatch");
      }
      pair = { secretKey, publicKey };
      touch();
      result = backup.publicKey;
    } else if (op === "bind") {
      const { binding } = data;
      if (!pair || !sessionKey) throw Error("Unlock the backup first");
      const publicKey = hexlify(pair.publicKey),
        iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(publicKey, binding) },
        sessionKey,
        pair.secretKey as Uint8Array<ArrayBuffer>,
      );
      result = {
        version: 1,
        publicKey,
        salt: sessionSalt,
        iv: hexlify(iv),
        cipher: hexlify(new Uint8Array(cipher)),
        binding,
      };
      touch();
    } else if (op === "sign") {
      if (!pair) throw Error("Restore the encrypted backup to unlock.");
      const msg = getBytes(data.message);
      if (msg.length !== 32) throw Error("Expected digest");
      const sig = pq.sign(msg, pair.secretKey);
      if (!pq.verify(sig, msg, pair.publicKey))
        throw Error("Local verification failed");
      touch();
      result = hexlify(sig);
    } else if (op === "lock") {
      lock();
    } else throw Error("Unknown operation");
    self.postMessage({ id, result });
  } catch (e) {
    self.postMessage({
      id,
      error: e.message || "Incorrect password or damaged backup.",
    });
  }
};
