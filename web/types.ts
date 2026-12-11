export interface AccountBinding {
  chainId: number;
  account: string;
  owner: string;
  kind: "Vault" | "Wallet";
}
/**
 * Encrypted key backup. The ciphertext holds the SLH-DSA secret key (64 bytes)
 * followed by the ECDSA private key (32 bytes). `publicKey` and `address` are
 * the public halves; both, and the optional account binding, are authenticated
 * as AES-GCM additional data.
 */
export interface Backup {
  version: 2;
  publicKey: string;
  address: string;
  salt: string;
  iv: string;
  cipher: string;
  binding?: AccountBinding;
}
export interface SignedBundle {
  version: number;
  chainId: number;
  account: string;
  action: string;
  value: Record<string, string>;
  digest: string;
  ec: string;
  pq: string;
}
export interface Unlocked {
  publicKey: string;
  address: string;
}
export interface TypedPayload {
  domain: Record<string, unknown>;
  types: Record<string, { name: string; type: string }[]>;
  value: Record<string, unknown>;
}
export type WorkerOperations = {
  create: [{ password: string }, Backup];
  restore: [{ password: string; backup: Backup }, Unlocked];
  bind: [{ binding: AccountBinding }, Backup];
  sign: [{ message: string }, string];
  signTyped: [TypedPayload, string];
  signTx: [{ unsigned: string }, string];
  lock: [undefined, void];
};
export type WorkerRequest =
  | {
      [K in keyof WorkerOperations]: {
        id: number;
        op: K;
      } & WorkerOperations[K][0];
    }[Exclude<keyof WorkerOperations, "lock">]
  | { id: number; op: "lock" };
