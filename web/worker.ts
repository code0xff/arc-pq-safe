import type {
  Backup,
  AccountBinding,
  Unlocked,
  WorkerRequest,
} from "./types.ts";
import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import {
  getBytes,
  hexlify,
  getAddress,
  SigningKey,
  Transaction,
  TypedDataEncoder,
  computeAddress,
} from "ethers";

const CHAIN = 5042002;
const PQ_SECRET = 64,
  EC_SECRET = 32;
// Both keys live only here, in worker memory, while unlocked.
let pair: { secretKey: Uint8Array; publicKey: Uint8Array } | undefined;
let ec: SigningKey | undefined;
let ecSecret: Uint8Array | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sessionKey: CryptoKey | undefined;
let sessionSalt: string | undefined;

function lock(notify = false) {
  const wasUnlocked = !!pair;
  pair?.secretKey.fill(0);
  ecSecret?.fill(0);
  pair = undefined;
  ec = undefined;
  ecSecret = undefined;
  sessionKey = undefined;
  sessionSalt = undefined;
  clearTimeout(timer);
  if (notify && wasUnlocked) self.postMessage({ event: "locked" });
}
function touch() {
  clearTimeout(timer);
  timer = setTimeout(() => lock(true), 300000);
}
function unlocked(): Unlocked {
  return {
    publicKey: hexlify(pair.publicKey),
    address: computeAddress(ec.publicKey),
  };
}
const aad = (pub: string, address: string, binding?: AccountBinding) =>
  new TextEncoder().encode(
    "Arc PQ Safe | 5042002 | backup v2 | " +
      pub +
      " | " +
      address +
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
async function seal(binding?: AccountBinding): Promise<Backup> {
  const { publicKey, address } = unlocked();
  const plain = new Uint8Array(PQ_SECRET + EC_SECRET);
  plain.set(pair.secretKey);
  plain.set(ecSecret, PQ_SECRET);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(publicKey, address, binding) },
      sessionKey,
      plain,
    );
    return {
      version: 2,
      publicKey,
      address,
      salt: sessionSalt,
      iv: hexlify(iv),
      cipher: hexlify(new Uint8Array(cipher)),
      ...(binding ? { binding } : {}),
    };
  } finally {
    plain.fill(0);
  }
}
function setEc(secret: Uint8Array) {
  ecSecret = secret;
  ec = new SigningKey(secret);
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id, op } = data;
  try {
    let result: Backup | Unlocked | string | undefined;
    if (op === "create") {
      const { password } = data;
      if (password.length < 12) throw Error("Use at least 12 characters.");
      lock();
      pair = pq.keygen();
      setEc(crypto.getRandomValues(new Uint8Array(EC_SECRET)));
      const salt = crypto.getRandomValues(new Uint8Array(16));
      sessionSalt = hexlify(salt);
      sessionKey = await key(password, salt);
      result = await seal();
      // A new key stays unlocked so the account can be created right away.
      touch();
    } else if (op === "restore") {
      const { password, backup } = data;
      lock();
      if (backup?.version !== 2)
        throw Error("This backup is from an older version and cannot be used.");
      if (
        !/^0x[0-9a-f]{224}$/.test(backup.cipher) ||
        getBytes(backup.salt).length !== 16 ||
        getBytes(backup.iv).length !== 12 ||
        getBytes(backup.publicKey).length !== 32 ||
        getAddress(backup.address) !== backup.address
      )
        throw Error("Invalid backup");
      const derived = await key(password, getBytes(backup.salt));
      const plain = new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: new Uint8Array(getBytes(backup.iv)),
            additionalData: aad(
              backup.publicKey,
              backup.address,
              backup.binding,
            ),
          },
          derived,
          new Uint8Array(getBytes(backup.cipher)),
        ),
      );
      const secretKey = plain.slice(0, PQ_SECRET);
      pair = { secretKey, publicKey: secretKey.slice(32) };
      setEc(plain.slice(PQ_SECRET));
      plain.fill(0);
      const now = unlocked();
      if (
        now.publicKey !== backup.publicKey ||
        now.address !== backup.address
      ) {
        lock();
        throw Error("Key mismatch");
      }
      sessionKey = derived;
      sessionSalt = backup.salt;
      touch();
      result = now;
    } else if (op === "bind") {
      if (!pair || !sessionKey) throw Error("Unlock the backup first");
      result = await seal(data.binding);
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
    } else if (op === "signTyped") {
      if (!ec) throw Error("Restore the encrypted backup to unlock.");
      const { domain, types, value } = data;
      if (Number(domain.chainId) !== CHAIN || domain.name !== "ArcPQSafe")
        throw Error("Refusing to sign for another domain");
      result = ec.sign(TypedDataEncoder.hash(domain, types, value)).serialized;
      touch();
    } else if (op === "signTx") {
      if (!ec) throw Error("Restore the encrypted backup to unlock.");
      const tx = Transaction.from(data.unsigned);
      if (tx.chainId !== BigInt(CHAIN))
        throw Error("Refusing to sign for another network");
      tx.signature = ec.sign(tx.unsignedHash);
      result = tx.serialized;
      touch();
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
