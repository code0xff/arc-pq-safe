import type { Eip1193Provider } from "ethers";
export interface AccountBinding {
  chainId: number;
  account: string;
  owner: string;
  kind: "Vault" | "Wallet";
}
export interface Backup {
  version: 1;
  publicKey: string;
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
export type WorkerOperations = {
  create: [{ password: string }, Backup];
  restore: [{ password: string; backup: Backup }, string];
  bind: [{ binding: AccountBinding }, Backup];
  sign: [{ message: string }, string];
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
declare global {
  interface Window {
    ethereum?: Eip1193Provider & {
      on?: (...args: unknown[]) => void;
      removeListener?: (...args: unknown[]) => void;
    };
    walletRequest?: Eip1193Provider["request"];
  }
}
