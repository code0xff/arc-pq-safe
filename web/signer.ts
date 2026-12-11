import {
  AbstractSigner,
  Transaction,
  copyRequest,
  getAddress,
  resolveAddress,
  type Provider,
  type TransactionRequest,
  type TransactionLike,
  type TypedDataDomain,
  type TypedDataField,
} from "ethers";
import type { WorkerOperations } from "./types.ts";

type Work = <K extends keyof WorkerOperations>(
  op: K,
  params?: WorkerOperations[K][0],
) => Promise<WorkerOperations[K][1]>;

/** An ethers signer whose ECDSA key stays inside the key worker. */
export class WorkerSigner extends AbstractSigner {
  constructor(
    readonly address: string,
    private readonly work: Work,
    provider: Provider,
  ) {
    super(provider);
  }
  async getAddress() {
    return this.address;
  }
  connect(provider: Provider) {
    return new WorkerSigner(this.address, this.work, provider);
  }
  async signTransaction(request: TransactionRequest) {
    const tx = copyRequest(request);
    if (tx.from != null) {
      if (
        getAddress(await resolveAddress(tx.from, this.provider)) !==
        this.address
      )
        throw Error("Transaction from another address");
      delete tx.from;
    }
    if (tx.to != null) tx.to = await resolveAddress(tx.to, this.provider);
    const unsigned = Transaction.from(
      tx as TransactionLike<string>,
    ).unsignedSerialized;
    return this.work("signTx", { unsigned });
  }
  async signMessage(): Promise<string> {
    throw Error("Message signing is not supported");
  }
  async signTypedData(
    domain: TypedDataDomain,
    types: Record<string, TypedDataField[]>,
    value: Record<string, unknown>,
  ) {
    return this.work("signTyped", {
      domain: domain as Record<string, unknown>,
      types: types as Record<string, { name: string; type: string }[]>,
      value,
    });
  }
}
