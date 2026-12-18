import { icon, type IconName } from "./icons.ts";
import { renderStory } from "./story.ts";
import { renderDoor } from "./door.ts";
import type {
  SignedBundle,
  Backup,
  Unlocked,
  WorkerOperations,
} from "./types.ts";
import {
  id as eventTopic,
  zeroPadValue,
  JsonRpcProvider,
  type JsonRpcPayload,
  Contract,
  ContractFactory,
  formatEther,
  ZeroAddress,
  parseEther,
  randomBytes,
  hexlify,
  keccak256,
  verifyTypedData,
  getAddress,
  isAddress,
  parseUnits,
  type Signer,
  formatUnits,
} from "ethers";
import {
  storeAccount,
  savedAccounts,
  storeKey,
  savedKeys,
  markDownloaded,
  removeKey,
} from "./store.ts";
import factoryArtifact from "../generated/PQAccountFactory.json";
import wallet from "../generated/PQWallet.json";
import vault from "../generated/PQVault.json";
import legacy from "./legacy.json";
import { CHAIN, typed, digest, RPC, type Action } from "./sdk.ts";
import { WorkerSigner } from "./signer.ts";
import * as cctp from "./cctp.ts";
import { browserAccount, connectChain } from "./injected.ts";
import {
  RELAYER_URL,
  RELAY_ADDRESS,
  RELAY_FEE,
  orderJson,
  relayOrder,
} from "./relay.ts";
import { t, L, applyLang, initialLang, getLang, type Lang } from "./i18n.ts";

/* ───────────── Basics ───────────── */

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw Error("Missing UI element: " + id);
  return element as T;
};
const input = (id: string) => $<HTMLInputElement>(id);
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const short = (h: string) => h.slice(0, 6) + "…" + h.slice(-4);
const FAUCET = "https://faucet.circle.com/";
const EXPLORER = "https://explorer.testnet.arc.io";
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Arc's RPC sometimes answers a request with -32601 "method not supported".
 * Resending the same request (including a signed transaction) is safe. */
class ArcProvider extends JsonRpcProvider {
  async _send(payload: JsonRpcPayload | JsonRpcPayload[]) {
    for (let attempt = 0; ; attempt++) {
      const out = await super._send(payload);
      if (
        attempt >= 4 ||
        !out.some(
          (r) =>
            "error" in r && (r.error as { code?: number })?.code === -32601,
        )
      )
        return out;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}
const rpc = new ArcProvider(RPC, CHAIN, {
  staticNetwork: true,
  // Balances are read right after a receipt; never serve a pre-block answer.
  cacheTimeout: -1,
});
// Arc makes a block about twice a second; the default of 4 s delays receipts.
rpc.pollingInterval = 1000;
const pq = new Contract(
  "0x1800000000000000000000000000000000000004",
  ["function verifySlhDsaSha2128s(bytes,bytes,bytes) view returns(bool)"],
  rpc,
);

/* ───────────── Key worker ───────────── */

const worker = new Worker(new URL("./worker.ts", import.meta.url), {
  type: "module",
});
let seq = 0;
const pending = new Map();
worker.onmessage = ({ data }) => {
  if (data.event === "locked") {
    lockState();
    toast(t("Locked after five minutes of inactivity."), "ok");
    return;
  }
  const task = pending.get(data.id);
  pending.delete(data.id);
  if ("error" in data) task.reject(Error(data.error));
  else task.resolve(data.result);
};
function work<K extends keyof WorkerOperations>(
  op: K,
  params?: WorkerOperations[K][0],
): Promise<WorkerOperations[K][1]> {
  // Browsers provide WebCrypto only over HTTPS or on localhost.
  if (!isSecureContext)
    return Promise.reject(
      Error("To use the wallet, open this page over HTTPS."),
    );
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, ...params });
  });
}

/* ───────────── State ───────────── */

type View =
  | "welcome"
  | "restore"
  | "unlock"
  | "fund"
  | "kind"
  | "creating"
  | "backup"
  | "done"
  | "dashboard";
type Info = Awaited<ReturnType<typeof account>>;
const state: {
  me?: Unlocked;
  backup?: Backup;
  info?: Info;
  delay?: bigint;
  gas?: bigint;
  view: View;
  shown?: View;
  kind: "Wallet" | "Vault";
  delayChoice: string;
  recoveryInput: string;
  /** Custom delay as typed, with its unit. */
  customDelay: string;
  customUnit: "hours" | "days";
  stage: number;
  newAccount: boolean;
} = {
  view: "welcome",
  kind: "Wallet",
  delayChoice: "86400",
  recoveryInput: "",
  customDelay: "",
  customUnit: "days",
  stage: 0,
  newAccount: false,
};
const signer = () => {
  if (!state.me) throw Error("Open your wallet first.");
  return new WorkerSigner(state.me.address, work, rpc);
};
function lockState() {
  state.me = undefined;
  state.backup = undefined;
  state.info = undefined;
  state.gas = undefined;
  state.newAccount = false;
  closeSheet();
  decide();
}

/* ───────────── Formatting ───────────── */

function usdc(wei: bigint, digits = 2) {
  const [i, f = ""] = formatEther(wei).split(".");
  let frac = f.replace(/0+$/, "");
  frac =
    frac.length <= digits
      ? frac.padEnd(digits, "0")
      : frac.slice(0, Math.min(frac.length, 6));
  return BigInt(i).toLocaleString("en-US") + (frac ? "." + frac : "");
}
function duration(sec: number) {
  if (sec <= 0) return L("now", "지금");
  const d = Math.floor(sec / 86400);
  if (d) {
    const h = Math.floor((sec % 86400) / 3600);
    return L(`${d}d ${h}h`, `${d}일 ${h}시간`);
  }
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = Math.floor(sec % 60);
  if (h) return L(`${h}h ${m}m`, `${h}시간 ${m}분`);
  if (m) return L(`${m}m ${s}s`, `${m}분 ${s}초`);
  return L(`${s}s`, `${s}초`);
}
function delayLabel(d: bigint | string) {
  const sec = Number(d);
  if (!sec) return L("No delay", "대기 없음");
  if (sec === 86400) return L("24 hours", "24시간");
  const days = sec / 86400,
    hours = sec / 3600;
  if (Number.isInteger(days))
    return L(`${days} ${days === 1 ? "day" : "days"}`, `${days}일`);
  if (Number.isInteger(hours))
    return L(`${hours} ${hours === 1 ? "hour" : "hours"}`, `${hours}시간`);
  return duration(sec);
}
function ago(ts?: number) {
  if (!ts) return "";
  const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (s < 60) return L("just now", "방금");
  if (s < 3600)
    return L(`${Math.floor(s / 60)} min ago`, `${Math.floor(s / 60)}분 전`);
  if (s < 86400)
    return L(`${Math.floor(s / 3600)} h ago`, `${Math.floor(s / 3600)}시간 전`);
  return new Date(ts * 1000).toLocaleDateString(
    getLang() === "ko" ? "ko-KR" : "en-US",
  );
}

/* ───────────── Chain helpers ───────────── */

type Recovery = { address?: string; next?: string; after: number };
/** Deployed code cannot change, so each account is checked once per visit. */
type Kind = { isVault: boolean; recovery: boolean; trusted: boolean };
const kinds = new Map<string, Kind>();
async function accountKind(addr: string) {
  const seen = kinds.get(addr);
  if (seen) return seen;
  // Compare the runtime with the compiler output, masking only immutable values.
  const code = (await rpc.getCode(addr)).slice(2).toLowerCase();
  const { default: templates } = await import("../generated/templates.json");
  const mask = (starts: number[]) =>
    starts.reduce(
      (s, i) => s.slice(0, i * 2) + "0".repeat(64) + s.slice(i * 2 + 64),
      code,
    );
  // The compiler appends a metadata hash of the source, which changes with any
  // edit to the file even when the deployed code is the same; leave it out.
  const body = (hex: string) =>
    hex.slice(0, hex.length - (parseInt(hex.slice(-4), 16) + 2) * 2);
  const known = Object.entries(templates).find(
    ([, t]) =>
      t.code.length === code.length &&
      body(mask(t.refs.map((r) => r.start))) === body(t.code),
  );
  // Earlier versions: PQVault had no recovery address, PQVault2 had one but
  // no trusted addresses and no recovery-address actions.
  const old = Object.entries(legacy).find(([, t]) => {
    if (t.size * 2 !== code.length) return false;
    const m = mask(t.refs);
    return keccak256("0x" + ("body" in t ? body(m) : m)) === t.hash;
  });
  if (!known && !old) throw Error("Unknown account implementation.");
  const name = (known ?? old)[0];
  const isVault = name.startsWith("PQVault");
  const kind: Kind = {
    isVault,
    recovery: isVault && (Boolean(known) || name === "PQVault2"),
    trusted: isVault && Boolean(known),
  };
  kinds.set(addr, kind);
  return kind;
}
async function account(addrText: string) {
  const addr = getAddress(addrText.trim());
  const c = new Contract(addr, vault.abi, rpc);
  const [owner, key, balance, nonce] = await Promise.all([
    c.ecdsaSigner(),
    c.pqPublicKey(),
    rpc.getBalance(addr),
    c.nonce(),
  ]);
  const {
    isVault,
    recovery: hasRecovery,
    trusted: hasTrusted,
  } = await accountKind(addr);
  let recovery: Recovery | undefined;
  if (isVault && hasRecovery) {
    const [address, next, after] = await Promise.all([
      c.recoveryAddress(),
      c.pendingRecovery(),
      c.recoveryChangeAfter(),
    ]);
    recovery = {
      address: address === ZeroAddress ? undefined : address,
      next: next === ZeroAddress ? undefined : next,
      after: Number(after),
    };
  }
  let trusted: { address: string; after: number }[] | undefined;
  if (hasTrusted) {
    const [list, times] = await c.trustedList();
    trusted = (list as string[]).map((address, i) => ({
      address,
      after: Number(times[i]),
    }));
  }
  return {
    addr,
    owner: owner as string,
    key: key as string,
    balance: balance as bigint,
    nonce: nonce as bigint,
    isVault,
    /** Undefined for Wallets and for Vaults from before this feature. */
    recovery,
    /** Undefined for accounts from before trusted addresses. */
    trusted,
    c: new Contract(addr, isVault ? vault.abi : wallet.abi, rpc),
  };
}
async function receipt(tx) {
  toast(L("Waiting for confirmation…", "확정을 기다리는 중…"), "busy");
  const r = await tx.wait();
  if (r?.status !== 1) throw Error("Receipt unavailable or failed: " + tx.hash);
  return r;
}
async function needGas() {
  state.gas = await rpc.getBalance(signer().address);
  if (state.gas === 0n) throw Error("Not enough USDC for fees.");
}
async function probe() {
  if (!state.me) throw Error("Open your wallet first.");
  const message = keccak256(randomBytes(32)),
    signature = await work("sign", { message });
  if (!(await pq.verifySlhDsaSha2128s(state.me.publicKey, message, signature)))
    throw Error("Arc rejected the signature");
  return message;
}
function current() {
  if (!state.me || !state.backup?.binding)
    throw Error("Open your wallet first.");
  return state.backup.binding.account;
}
/** Sign an action with both keys and check it against the live contract. */
async function buildBundle(action: Action, fields: Record<string, string>) {
  const a = await account(current());
  if (a.key !== state.me.publicKey || a.owner !== state.me.address)
    throw Error("Account binding mismatch");
  const v: Record<string, string> = {
    ...fields,
    ...(action === "Evacuate" ? {} : { nonce: a.nonce.toString() }),
    keyEpoch: "0",
    deadline: String((await rpc.getBlock("latest")).timestamp + 900),
  };
  const { domain, types } = typed(a.addr, action),
    hash = digest(a.addr, action, v);
  const ec = await signer().signTypedData(domain, types, v),
    signature = await work("sign", { message: hash });
  const b: SignedBundle = {
    version: 1,
    chainId: CHAIN,
    account: a.addr,
    action,
    value: v,
    digest: hash,
    ec,
    pq: signature,
  };
  await prepare(b, a);
  return { b, a };
}
async function prepare(b: SignedBundle, a: Info) {
  if (
    b.version !== 1 ||
    b.chainId !== CHAIN ||
    getAddress(b.account) !== a.addr ||
    digest(a.addr, b.action, b.value) !== b.digest
  )
    throw Error("Invalid bundle domain or digest");
  const { domain, types } = typed(a.addr, b.action);
  for (const field of types[b.action])
    if (
      field.type === "uint256" &&
      (typeof b.value[field.name] !== "string" ||
        !/^(0|[1-9][0-9]{0,77})$/.test(b.value[field.name]))
    )
      throw Error("Invalid unsigned integer");
  if (
    verifyTypedData(domain, types, b.value, b.ec) !== a.owner ||
    !(await pq.verifySlhDsaSha2128s(a.key, b.digest, b.pq))
  )
    throw Error("Invalid hybrid signatures");
  const v = b.value;
  const fields = types[b.action].map((x) => x.name).sort();
  if (
    Object.keys(b.value).sort().join() !== fields.join() ||
    Object.keys(b).sort().join() !==
      "account,action,chainId,digest,ec,pq,value,version" ||
    !/^0x[0-9a-f]{15712}$/i.test(b.pq) ||
    !/^0x[0-9a-f]{130}$/i.test(b.ec)
  )
    throw Error("Invalid bundle format");
  const methods = {
    CancelWithdrawal: "cancelWithdrawal",
    QueueWithdrawal: "queueWithdrawal",
    Transfer: "transferNative",
    ChangeRecovery: "changeRecovery",
    Evacuate: "evacuate",
    TrustedTransfer: "transferTrusted",
    AddTrusted: "addTrusted",
    RemoveTrusted: "removeTrusted",
  };
  const fn = a.c.getFunction(methods[b.action]);
  const head = {
    CancelWithdrawal: [v.requestId, v.nonce, v.keyEpoch, v.deadline],
    ChangeRecovery: [v.recoveryAddress, v.nonce, v.keyEpoch, v.deadline],
    Evacuate: [v.recoveryAddress, v.keyEpoch, v.deadline],
    AddTrusted: [v.trusted, v.nonce, v.keyEpoch, v.deadline],
    RemoveTrusted: [v.trusted, v.nonce, v.keyEpoch, v.deadline],
  }[b.action] ?? [v];
  const args = [...head, b.ec, b.pq];
  await fn.staticCall(...args);
  return { method: methods[b.action], args };
}
async function submitBundle(b: SignedBundle, a: Info) {
  const { method, args } = await prepare(b, a);
  await needGas();
  return receipt(
    await (a.c.connect(signer()) as Contract).getFunction(method)(...args),
  );
}

/* ───────────── Local records ───────────── */

type Req = {
  id: string;
  recipient: string;
  amount: string;
  executeAfter: number;
  expiresAt: number;
};
type Item = {
  kind:
    | "in"
    | "out"
    | "queued"
    | "executed"
    | "cancelled"
    | "evacuated"
    | "recovery";
  amount?: string;
  who?: string;
  tx: string;
  block: number;
  index: number;
  time?: number;
};
const local = {
  get<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "") as T;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};
const reqKey = (a: string) => "requests:" + a.toLowerCase();
const actKey = (a: string) => "activity:" + a.toLowerCase();
const scanKey = (a: string) => "scanned:" + a.toLowerCase();

// Arc serves up to 10,000 blocks per log query. Many small queries at once hit
// its rate limit, so read the whole range with one query per source.
const LOOKBACK = 9000;
const transferTopic = eventTopic("Transfer(address,address,uint256)");
/** One scan at a time; overlapping ones would record the same event twice. */
let scans: Promise<void> = Promise.resolve();
const scan = (a: Info) =>
  (scans = scans.catch(() => {}).then(() => scanBlocks(a)));
/** Scan new blocks for this account's events and incoming transfers. */
async function scanBlocks(a: Info) {
  const latest = await rpc.getBlockNumber();
  const fromBlock = Math.max(
    local.get<number>(scanKey(a.addr), 0) + 1,
    latest - LOOKBACK,
    0,
  );
  if (fromBlock > latest) return;
  const range = { fromBlock, toBlock: latest };
  const logs = (
    await Promise.all([
      rpc.getLogs({ ...range, address: a.addr }),
      rpc.getLogs({
        ...range,
        address: "0xfffffffffffffffffffffffffffffffffffffffe",
        topics: [transferTopic, null, zeroPadValue(a.addr, 32)],
      }),
    ])
  ).flat();
  const items = local.get<Item[]>(actKey(a.addr), []);
  const reqs = local.get<Req[]>(reqKey(a.addr), []);
  for (const l of logs) {
    if (items.some((i) => i.tx === l.transactionHash && i.index === l.index))
      continue;
    const base = {
      tx: l.transactionHash,
      block: l.blockNumber,
      index: l.index,
    };
    if (l.address.toLowerCase() !== a.addr.toLowerCase()) {
      items.push({
        ...base,
        kind: "in",
        amount: BigInt(l.data).toString(),
        who: getAddress("0x" + l.topics[1].slice(26)),
      });
      continue;
    }
    const e = a.c.interface.parseLog(l);
    if (!e) continue;
    if (e.name === "NativeTransferred" || e.name === "TrustedTransferred")
      items.push({
        ...base,
        kind: "out",
        amount: e.args.amount.toString(),
        who: e.args.recipient,
      });
    else if (e.name === "WithdrawalQueued") {
      items.push({
        ...base,
        kind: "queued",
        amount: e.args.amount.toString(),
        who: e.args.recipient,
      });
      if (!reqs.some((r) => r.id === e.args.requestId))
        reqs.push({
          id: e.args.requestId,
          recipient: e.args.recipient,
          amount: e.args.amount.toString(),
          executeAfter: Number(e.args.executeAfter),
          expiresAt: Number(e.args.expiresAt),
        });
    } else if (e.name === "WithdrawalExecuted")
      items.push({
        ...base,
        kind: "executed",
        amount: e.args.amount.toString(),
        who: e.args.recipient,
      });
    else if (e.name === "WithdrawalCancelled")
      items.push({ ...base, kind: "cancelled" });
    else if (e.name === "Evacuated")
      items.push({
        ...base,
        kind: "evacuated",
        amount: e.args.amount.toString(),
        who: e.args.recoveryAddress,
      });
    else if (e.name === "RecoveryChanged" || e.name === "RecoveryChangeQueued")
      items.push({
        ...base,
        kind: "recovery",
        who: e.args.recoveryAddress,
      });
  }
  const missing = [
    ...new Set(items.filter((i) => !i.time).map((i) => i.block)),
  ].slice(0, 20);
  const blocks = await Promise.all(missing.map((n) => rpc.getBlock(n)));
  for (const b of blocks)
    for (const i of items) if (b && i.block === b.number) i.time = b.timestamp;
  items.sort((x, y) => y.block - x.block || y.index - x.index);
  local.set(actKey(a.addr), items.slice(0, 100));
  local.set(reqKey(a.addr), reqs);
  local.set(scanKey(a.addr), latest);
}
/** Keep only requests that are still queued on chain. */
async function liveRequests(a: Info) {
  // Newer Vaults list every waiting request on chain, however old.
  if (a.trusted) {
    const [ids, list] = await a.c.pendingRequests();
    const now = Date.now() / 1000;
    return (ids as string[])
      .map((id, i) => ({
        id,
        recipient: list[i].recipient as string,
        amount: list[i].amount.toString(),
        executeAfter: Number(list[i].executeAfter),
        expiresAt: Number(list[i].expiresAt),
      }))
      .filter((r) => r.expiresAt >= now);
  }
  const reqs = local.get<Req[]>(reqKey(a.addr), []);
  const live = (
    await Promise.all(
      reqs.map(async (r) =>
        (await a.c.requests(r.id)).amount > 0n ? r : null,
      ),
    )
  ).filter(Boolean) as Req[];
  local.set(reqKey(a.addr), live);
  return live;
}

/* ───────────── Rendering ───────────── */

const app = $("app");
const WIZARD: Partial<Record<View, number>> = {
  welcome: 1,
  restore: 1,
  fund: 2,
  kind: 3,
  creating: 3,
  backup: 4,
  done: 4,
};
function stepper(view: View) {
  const n = WIZARD[view];
  if (!n || state.newAccount) return "";
  const names = [
    L("Password", "비밀번호"),
    L("Fees", "수수료"),
    L("Account", "계정"),
    L("Backup", "백업"),
  ];
  return `<ol class="stepper" data-step="${n}" aria-label="${L("Wallet setup", "지갑 설정")}">${names
    .map(
      (name, i) =>
        `<li class="${i + 1 < n ? "past" : i + 1 === n ? "now" : ""}"${i + 1 === n ? ' aria-current="step"' : ""}><span aria-hidden="true">${
          i + 1 < n ? icon("check") : i + 1
        }</span><em>${name}</em></li>`,
    )
    .join("")}<i class="stepper-bar"></i></ol>`;
}
const panel = (iconName: IconName, body: string, cls = "") =>
  `<div class="panel ${cls}"><div class="panel-icon">${icon(iconName)}</div>${body}</div>`;

async function savedEntries() {
  const [accounts, keys] = await Promise.all([savedAccounts(), savedKeys()]);
  return [
    ...accounts.map((a) => ({
      id: "account:" + a.account,
      label: a.backup.binding.kind + " · " + short(a.account),
      backup: a.backup,
      downloaded: a.downloaded !== false,
    })),
    ...keys.map((k) => ({
      id: "key:" + k.publicKey,
      label:
        L("Unfinished setup", "설정 중인 지갑") +
        " · " +
        short(k.backup.address),
      backup: k.backup,
      downloaded: k.downloaded !== false,
    })),
  ];
}

const views: Record<View, () => Promise<string> | string> = {
  welcome: () =>
    panel(
      "key",
      `<h1>${L("Create your wallet", "지갑 만들기")}</h1>
      <p class="sub">${L(
        "This password encrypts your two keys. It cannot be reset, so please make sure you remember it.",
        "이 비밀번호로 키 두 개를 암호화합니다. 비밀번호를 잊어버리면 다시 설정할 수 없으니 꼭 기억해 주세요.",
      )}</p>
      <form class="form" data-submit="create">
        <label><span>${L("Password", "비밀번호")}</span><input type="password" id="pw1" autocomplete="new-password" minlength="12" required></label>
        <div class="meter" id="meter" data-level="0"><i></i><i></i><i></i><i></i><em></em></div>
        <label><span>${L("Confirm password", "비밀번호 확인")}</span><input type="password" id="pw2" autocomplete="new-password" required></label>
        <button class="primary lg block" id="createWallet">${L("Create wallet", "지갑 만들기")}</button>
      </form>
      <button class="link" data-action="go" data-view="restore">${L("I have a backup file", "백업 파일이 있어요")}</button>`,
    ),
  restore: () =>
    panel(
      "upload",
      `<h1>${L("Restore your wallet", "지갑 복원")}</h1>
      <p class="sub">${L("Choose your backup file and enter its password.", "백업 파일을 고르고 비밀번호를 입력하세요.")}</p>
      <form class="form" data-submit="restoreFile">
        <label class="drop"><input type="file" id="restoreFile" accept=".json,application/json" required>${icon("file")}<b id="dropName">${L("Choose backup file", "백업 파일 선택")}</b><small>${L("or drop it here", "또는 여기로 끌어다 놓기")}</small></label>
        <label><span>${L("Password", "비밀번호")}</span><input type="password" id="pwRestore" autocomplete="current-password" required></label>
        <button class="primary lg block" id="restoreWallet">${L("Restore", "복원하기")}</button>
      </form>
      <button class="link" data-action="go" data-view="${"back"}">${L("Back", "돌아가기")}</button>`,
    ),
  unlock: async () => {
    const entries = await savedEntries();
    const options = entries
      .map((e) => `<option value="${esc(e.id)}">${esc(e.label)}</option>`)
      .join("");
    return panel(
      "lock",
      `<h1>${L("Unlock wallet", "지갑 열기")}</h1>
      <p class="sub">${L("Enter your password to open the wallet.", "지갑을 열려면 비밀번호를 입력해 주세요.")}</p>
      <form class="form" data-submit="unlock">
        ${
          entries.length > 1
            ? `<label><span>${L("Wallet", "지갑")}</span><select id="unlockWhich">${options}</select></label>`
            : `<input type="hidden" id="unlockWhich" value="${esc(entries[0]?.id ?? "")}"><div class="chip-row"><span class="chip">${esc(entries[0]?.label ?? "")}</span></div>`
        }
        <label><span>${L("Password", "비밀번호")}</span><input type="password" id="pwUnlock" autocomplete="current-password" required autofocus></label>
        <button class="primary lg block" id="unlockWallet">${L("Unlock", "열기")}</button>
      </form>
      <div class="links">
        <button class="link" data-action="go" data-view="restore">${L("Restore from a file", "파일로 복원")}</button>
        <button class="link" data-action="go" data-view="welcome">${L("Create a new wallet", "새 지갑 만들기")}</button>
      </div>`,
    );
  },
  fund: () => {
    const got = (state.gas ?? 0n) > 0n;
    return panel(
      "coin",
      `<h1>${L("Add test USDC for fees", "수수료용 테스트 USDC 받기")}</h1>
      <p class="sub">${L(
        "Arc charges network fees in USDC. Send free test USDC to your fee address from the Circle faucet: choose Arc Testnet and paste this address.",
        "Arc는 네트워크 수수료를 USDC로 받습니다. Circle faucet에서 Arc Testnet을 고르고 아래 주소를 붙여 넣어 무료 테스트 USDC를 받으세요.",
      )}</p>
      <div class="address-box">
        <span class="mono" id="feeAddress">${state.me.address}</span>
        <button class="icon copy" data-copy="${state.me.address}" aria-label="${L("Copy", "복사")}">${icon("copy")}${icon("check", "done")}</button>
      </div>
      <a class="button lg block" href="${FAUCET}" target="_blank" rel="noreferrer">${L("Open Circle faucet", "Circle faucet 열기")} ${icon("ext")}</a>
      <div class="waiting ${got ? "ok" : ""}" id="fundStatus">
        ${
          got
            ? `${icon("check", "pop")}<span>${L("Received", "받음")} <b>${usdc(state.gas, 2)} USDC</b></span>`
            : `<span class="radar"><i></i></span><span>${L("Waiting for USDC to arrive…", "USDC가 도착하기를 기다리는 중…")}</span>`
        }
      </div>
      <button class="primary lg block" data-action="go" data-view="kind" ${got ? "" : "disabled"}>${L("Continue", "계속")}</button>`,
    );
  },
  kind: () =>
    panel(
      "shield",
      `<h1>${state.newAccount ? L("New smart account", "새 스마트 계정") : L("Choose your smart account", "스마트 계정 고르기")}</h1>
      <p class="sub">${L("Either way, both signatures are checked for every payment. You can create more accounts later.", "어느 쪽을 선택해도 결제할 때마다 두 서명을 확인합니다. 계정은 나중에 더 만들 수 있습니다.")}</p>
      <div class="choices" role="radiogroup" aria-label="${L("Account type", "계정 유형")}">
        <button type="button" class="choice" role="radio" aria-checked="${state.kind === "Wallet"}" data-action="kind" data-kind="Wallet">
          <span class="choice-icon">${icon("bolt")}</span>
          <i class="choice-indicator" aria-hidden="true">${icon("check")}</i>
          <b>Wallet</b>
          <span>${L("Payments are sent right away.", "결제하면 바로 송금됩니다.")}</span>
        </button>
        <button type="button" class="choice" role="radio" aria-checked="${state.kind === "Vault"}" data-action="kind" data-kind="Vault">
          <span class="choice-icon">${icon("clock")}</span>
          <i class="choice-indicator" aria-hidden="true">${icon("check")}</i>
          <b>Vault</b>
          <span>${L("Payments are sent after a waiting period, and you can cancel them until then.", "정해진 시간을 기다린 뒤 송금되며, 그동안 취소할 수 있습니다.")}</span>
        </button>
      </div>
      <div class="vault-options ${state.kind === "Vault" ? "" : "collapsed"}" ${state.kind === "Vault" ? "" : "inert"}>
      <div class="segment" role="radiogroup" aria-label="${L("Delay", "대기 시간")}">
        ${["86400", "259200", "604800", "3600", "custom"]
          .map(
            (d) =>
              `<button type="button" role="radio" aria-checked="${state.delayChoice === d}" data-action="delay" data-delay="${d}">${d === "custom" ? L("Custom", "직접 입력") : delayLabel(d)}</button>`,
          )
          .join("")}
      </div>
      <div class="custom-delay" ${state.delayChoice === "custom" ? "" : "hidden"}>
        <input id="customDelay" class="mono" inputmode="decimal" placeholder="14" value="${esc(state.customDelay)}" aria-label="${L("Waiting period", "대기 시간")}">
        <div class="segment" role="radiogroup" aria-label="${L("Unit", "단위")}">
          ${(["hours", "days"] as const).map((u) => `<button type="button" role="radio" aria-checked="${state.customUnit === u}" data-action="delayUnit" data-unit="${u}">${u === "hours" ? L("hours", "시간") : L("days", "일")}</button>`).join("")}
        </div>
      </div>
      <p class="hint">${L("This is how long you have to notice a withdrawal you did not make and stop it. Anything from 1 hour to 30 days. 1 hour is for trying the app; for real money, choose 24 hours or longer. Adding a trusted address or changing the recovery address takes the same time.", "내가 하지 않은 출금을 알아채고 막을 수 있는 시간입니다. 1시간부터 30일까지 정할 수 있습니다. 1시간은 앱을 시험해 볼 때만 쓰고, 실제 자산에는 24시간 이상을 골라 주세요. 신뢰 주소를 추가하거나 복구 주소를 바꿀 때도 같은 시간이 걸립니다.")}</p>
      <label><span>${L("Recovery address", "복구 주소")}</span><input id="recoveryInput" class="mono" placeholder="0x…" autocomplete="off" value="${esc(state.recoveryInput)}"></label>
      <p class="hint">${L(
        "A second wallet whose keys you keep somewhere else, such as MetaMask or a hardware wallet. If the keys of this account are stolen, that wallet can cancel waiting withdrawals and changes, and move the whole balance to itself at once. It cannot send the money anywhere else. After a move to an ordinary ECDSA address, the money no longer has post-quantum protection.",
        "키를 다른 곳에 보관하는 두 번째 지갑 주소입니다. MetaMask나 하드웨어 지갑을 쓰면 됩니다. 이 계정의 키를 도난당하면 그 지갑으로 대기 중인 출금과 변경을 취소하고, 전액을 그 지갑으로 바로 옮길 수 있습니다. 다른 곳으로 돈을 보낼 수는 없습니다. 일반 ECDSA 주소로 옮긴 뒤에는 양자내성 보호를 받지 못합니다.",
      )}</p>
      </div>
      <button class="primary lg block" id="deploy" data-action="deploy">${L("Create smart account", "스마트 계정 만들기")}</button>
      ${state.newAccount ? `<button class="link" data-action="cancelNew">${L("Cancel", "취소")}</button>` : ""}`,
    ),
  creating: () => {
    const stages = [
      L("Checking your post-quantum key on Arc", "Arc에서 양자내성 키 확인"),
      L("Deploying your account contract", "계정 컨트랙트 배포"),
      L("Verifying the new account", "새 계정 검증"),
    ];
    return panel(
      "loader",
      `<h1>${L("Creating your smart account", "스마트 계정을 만드는 중")}</h1>
      <p class="sub">${L("This takes a few seconds.", "몇 초 정도 걸립니다.")}</p>
      <ol class="progress-list">${stages
        .map(
          (s, i) =>
            `<li class="${i < state.stage ? "done" : i === state.stage ? "active" : ""}"><span class="dot">${icon("check")}</span>${s}</li>`,
        )
        .join("")}</ol>`,
      "busy",
    );
  },
  backup: () =>
    panel(
      "file",
      `<h1>${L("Save your backup", "백업 저장하기")}</h1>
      <p class="sub">${L(
        "This file contains your two keys, encrypted with your password. You will need it to open the wallet again if your browser data is cleared.",
        "이 파일에는 비밀번호로 암호화한 키 두 개가 들어 있습니다. 브라우저 데이터가 지워졌을 때 지갑을 다시 열려면 이 파일이 필요합니다.",
      )}</p>
      <ul class="checklist">
        <li>${icon("check")}${L("Keep another copy on a different device.", "다른 기기에도 하나 더 보관해 두세요.")}</li>
        <li>${icon("check")}${L("You will also need your password to open the file.", "파일을 열 때 비밀번호도 필요합니다.")}</li>
      </ul>
      <button class="primary lg block" data-action="saveBackup">${icon("file")} ${L("Download backup file", "백업 파일 다운로드")}</button>
      <button class="link" data-action="skipBackup">${L("Later", "나중에")}</button>`,
    ),
  done: () =>
    panel(
      "check",
      `<div class="confetti" aria-hidden="true">${"<i></i>".repeat(18)}</div>
      <h1>${L("Wallet created", "지갑을 만들었습니다")}</h1>
      <p class="sub">${L("You can now add USDC to your account and make a payment.", "이제 계정에 USDC를 넣고 결제를 해볼 수 있습니다.")}</p>
      <button class="primary lg block" data-action="toDashboard">${L("Go to wallet", "지갑으로 가기")}</button>`,
      "success",
    ),
  dashboard: () => dashboard(),
};

async function dashboard() {
  const a = state.info;
  const b = state.backup.binding;
  const accounts = await savedAccounts();
  const saved = accounts.find((x) => x.account === b.account);
  const switcher =
    accounts.length > 1
      ? `<select id="switchAccount" class="switch" aria-label="${L("Account", "계정")}">${accounts
          .map(
            (x) =>
              `<option value="${x.account}" ${x.account === b.account ? "selected" : ""}>${x.backup.binding.kind} · ${short(x.account)}</option>`,
          )
          .join("")}</select>`
      : "";
  const kindLabel = a?.isVault
    ? `Vault · ${delayLabel(state.delay ?? 0n)}`
    : "Wallet";
  return `<div class="dash">
    ${
      saved && saved.downloaded === false
        ? `<div class="warn" role="alert">${icon("file")}<p>${L(
            "This account is not backed up. If browser data is cleared, it cannot be recovered.",
            "이 계정은 아직 백업하지 않았습니다. 브라우저 데이터가 지워지면 복구할 수 없습니다.",
          )}</p><button data-action="saveBackup">${L("Download backup", "백업 다운로드")}</button></div>`
        : ""
    }
    <div class="balance-card">
      <div class="balance-art" aria-hidden="true"></div>
      <div class="balance-top">
        <span class="badge">${a?.isVault ? icon("clock") : icon("bolt")}${kindLabel}</span>
        ${switcher}
        <button class="icon ghost-icon" data-action="newAccount" title="${L("New smart account", "새 스마트 계정")}" aria-label="${L("New smart account", "새 스마트 계정")}">${icon("plus")}</button>
      </div>
      <span class="balance-label">${L("Smart account balance", "스마트 계정 잔고")}</span>
      <div class="balance-big"><b id="balanceValue" data-value="${a ? formatEther(a.balance) : "0"}" data-final="${a ? usdc(a.balance) : "—"}">${a ? usdc(a.balance) : "—"}</b><small>USDC</small></div>
      <div class="quick">
        <button class="qa qa-send" data-action="sendSheet">${icon("send")}${L("Send", "보내기")}</button>
        <button class="qa" data-action="receiveSheet">${icon("receive")}${L("Receive", "받기")}</button>
        <button class="qa" data-action="topupSheet">${icon("plus")}${L("Add funds", "충전")}</button>
      </div>
    </div>
    <div class="dash-grid">
      <div class="card fee">
        <div class="row"><h2>${L("Fee balance", "수수료 잔고")}</h2><a class="mini" href="${FAUCET}" target="_blank" rel="noreferrer">${L("Get test USDC", "테스트 USDC 받기")} ${icon("ext")}</a></div>
        <b class="fee-value" id="gasValue">${state.gas != null ? usdc(state.gas, 4) : "—"} <small>USDC</small></b>
        <p>${L("This balance pays network fees. It is held at an ordinary ECDSA address without post-quantum protection, so it is best to keep only a little here.", "네트워크 수수료를 낼 때 사용하는 잔고입니다. 양자내성 보호가 없는 일반 ECDSA 주소이므로 조금만 넣어 두는 것이 좋습니다.")}</p>
        <div class="addr-row"><span>${L("Fee address", "수수료 주소")}</span><button class="addr small" data-copy="${state.me.address}">${short(state.me.address)} ${icon("copy")}${icon("check", "done")}</button></div>
      </div>
      <div class="card" id="requestsCard" ${a?.isVault ? "" : "hidden"}>
        <h2>${L("Pending withdrawals", "대기 중인 출금")}</h2>
        <ul class="requests" id="requests"><li class="skeleton"></li></ul>
      </div>
      ${a?.recovery ? `<div class="card recovery" id="recoveryCard">${recoveryCard(a)}</div>` : ""}
      ${a?.trusted ? `<div class="card trusted" id="trustedCard">${trustedCard(a)}</div>` : ""}
      <div class="card security">
        <h2>${L("Security", "보안")}</h2>
        <ul class="sec-list">
          <li>${icon("shield")}<span>${L("Withdrawals need both ECDSA and SLH-DSA signatures", "출금할 때 ECDSA와 SLH-DSA 서명이 모두 필요합니다")}</span></li>
          <li>${icon("lock")}<span>${L("Locks automatically after 5 minutes without use", "5분 동안 사용하지 않으면 자동으로 잠깁니다")}</span></li>
        </ul>
        <div class="actions">
          <button data-action="saveBackup">${L("Download backup", "백업 다운로드")}</button>
          <button class="ghost" data-action="lock">${L("Lock", "잠그기")}</button>
        </div>
      </div>
    </div>
    <div class="card activity">
      <div class="row"><h2>${L("Activity", "활동")}</h2><a class="mini" href="${EXPLORER}/address/${b.account}" target="_blank" rel="noreferrer">${L("Explorer", "탐색기")} ${icon("ext")}</a></div>
      <ul class="feed" id="feed"><li class="skeleton"></li><li class="skeleton"></li><li class="skeleton"></li></ul>
    </div>
  </div>`;
}

function recoveryCard(a: Info) {
  const r = a.recovery;
  const ready = Date.now() / 1000 >= r.after;
  const when = new Date(r.after * 1000).toLocaleString(
    getLang() === "ko" ? "ko-KR" : "en-US",
    { dateStyle: "medium", timeStyle: "short" },
  );
  return `<h2>${L("Emergency exit", "비상 탈출")}</h2>
    ${
      r.address
        ? `<p>${L("Sends the whole balance to your recovery address without waiting.", "전액을 대기 없이 복구 주소로 보냅니다.")}</p>
    <button class="addr small" data-copy="${r.address}">${short(r.address)} ${icon("copy")}${icon("check", "done")}</button>`
        : `<p>${L("You have not set a recovery address yet. If your keys are stolen, you can only cancel withdrawals one at a time.", "아직 복구 주소가 없습니다. 이 상태에서 키를 도난당하면 출금을 하나씩 취소하는 방법밖에 없습니다.")}</p>`
    }
    ${
      r.next
        ? `<div class="recovery-next" role="alert"><p>${L("Changing to", "변경 예정")} <b class="mono">${short(r.next)}</b><br>${ready ? L("Ready to apply.", "적용할 수 있습니다.") : L("Can be applied from ", "적용 가능: ") + when}</p>
      <p>${L("If you did not request this change, cancel it or use the emergency exit right away.", "직접 요청한 변경이 아니라면 지금 바로 취소하거나 비상 탈출을 해주세요.")}</p>
      <div class="actions"><button class="sm" data-action="applyRecovery" ${ready ? "" : "disabled"}>${L("Apply", "적용")}</button><button class="ghost sm" data-action="cancelRecovery">${L("Cancel change", "변경 취소")}</button></div></div>`
        : ""
    }
    ${
      a.trusted && r.address
        ? `<p class="hint">${L("Whoever holds the recovery wallet can also stop a theft from this page:", "복구 지갑을 가진 사람은 이 페이지에서도 도난을 막을 수 있습니다:")} <a href="#/rescue/${a.addr}">${L("Recovery wallet page", "복구 지갑 페이지")}</a></p>`
        : ""
    }
    <div class="actions">
      ${r.address ? `<button class="danger" data-action="evacuateSheet">${L("Move everything", "전액 옮기기")}</button>` : ""}
      <button class="${r.address ? "ghost" : ""}" data-action="recoverySheet">${r.address ? L("Change", "변경") : L("Set recovery address", "복구 주소 설정")}</button>
    </div>`;
}

const MAX_TRUSTED = 10;
function when(ts: number) {
  return new Date(ts * 1000).toLocaleString(
    getLang() === "ko" ? "ko-KR" : "en-US",
    { dateStyle: "medium", timeStyle: "short" },
  );
}
function trustedCard(a: Info) {
  const now = Date.now() / 1000;
  const rows = a.trusted
    .map(
      (t) => `<li>
        <button class="addr small" data-copy="${t.address}">${short(t.address)} ${icon("copy")}${icon("check", "done")}</button>
        <span class="${t.after <= now ? "ok" : "wait"}">${t.after <= now ? L("Ready", "사용 가능") : L("Usable from ", "사용 가능: ") + when(t.after)}</span>
        <button class="ghost sm" data-action="removeTrusted" data-addr="${t.address}">${L("Remove", "삭제")}</button>
      </li>`,
    )
    .join("");
  const waiting = a.trusted.some((t) => t.after > now);
  return `<h2>${L("Trusted addresses", "신뢰 주소")}</h2>
    <p>${L("Payments to these addresses are sent right away. A new address can be used only after the waiting period, so stolen keys cannot add one and empty the Vault.", "이 주소들로는 기다리지 않고 바로 보냅니다. 새로 추가한 주소는 대기 시간이 지나야 쓸 수 있어서, 키를 훔친 사람이 주소를 추가해 바로 빼 갈 수 없습니다.")}</p>
    ${rows ? `<ul class="trusted-list">${rows}</ul>` : ""}
    ${waiting ? `<p class="note">${icon("clock")}${L("If you did not add an address that is still waiting, remove it now.", "직접 추가하지 않은 주소가 대기 중이라면 지금 삭제해 주세요.")}</p>` : ""}
    ${a.trusted.length < MAX_TRUSTED ? `<div class="actions"><button data-action="trustedSheet">${L("Add address", "주소 추가")}</button></div>` : `<p class="hint">${L("Up to 10 addresses.", "최대 10개까지 등록할 수 있습니다.")}</p>`}`;
}

let rendering = Promise.resolve();
function render() {
  rendering = rendering.then(async () => {
    const view = state.view;
    const html = (stepper(view) || "") + (await views[view]());
    const changed = state.shown !== view;
    app.innerHTML = `<div class="view ${changed && !reduceMotion.matches ? "enter" : ""}" data-view="${view}">${html}</div>`;
    state.shown = view;
    $("lockBtn").hidden = !state.me;
    syncAdvanced();
    afterRender(view);
  });
  return rendering;
}
function afterRender(view: View) {
  const step = app.querySelector<HTMLElement>(".stepper");
  if (step)
    requestAnimationFrame(() =>
      step.style.setProperty(
        "--p",
        String((Number(step.dataset.step) - 1) / 3),
      ),
    );
  if (view === "welcome") {
    const pw = input("pw1");
    pw.oninput = () => {
      const v = pw.value;
      const level =
        v.length === 0
          ? 0
          : v.length < 12
            ? 1
            : Math.min(
                4,
                2 + Number(/[^a-zA-Z]/.test(v)) + Number(v.length >= 16),
              );
      const meter = $("meter");
      meter.dataset.level = String(level);
      meter.querySelector("em").textContent = [
        "",
        L("Too short", "너무 짧음"),
        L("Okay", "보통"),
        L("Good", "좋음"),
        L("Strong", "강함"),
      ][level];
    };
    pw.focus();
  }
  if (view === "restore") {
    const f = input("restoreFile");
    f.onchange = () => {
      $("dropName").textContent = f.files[0]?.name ?? "";
      f.closest(".drop").classList.toggle("has", !!f.files[0]);
    };
  }
  if (view === "unlock") input("pwUnlock").focus();
  if (view === "kind") {
    const r = input("recoveryInput");
    r.oninput = () => (state.recoveryInput = r.value);
    const d = input("customDelay");
    d.oninput = () => (state.customDelay = d.value);
  }
  if (view === "done") burst();
  if (view === "dashboard") {
    const sw = document.getElementById("switchAccount") as HTMLSelectElement;
    if (sw) sw.onchange = () => switchAccount(sw.value);
    countUp($("balanceValue"));
    if (state.info?.recovery) recoveryHtml = recoveryCard(state.info);
    loadFeed();
  }
}
function countUp(el: HTMLElement, from = 0) {
  const to = Number(el.dataset.value);
  if (!isFinite(to) || reduceMotion.matches || to === from) return;
  const start = performance.now(),
    dur = 900;
  const decimals = el.textContent.split(".")[1]?.length ?? 2;
  const tick = (now: number) => {
    const p = Math.min(1, (now - start) / dur),
      e = 1 - Math.pow(1 - p, 3);
    el.textContent = (from + (to - from) * e).toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    if (p < 1) requestAnimationFrame(tick);
    else if (el.dataset.final) el.textContent = el.dataset.final;
  };
  requestAnimationFrame(tick);
}
function burst() {
  if (reduceMotion.matches) return;
  app.querySelectorAll<HTMLElement>(".confetti i").forEach((i, n) => {
    const angle = (n / 18) * Math.PI * 2;
    i.style.setProperty(
      "--x",
      Math.cos(angle) * (80 + Math.random() * 60) + "px",
    );
    i.style.setProperty(
      "--y",
      Math.sin(angle) * (60 + Math.random() * 50) - 30 + "px",
    );
    i.style.setProperty("--r", Math.random() * 360 + "deg");
    i.style.setProperty("--d", Math.random() * 0.15 + "s");
  });
}

/** Pick the right screen for the current state. */
async function decide(prefer?: View) {
  if (!state.me) {
    const any = (await savedEntries()).length > 0;
    state.view =
      prefer === "restore" || prefer === "welcome"
        ? prefer
        : any
          ? "unlock"
          : state.view === "restore"
            ? "restore"
            : "welcome";
  } else if (!state.backup.binding || state.newAccount) {
    if (prefer) state.view = prefer;
    else if (!["kind", "creating"].includes(state.view)) {
      state.gas = await rpc.getBalance(state.me.address).catch(() => 0n);
      state.view = state.gas > 0n || state.newAccount ? "kind" : "fund";
    }
  } else state.view = prefer ?? "dashboard";
  if (state.view === "dashboard") await refreshAccount().catch(() => {});
  await render();
}
let refreshStarted = 0,
  refreshApplied = 0;
async function refreshAccount() {
  const b = state.backup.binding;
  const turn = ++refreshStarted;
  const [info, gas] = await Promise.all([
    account(b.account),
    rpc.getBalance(state.me.address),
  ]);
  // A slow poll must not overwrite a newer read or another account.
  if (turn < refreshApplied || state.backup?.binding?.account !== b.account)
    return;
  refreshApplied = turn;
  state.info = info;
  state.gas = gas;
  if (info.isVault && state.delay == null)
    state.delay = await info.c.withdrawalDelay();
}

/* ───────────── Dashboard live data ───────────── */

/**
 * Update a list in place. Rows are matched by key, so a periodic refresh only
 * touches what changed and only rows that are really new animate in.
 */
function patchList(list: HTMLElement, rows: { key: string; html: string }[]) {
  const first = !list.dataset.filled;
  const animate = !first || !!list.closest(".view.enter");
  list.dataset.filled = "true";
  const old = new Map<string, HTMLElement>();
  for (const el of [...list.children] as HTMLElement[]) {
    const key = el.dataset.key;
    if (key && rows.some((r) => r.key === key)) old.set(key, el);
    else el.remove();
  }
  rows.forEach(({ key, html }, n) => {
    const found = old.get(key);
    if (found && rowHtml.get(found) === html) return;
    const box = document.createElement("template");
    box.innerHTML = html.trim();
    const next = box.content.firstElementChild as HTMLElement;
    if (found) {
      found.innerHTML = next.innerHTML;
      rowHtml.set(found, html);
      return;
    }
    next.dataset.key = key;
    if (animate) next.classList.add("fresh");
    if (first) next.dataset.n = String(Math.min(n, 10));
    rowHtml.set(next, html);
    list.insertBefore(next, list.children[n] ?? null);
  });
}
const rowHtml = new WeakMap<HTMLElement, string>();

async function loadFeed() {
  const a = state.info;
  if (!a) return;
  try {
    await scan(a);
  } catch {
    /* keep what we have */
  }
  if (state.view !== "dashboard" || state.info !== a) return;
  const items = local.get<Item[]>(actKey(a.addr), []);
  const feed = document.getElementById("feed");
  if (feed) {
    const label = (i: Item) =>
      ({
        in: L("Received", "받음"),
        out: L("Sent", "보냄"),
        queued: L("Withdrawal requested", "출금 요청"),
        executed: L("Withdrawal sent", "출금 완료"),
        cancelled: L("Withdrawal cancelled", "출금 취소"),
        evacuated: L("Moved to recovery address", "복구 주소로 이동"),
        recovery: L("Recovery address change", "복구 주소 변경"),
      })[i.kind];
    const seen = new Map<string, number>();
    const rows = items.slice(0, 30).map((i) => {
      const base = [i.kind, i.tx, i.who, i.amount].join(":");
      const copy = seen.get(base) ?? 0;
      seen.set(base, copy + 1);
      return {
        key: base + ":" + copy,
        html: `<li class="feed-item k-${i.kind}">
          <span class="feed-icon">${icon(i.kind === "in" ? "in" : i.kind === "cancelled" ? "x" : i.kind === "queued" ? "clock" : i.kind === "evacuated" || i.kind === "recovery" ? "shield" : "out")}</span>
          <span class="feed-main"><b>${label(i)}</b><small>${i.who ? short(i.who) + " · " : ""}${ago(i.time)}</small></span>
          <span class="feed-amt">${i.amount ? (i.kind === "in" ? "+" : i.kind === "queued" ? "" : "−") + usdc(BigInt(i.amount)) : ""}</span>
          <a class="feed-link" href="${EXPLORER}/tx/${i.tx}" target="_blank" rel="noreferrer" aria-label="${L("View transaction", "거래 보기")}">${icon("ext")}</a>
        </li>`,
      };
    });
    patchList(
      feed,
      rows.length
        ? rows
        : [
            {
              key: "empty",
              html: `<li class="empty">${icon("history")}<span>${L("There is no activity yet.", "아직 거래 내역이 없습니다.")}</span></li>`,
            },
          ],
    );
  }
  if (a.isVault) await renderRequests(a);
}
async function renderRequests(a: Info) {
  const list = document.getElementById("requests");
  if (!list) return;
  const reqs = await liveRequests(a).catch(() =>
    local.get<Req[]>(reqKey(a.addr), []),
  );
  if (!document.body.contains(list)) return;
  patchList(
    list,
    reqs.length
      ? reqs.map((r) => ({
          key: r.id,
          html: `<li class="req" data-id="${r.id}" data-after="${r.executeAfter}" data-expires="${r.expiresAt}">
        <div class="req-main"><b>${usdc(BigInt(r.amount))} USDC</b><small>→ ${short(r.recipient)}</small></div>
        <div class="req-time"><span class="ring"><i></i></span><em></em></div>
        <div class="req-actions">
          <button class="primary sm" data-action="executeReq" data-id="${r.id}">${L("Send now", "지금 보내기")}</button>
          <button class="ghost sm" data-action="cancelReq" data-id="${r.id}">${L("Cancel", "취소")}</button>
        </div>
      </li>`,
        }))
      : [
          {
            key: "empty",
            html: `<li class="empty">${icon("check")}<span>${L("Nothing waiting.", "대기 중인 출금이 없습니다.")}</span></li>`,
          },
        ],
  );
  tickRequests();
}
function tickRequests() {
  const now = Date.now() / 1000;
  document.querySelectorAll<HTMLElement>(".req").forEach((el) => {
    const after = Number(el.dataset.after),
      expires = Number(el.dataset.expires);
    const ready = now >= after && now <= expires;
    const expired = now > expires;
    el.classList.toggle("ready", ready);
    el.classList.toggle("expired", expired);
    el.querySelector("em").textContent = expired
      ? L("Expired", "만료됨")
      : ready
        ? L("Ready to send", "보낼 수 있음")
        : L("Ready in ", "남은 시간 ") + duration(after - now);
    const total = Math.max(1, Number(state.delay ?? 1n));
    el.style.setProperty(
      "--p",
      String(ready ? 1 : Math.max(0, 1 - (after - now) / total)),
    );
    const exec = el.querySelector<HTMLButtonElement>(
      '[data-action="executeReq"]',
    );
    exec.disabled = !ready;
  });
}
let recoveryHtml = "";
setInterval(tickRequests, 1000);
let polling = false;
setInterval(async () => {
  // Never stack polls: a slow network would only get slower.
  if (polling || document.hidden || !state.me) return;
  polling = true;
  try {
    if (state.view === "fund") {
      const gas = await rpc.getBalance(state.me.address);
      if (gas > 0n && (state.gas ?? 0n) === 0n) {
        state.gas = gas;
        await render();
        setTimeout(() => {
          if (state.view === "fund") go("kind");
        }, 1400);
      }
    } else if (state.view === "dashboard" && state.info) {
      const before = state.info.balance;
      await refreshAccount();
      const el = document.getElementById("balanceValue");
      if (el && state.info.balance !== before) {
        el.dataset.value = formatEther(state.info.balance);
        el.dataset.final = usdc(state.info.balance);
        countUp(el, Number(formatEther(before)));
        el.closest(".balance-card")?.classList.add("flash");
        setTimeout(
          () => el.closest(".balance-card")?.classList.remove("flash"),
          900,
        );
      }
      const g = document.getElementById("gasValue");
      if (g) g.innerHTML = `${usdc(state.gas, 4)} <small>USDC</small>`;
      const card = document.getElementById("recoveryCard");
      if (
        card &&
        state.info.recovery &&
        !card.querySelector("[data-loading]")
      ) {
        const html = recoveryCard(state.info);
        if (recoveryHtml !== html) card.innerHTML = recoveryHtml = html;
      }
      await loadFeed();
    }
  } catch {
    /* network hiccup: try again next tick */
  } finally {
    polling = false;
  }
}, 4000);

/* ───────────── CCTP deposits ───────────── */

/** A short reason for one network's row in the transfer list. */
const friendly = (e: {
  code?: string;
  reason?: string;
  shortMessage?: string;
  message?: string;
}) =>
  e.code === "ACTION_REJECTED"
    ? L("Cancelled in wallet", "지갑에서 취소함")
    : t(
        REVERTS[e.reason] ??
          e.shortMessage ??
          e.reason ??
          e.message ??
          String(e),
      );
/** The browser wallet and what it holds on each source network. */
const bridge: {
  owner?: string;
  rows?: Awaited<ReturnType<typeof cctp.balances>>;
  /** Networks where the relayer can pay gas. */
  relay?: Set<number>;
} = {};
async function relayQuote(): Promise<Set<number>> {
  try {
    const r = await fetch(RELAYER_URL + "/quote", {
      signal: AbortSignal.timeout(8000),
    });
    const q: { relay: string; chains: { chainId: number; ready: boolean }[] } =
      await r.json();
    if (q.relay !== RELAY_ADDRESS) return new Set();
    return new Set(q.chains.filter((c) => c.ready).map((c) => c.chainId));
  } catch {
    return new Set();
  }
}
function bridgePending() {
  return cctp
    .loadPending()
    .filter((p) => p.recipient.toLowerCase() === state.info.addr.toLowerCase())
    .map((p) => {
      const src = cctp.SOURCES.find((s) => s.id === p.source);
      return `<div class="bridge-pending"><span>${formatUnits(BigInt(p.amount), 6)} USDC · ${src?.name ?? p.source}</span><button type="button" class="mini-btn" data-action="bridgeFinish" data-tx="${p.tx}">${L("Finish", "마저 받기")}</button></div>`;
    })
    .join("");
}
function bridgeRow(r: NonNullable<typeof bridge.rows>[number]) {
  const relayed = bridge.relay?.has(r.src.chainId),
    has = r.usdc !== null && r.usdc > (relayed ? RELAY_FEE : 0n),
    noGas = has && r.gas === 0n && !relayed;
  const amount =
    r.usdc === null
      ? L("Could not read", "읽지 못함")
      : `${Number(formatUnits(r.usdc, 6)).toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC`;
  return `<label data-src="${r.src.id}"><input type="checkbox" name="bridgeFrom" value="${r.src.id}"${has && !noGas ? " checked" : ""}${has && !noGas ? "" : " disabled"}><span>${r.src.name}</span><small>${amount}${noGas ? ` · ${L(`no ${r.src.native} for gas`, `가스용 ${r.src.native} 없음`)}` : ""}</small><em></em></label>`;
}
function bridgeSheet() {
  const waiting = bridgePending();
  const body = !bridge.rows
    ? `<button class="primary lg block" data-action="bridgeConnect">${L("Connect browser wallet", "브라우저 지갑 연결")}</button>`
    : `<form class="form" data-submit="bridge">
      <div class="field"><span>${L(`Balances of ${short(bridge.owner)}`, `${short(bridge.owner)}의 잔액`)}</span><div id="bridgeFrom" class="picker">${bridge.rows.map(bridgeRow).join("")}</div></div>
      <p class="hint">${
        bridge.relay?.size
          ? L(
              `The whole USDC balance of each selected network is moved, one network after another. You sign once per network and need no gas there: the relayer pays it and takes ${formatUnits(RELAY_FEE, 6)} USDC per network. Circle adds a small fast-transfer fee, usually under 0.01%.`,
              `고른 네트워크의 USDC를 전부, 한 네트워크씩 차례로 옮깁니다. 네트워크마다 서명 한 번이면 되고 그 네트워크의 가스는 필요 없습니다. 가스는 릴레이어가 내고, 네트워크마다 ${formatUnits(RELAY_FEE, 6)} USDC를 수수료로 뗍니다. 빠른 전송에는 Circle 수수료도 조금 붙습니다(보통 0.01% 미만).`,
            )
          : L(
              "The whole USDC balance of each selected network is moved, one network after another. Your browser wallet asks you to approve and confirm on each network, and you need a little gas there. Circle takes a small fee for fast transfers, usually under 0.01%.",
              "고른 네트워크의 USDC를 전부, 한 네트워크씩 차례로 옮깁니다. 네트워크마다 브라우저 지갑에서 승인과 전송 확인을 해야 하고, 그 네트워크의 가스가 조금 필요합니다. 빠른 전송에는 Circle 수수료가 조금 붙습니다(보통 0.01% 미만).",
            )
      } ${L("Arc's fee for receiving comes from your fee balance.", "Arc에서 받을 때 드는 수수료는 수수료 잔고에서 나갑니다.")}</p>
      <p class="hint" id="bridgeStatus" aria-live="polite"></p>
      <button class="primary lg block">${L("Move selected to this account", "고른 네트워크에서 모두 가져오기")}</button>
      <button type="button" class="block" data-action="bridgeConnect">${L("Read balances again", "잔액 다시 읽기")}</button>
    </form>`;
  openSheet(
    L("Bring USDC from other networks", "다른 네트워크에서 USDC 가져오기"),
    `<p class="sub">${L("Moves test USDC held by your browser wallet (such as MetaMask) on other networks into this account with Circle CCTP.", "MetaMask 같은 브라우저 지갑이 다른 네트워크에 가진 테스트 USDC를 Circle CCTP로 이 계정에 옮깁니다.")}</p>
    ${waiting ? `<p class="hint">${L("Transfers still to be received", "아직 받지 않은 전송")}</p>${waiting}` : ""}
    ${body}
    <a class="button block" href="${FAUCET}" target="_blank" rel="noreferrer">${L("Get test USDC on other networks", "다른 네트워크의 테스트 USDC 받기")} ${icon("ext")}</a>`,
  );
}
async function bridgeConnect() {
  toast(L("Reading balances…", "잔액을 읽는 중…"), "busy");
  bridge.owner = getAddress(await browserAccount());
  [bridge.rows, bridge.relay] = await Promise.all([
    cctp.balances(bridge.owner),
    relayQuote(),
  ]);
  bridgeSheet();
  return "";
}
async function bridgeRun() {
  const ids = [
    ...document.querySelectorAll<HTMLInputElement>("#bridgeFrom input:checked"),
  ].map((i) => i.value);
  if (!ids.length) throw Error("Choose at least one network");
  await needGas();
  const recipient = state.info.addr;
  const mark = (id: string, text: string, kind = "") => {
    const em = document.querySelector<HTMLElement>(
      `#bridgeFrom [data-src="${id}"] em`,
    );
    if (em) {
      em.textContent = text;
      em.dataset.kind = kind;
    }
  };
  const status = (text: string) => {
    const el = document.getElementById("bridgeStatus");
    if (el) el.textContent = text;
    toast(text, "busy");
  };
  document
    .querySelectorAll<HTMLInputElement>("#bridgeFrom input")
    .forEach((i) => (i.disabled = true));
  ids.forEach((id) => mark(id, L("Queued", "대기")));
  // 1. Burn on every network first: each needs the user at the wallet.
  const sent: { id: string; tx: string }[] = [];
  for (const id of ids) {
    const src = cctp.SOURCES.find((s) => s.id === id);
    mark(id, L("Confirm in wallet", "지갑에서 확인"), "busy");
    try {
      status(L(`Switching to ${src.name}…`, `${src.name}(으)로 전환하는 중…`));
      const s = await cctp.connect(src);
      const amount = await cctp.usdcBalance(src, s);
      if (amount === 0n) throw Error("No USDC on this network");
      if (bridge.relay?.has(src.chainId)) {
        if (amount <= RELAY_FEE)
          throw Error("Not enough USDC to cover the relayer fee");
        status(
          L(
            `Sign the ${src.name} transfer in your browser wallet…`,
            `브라우저 지갑에서 ${src.name} 전송에 서명해 주세요…`,
          ),
        );
        const order = await relayOrder({
          signer: s,
          chainId: src.chainId,
          usdc: src.usdc,
          usdcName: await cctp.usdcName(src, s),
          relay: RELAY_ADDRESS,
          value: amount,
          recipient,
          relayFee: RELAY_FEE,
          maxFee: await cctp.fastFee(src, amount - RELAY_FEE),
          salt: hexlify(randomBytes(32)),
          validBefore: BigInt(Math.floor(Date.now() / 1000) + 3600),
        });
        mark(id, L("Relaying", "릴레이어가 전송 중"), "busy");
        const res = await fetch(RELAYER_URL + "/relay", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: `{"chainId":${src.chainId},"order":${orderJson(order)}}`,
        });
        const out: { tx?: string; error?: string } = await res.json();
        if (!res.ok || !out.tx) throw Error(out.error ?? "The relayer failed");
        cctp.savePending([
          ...cctp.loadPending(),
          {
            source: id,
            tx: out.tx,
            amount: (amount - RELAY_FEE).toString(),
            recipient,
            at: Date.now(),
          },
        ]);
        sent.push({ id, tx: out.tx });
        mark(id, L("Sent", "보냄"), "busy");
        continue;
      }
      const maxFee = await cctp.fastFee(src, amount);
      status(
        L(
          `Approve USDC on ${src.name} in your browser wallet…`,
          `브라우저 지갑에서 ${src.name}의 USDC 사용을 승인해 주세요…`,
        ),
      );
      await cctp.approveIfNeeded(src, s, amount);
      status(
        L(
          `Confirm the transfer on ${src.name} in your browser wallet…`,
          `브라우저 지갑에서 ${src.name} 전송을 확인해 주세요…`,
        ),
      );
      const tx = await cctp.burn(src, s, amount, maxFee, recipient);
      cctp.savePending([
        ...cctp.loadPending(),
        {
          source: id,
          tx,
          amount: amount.toString(),
          recipient,
          at: Date.now(),
        },
      ]);
      sent.push({ id, tx });
      mark(id, L("Sent", "보냄"), "busy");
    } catch (e) {
      mark(id, friendly(e), "error");
    }
  }
  // 2. Receive each one on Arc as Circle confirms it.
  let received = 0;
  for (const { id, tx } of sent) {
    mark(id, L("Waiting for Circle", "Circle 확인 대기"), "busy");
    try {
      await receiveBridge(tx, status);
      received++;
      mark(id, L("Received", "받음"), "ok");
    } catch (e) {
      mark(id, friendly(e), "error");
    }
  }
  await refreshAccount();
  await render();
  const el = document.getElementById("bridgeStatus");
  if (el) el.textContent = "";
  if (received === ids.length) {
    bridge.rows = await cctp.balances(bridge.owner).catch(() => bridge.rows);
    return L(
      `USDC arrived from ${received} network${received > 1 ? "s" : ""}.`,
      `${received}개 네트워크에서 USDC를 받았습니다.`,
    );
  }
  throw Error(
    L(
      `${received} of ${ids.length} networks finished. Check the list for the rest.`,
      `${ids.length}개 중 ${received}개 네트워크를 마쳤습니다. 나머지는 목록에서 확인해 주세요.`,
    ),
  );
}
/** Waits for Circle's attestation, then mints on Arc. */
async function receiveBridge(tx: string, status: (t: string) => void) {
  const p = cctp.loadPending().find((x) => x.tx === tx);
  if (!p) throw Error("Transfer not found");
  const src = cctp.SOURCES.find((s) => s.id === p.source);
  status(
    L(
      `Waiting for Circle to confirm the ${src.name} transfer…`,
      `Circle이 ${src.name} 전송을 확인하기를 기다리는 중…`,
    ),
  );
  const until = Date.now() + 30 * 60_000;
  let m: Awaited<ReturnType<typeof cctp.attestation>> = null;
  while (!(m = await cctp.attestation(src, tx).catch(() => null))) {
    if (Date.now() > until)
      throw Error(
        "Circle has not confirmed the transfer yet. Try Finish later.",
      );
    await new Promise((r) => setTimeout(r, 3000));
  }
  await needGas();
  status(
    L(
      `Receiving ${src.name} USDC on Arc…`,
      `Arc에서 ${src.name} USDC를 받는 중…`,
    ),
  );
  await cctp.mint(signer(), m.message, m.attestation);
  cctp.dropPending(tx);
}
async function finishBridge(tx: string, status: (t: string) => void) {
  await receiveBridge(tx, status);
  await refreshAccount();
  await render();
  closeSheet();
  return "USDC arrived from the other network.";
}

/* ───────────── Recovery wallet page ───────────── */

const ARC_CHAIN = {
  chainId: CHAIN,
  name: "Arc Testnet",
  rpc: RPC,
  explorer: EXPLORER,
  native: "USDC",
};
const rescue: { vault?: string; signer?: Signer; me?: string } = {};
function openRescue(vault?: string) {
  if (vault && isAddress(vault)) rescue.vault = getAddress(vault);
  if (rescue.signer && rescue.vault) return renderRescue();
  $("rescueApp").innerHTML =
    `<form class="card form rescue-form" data-submit="rescueConnect">
    <label><span>${L("Vault address", "Vault 주소")}</span><input id="rescueVault" class="mono" placeholder="0x…" autocomplete="off" required value="${esc(rescue.vault ?? "")}"></label>
    <button class="primary lg block">${L("Connect recovery wallet", "복구 지갑 연결")}</button>
    <p class="hint">${L("Connects a browser wallet such as MetaMask and switches it to Arc Testnet.", "MetaMask 같은 브라우저 지갑을 연결하고 Arc 테스트넷으로 바꿉니다.")}</p>
  </form>`;
}
async function renderRescue() {
  const a = await account(rescue.vault);
  if (!a.isVault || !a.trusted)
    throw Error(
      "This Vault was made before recovery wallets could act. Use the emergency exit in the Vault's own app.",
    );
  if (a.recovery.address !== rescue.me)
    throw Error("This wallet is not the recovery address of this Vault.");
  const reqs = await liveRequests(a);
  const now = Date.now() / 1000;
  const waiting = a.trusted.filter((t) => t.after > now);
  const rows = (items: string[]) =>
    items.length
      ? `<ul class="trusted-list">${items.join("")}</ul>`
      : `<p class="hint">${L("Nothing waiting.", "대기 중인 것이 없습니다.")}</p>`;
  $("rescueApp").innerHTML = `<div class="rescue-grid">
    <div class="card">
      <h2>${L("Vault", "Vault")} <span class="mono">${short(a.addr)}</span></h2>
      <div class="balance-big"><b>${usdc(a.balance)}</b><small>USDC</small></div>
      <p>${L("Recovery wallet", "복구 지갑")}: <span class="mono">${short(rescue.me)}</span></p>
      <button class="danger lg block" data-action="rescueEvacuate" ${a.balance ? "" : "disabled"}>${L("Move everything to this wallet", "전액을 이 지갑으로 옮기기")}</button>
    </div>
    <div class="card">
      <h2>${L("Waiting withdrawals", "대기 중인 출금")}</h2>
      ${rows(reqs.map((r) => `<li><span>${usdc(BigInt(r.amount))} USDC → <span class="mono">${short(r.recipient)}</span></span><span class="wait">${r.executeAfter > now ? L("Sends from ", "출금 가능: ") + when(r.executeAfter) : L("Can be sent now", "지금 출금 가능")}</span><button class="ghost sm" data-action="rescueCancel" data-id="${r.id}">${L("Cancel", "취소")}</button></li>`))}
      <h2>${L("Recovery address change", "복구 주소 변경")}</h2>
      ${rows(a.recovery.next ? [`<li><span class="mono">${short(a.recovery.next)}</span><span class="wait">${L("Applies from ", "적용 가능: ") + when(a.recovery.after)}</span><button class="ghost sm" data-action="rescueCancelChange">${L("Cancel", "취소")}</button></li>`] : [])}
      <h2>${L("Trusted addresses not yet usable", "아직 대기 중인 신뢰 주소")}</h2>
      ${rows(waiting.map((t) => `<li><span class="mono">${short(t.address)}</span><span class="wait">${L("Usable from ", "사용 가능: ") + when(t.after)}</span><button class="ghost sm" data-action="rescueRemoveTrusted" data-addr="${t.address}">${L("Remove", "삭제")}</button></li>`))}
    </div>
  </div>`;
}
/** Sends a recovery-only call from the connected browser wallet. */
async function rescueCall(method: string, ...args: unknown[]) {
  const c = new Contract(rescue.vault, vault.abi, rescue.signer);
  const fn = c.getFunction(method);
  await fn.staticCall(...args);
  await receipt(await fn(...args));
  await renderRescue();
}

/* ───────────── Sheets ───────────── */

const sheet = $("sheet");
function openSheet(title: string, body: string) {
  $("sheetTitle").textContent = title;
  $("sheetBody").innerHTML = body;
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add("open"));
  sheet.querySelector<HTMLElement>("input, button.primary")?.focus();
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.classList.remove("open");
  setTimeout(() => (sheet.hidden = true), reduceMotion.matches ? 0 : 220);
}
sheet.addEventListener("click", (e) => {
  if ((e.target as Element).closest("[data-close]")) closeSheet();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
});
function sendForm() {
  const a = state.info;
  return `<form class="form" data-submit="review">
    <label><span>${L("To", "받는 주소")}</span><input id="sendTo" class="mono" placeholder="0x…" autocomplete="off" required></label>
    <label><span>${L("Amount", "금액")}</span><div class="amount"><input id="sendAmount" class="mono" inputmode="decimal" placeholder="0.00" required><span>USDC</span><button type="button" class="mini-btn" data-action="max">${L("Max", "전액")}</button></div></label>
    <p class="hint">${L("Available", "보낼 수 있는 금액")}: ${usdc(a.balance, 6)} USDC</p>
    ${a.isVault && state.delay ? `<p class="note">${icon("clock")}${L("Vault: the payment waits ", "Vault: 결제가 ")}${delayLabel(state.delay ?? 0n)}${L(" before it can be sent. You can cancel until then.", " 동안 대기한 뒤 보낼 수 있습니다. 그 전에 취소할 수 있습니다.")}</p>` : ""}
    <button class="primary lg block">${L("Review", "확인")}</button>
  </form>`;
}
function readAmount(id: string) {
  const v = input(id).value.trim();
  if (!v) throw Error("Enter an amount.");
  const wei = parseEther(v);
  if (wei <= 0n) throw Error("Enter an amount.");
  return wei;
}
/** The contract refuses payments to the zero address or to itself. */
function readRecipient(text: string, from: string) {
  if (!isAddress(text.trim())) throw Error("Enter a valid address.");
  const to = getAddress(text.trim());
  if (to === ZeroAddress) throw Error("Enter a valid address.");
  if (to === getAddress(from))
    throw Error(
      "This is the account you are sending from. Enter a different address.",
    );
  return to;
}
/** The chosen waiting period in seconds, within what the contract accepts. */
function readDelay() {
  if (state.delayChoice !== "custom") return BigInt(state.delayChoice);
  const n = Number(state.customDelay.trim());
  const sec = Math.round(n * (state.customUnit === "days" ? 86400 : 3600));
  if (
    !state.customDelay.trim() ||
    !Number.isFinite(n) ||
    sec < 3600 ||
    sec > 30 * 86400
  )
    throw Error("Choose a waiting period from 1 hour to 30 days.");
  return BigInt(sec);
}
/** A recovery address must not depend on the keys it is meant to replace. */
async function readRecovery(text: string) {
  if (!text.trim()) throw Error("Enter a recovery address.");
  if (!isAddress(text.trim())) throw Error("Enter a valid address.");
  const addr = getAddress(text.trim());
  if (addr === ZeroAddress) throw Error("Enter a valid address.");
  const own = (await savedAccounts()).some(
    (x) =>
      getAddress(x.account) === addr &&
      x.backup.publicKey === state.me.publicKey,
  );
  if (addr === state.me.address || own)
    throw Error("Choose an address that uses different keys.");
  return addr;
}
let draft: { to: string; amount: bigint; trusted: boolean } | undefined;
/** Whether a Vault can pay this address right away. */
const trustedNow = (to: string) =>
  Boolean(
    state.info.trusted?.some(
      (t) => t.address === to && t.after <= Date.now() / 1000,
    ),
  );

/* ───────────── Actions ───────────── */

function go(view: View | "back") {
  if (view === "back") {
    state.view = "welcome";
    return decide();
  }
  return decide(view);
}
async function unlockWith(backup: Backup) {
  const pwField =
    document.getElementById("pwUnlock") ?? document.getElementById("pwRestore");
  const password = (pwField as HTMLInputElement)?.value ?? "";
  try {
    const me = await work("restore", { password, backup });
    if (backup.binding) {
      const b = backup.binding;
      if (b.chainId !== CHAIN) throw Error("Wrong backup network");
      const a = await account(b.account);
      if (
        a.key !== me.publicKey ||
        a.owner !== me.address ||
        b.owner !== me.address ||
        (a.isVault ? "Vault" : "Wallet") !== b.kind
      )
        throw Error("Account binding mismatch");
    }
    state.me = me;
    state.backup = backup;
    state.delay = undefined;
  } catch (e) {
    await work("lock");
    throw e;
  } finally {
    if (pwField) (pwField as HTMLInputElement).value = "";
  }
}
async function switchAccount(addr: string) {
  const target = (await savedAccounts()).find((x) => x.account === addr);
  if (!target) return;
  // Accounts made from the same keys share one unlock; others need the password.
  if (
    target.backup.publicKey === state.me?.publicKey &&
    target.backup.address === state.me?.address
  ) {
    state.backup = target.backup;
    state.info = undefined;
    state.delay = undefined;
    await decide("dashboard");
  } else {
    await work("lock");
    lockState();
    const sel = document.getElementById("unlockWhich") as HTMLSelectElement;
    if (sel) sel.value = "account:" + addr;
  }
}
function downloadBackup(backup: Backup) {
  const name = backup.binding
    ? `arq-bunker-${backup.binding.kind.toLowerCase()}-${backup.binding.account.slice(2, 8).toLowerCase()}.json`
    : `arq-bunker-key-${backup.address.slice(2, 8).toLowerCase()}.json`;
  download(name, backup);
}
function download(name: string, obj: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function readFile(el: HTMLInputElement, max: number) {
  const f = el.files?.[0];
  if (!f || f.size > max) throw Error("Choose a valid file.");
  try {
    return JSON.parse(await f.text());
  } catch {
    throw Error("Choose a valid file.");
  }
}

const appActions: Record<
  string,
  (el: HTMLElement) => Promise<string | void> | string | void
> = {
  go: (el) => go(el.dataset.view as View),
  create: async () => {
    const p1 = input("pw1").value,
      p2 = input("pw2").value;
    if (p1.length < 12) throw Error("Use at least 12 characters.");
    if (p1 !== p2) throw Error("Passwords do not match.");
    const backup = await work("create", { password: p1 });
    await storeKey(backup);
    state.me = { publicKey: backup.publicKey, address: backup.address };
    state.backup = backup;
    state.gas = 0n;
    await refreshSaved();
    await decide("fund");
  },
  restoreFile: async () => {
    const backup = (await readFile(input("restoreFile"), 8192)) as Backup;
    await unlockWith(backup);
    if (backup.binding) await storeAccount(backup, true);
    else await storeKey(backup, true);
    await refreshSaved();
    await decide();
    return "Restored and unlocked.";
  },
  unlock: async () => {
    const id = input("unlockWhich").value;
    const entry = (await savedEntries()).find((e) => e.id === id);
    if (!entry) throw Error("Select a saved backup first");
    await unlockWith(entry.backup);
    await decide();
    return "Unlocked.";
  },
  kind: (el) => {
    state.kind = el.dataset.kind as "Wallet" | "Vault";
    app
      .querySelectorAll(".choice")
      .forEach((c) => c.setAttribute("aria-checked", String(c === el)));
    app
      .querySelector(".vault-options")
      .classList.toggle("collapsed", state.kind !== "Vault");
    app
      .querySelector(".vault-options")
      .toggleAttribute("inert", state.kind !== "Vault");
  },
  delay: (el) => {
    state.delayChoice = el.dataset.delay;
    el.parentElement
      .querySelectorAll("button")
      .forEach((c) => c.setAttribute("aria-checked", String(c === el)));
    const custom = app.querySelector<HTMLElement>(".custom-delay");
    custom.hidden = state.delayChoice !== "custom";
    if (!custom.hidden) input("customDelay").focus();
  },
  delayUnit: (el) => {
    state.customUnit = el.dataset.unit as "hours" | "days";
    el.parentElement
      .querySelectorAll("button")
      .forEach((c) => c.setAttribute("aria-checked", String(c === el)));
  },
  deploy: async () => {
    await needGas();
    const s = signer(),
      owner = state.me.address,
      key = state.me.publicKey,
      isVault = state.kind === "Vault",
      delay = isVault ? readDelay() : 0n,
      recovery = isVault
        ? await readRecovery(state.recoveryInput)
        : ZeroAddress;
    const stage = async (n: number) => {
      state.stage = n;
      await render();
    };
    state.view = "creating";
    await stage(0);
    try {
      await probe();
      await stage(1);
      let r, addr: string;
      const factoryAddress = getAddress(
        import.meta.env.VITE_FACTORY_ADDRESS ||
          "0x7E59769AE0d40147b1C88913C1a13544eD64a743",
      );
      const factoryCode = await rpc.getCode(factoryAddress);
      if (factoryCode !== "0x" || import.meta.env.VITE_FACTORY_ADDRESS) {
        if (keccak256(factoryCode) !== factoryArtifact.runtimeHash)
          throw Error("Factory runtime mismatch");
        const factory = new Contract(factoryAddress, factoryArtifact.abi, s);
        r = await receipt(
          await factory.create(owner, key, isVault, delay, recovery),
        );
        const ev = r.logs
          .filter(
            (l) => l.address.toLowerCase() === factoryAddress.toLowerCase(),
          )
          .map((l) => factory.interface.parseLog(l))
          .find((l) => l?.name === "AccountCreated");
        if (!ev) throw Error("Missing creation event");
        addr = ev.args.account;
      } else {
        const artifact = isVault ? vault : wallet;
        const c = await new ContractFactory(
          artifact.abi,
          artifact.bytecode,
          s,
        ).deploy(owner, key, ...(isVault ? [delay, recovery] : []));
        r = await receipt(c.deploymentTransaction());
        addr = await c.getAddress();
      }
      await stage(2);
      const a = await account(addr);
      if (
        a.key !== key ||
        a.owner !== owner ||
        a.isVault !== isVault ||
        (isVault &&
          ((await a.c.withdrawalDelay()) !== delay ||
            (a.recovery?.address ?? ZeroAddress) !== recovery))
      )
        throw Error("Deployment metadata mismatch");
      const backup = await work("bind", {
        binding: {
          chainId: CHAIN,
          account: a.addr,
          owner,
          kind: isVault ? "Vault" : "Wallet",
        },
      });
      await storeAccount(backup);
      await removeKey(backup.publicKey);
      state.backup = backup;
      state.info = a;
      state.delay = isVault ? delay : undefined;
      local.set(scanKey(a.addr), r.blockNumber - 1);
      await refreshSaved();
      await stage(3);
      await new Promise((ok) => setTimeout(ok, 500));
      const wasNew = state.newAccount;
      state.newAccount = false;
      state.recoveryInput = "";
      state.view = wasNew ? "dashboard" : "backup";
      if (wasNew) await decide("dashboard");
      else await render();
      return L("Account created: ", "계정을 만들었습니다: ") + short(a.addr);
    } catch (e) {
      state.view = "kind";
      await render();
      throw e;
    }
  },
  saveBackup: async () => {
    const backup = state.backup;
    if (!backup) throw Error("Open your wallet first.");
    downloadBackup(backup);
    if (backup.binding) await markDownloaded("account", backup.binding.account);
    else await markDownloaded("key", backup.publicKey);
    await refreshSaved();
    if (state.view === "backup") {
      state.view = "done";
      await render();
      return;
    }
    if (state.view === "dashboard") await render();
    return "Backup downloaded. Keep the file and password safe.";
  },
  skipBackup: () => decide("dashboard"),
  toDashboard: () => decide("dashboard"),
  newAccount: () => {
    state.newAccount = true;
    return decide("kind");
  },
  cancelNew: () => {
    state.newAccount = false;
    return decide("dashboard");
  },
  lock: async () => {
    await work("lock");
    lockState();
    return "Locked.";
  },
  sendSheet: () => {
    draft = undefined;
    openSheet(L("Send USDC", "USDC 보내기"), sendForm());
  },
  max: () => {
    input("sendAmount").value = formatEther(state.info.balance);
  },
  review: () => {
    const to = readRecipient(input("sendTo").value, state.info.addr);
    const amount = readAmount("sendAmount");
    if (amount > state.info.balance) throw Error("Not enough balance.");
    draft = { to, amount, trusted: trustedNow(to) };
    const vaultNote = draft.trusted
      ? L("Arrives immediately (trusted address)", "바로 도착 (신뢰 주소)")
      : state.info.isVault
        ? L(
            `Can be sent after ${delayLabel(state.delay ?? 0n)}`,
            `${delayLabel(state.delay ?? 0n)} 뒤 보낼 수 있음`,
          )
        : L("Arrives immediately", "바로 도착");
    $("sheetBody").innerHTML = `<div class="review enter">
      <div class="review-amount"><b>${usdc(amount, 6).replace(/0+$/, "").replace(/\.$/, "")}</b><small>USDC</small></div>
      <dl class="review-list">
        <div><dt>${L("To", "받는 주소")}</dt><dd class="mono">${draft.to}</dd></div>
        <div><dt>${L("From", "보내는 계정")}</dt><dd class="mono">${short(state.info.addr)}</dd></div>
        <div><dt>${L("Timing", "도착")}</dt><dd>${vaultNote}</dd></div>
        <div><dt>${L("Signatures", "서명")}</dt><dd>ECDSA + SLH-DSA</dd></div>
      </dl>
      <button class="primary lg block" id="confirmSend" data-action="confirmSend">${L("Confirm and send", "확인하고 보내기")}</button>
      <button class="link" data-action="sendSheet">${L("Edit", "수정")}</button>
    </div>`;
  },
  confirmSend: async () => {
    if (!draft) return;
    // Payments to a trusted address leave a Vault at once, like a Wallet's.
    const isVault = state.info.isVault && !draft.trusted;
    $("sheetBody").innerHTML = `<div class="sending enter">
      <div class="sig-anim">
        <span class="sig s1"><i>${icon("key")}</i>ECDSA</span>
        <span class="sig-core" aria-hidden="true">${icon("bunker")}</span>
        <span class="sig s2"><i>${icon("key")}</i>SLH-DSA</span>
      </div>
      <p id="sendStage">${L("Signing with both keys…", "두 키로 서명하는 중…")}</p></div>`;
    try {
      const { b, a } = await buildBundle(
        isVault
          ? "QueueWithdrawal"
          : draft.trusted
            ? "TrustedTransfer"
            : "Transfer",
        {
          recipient: draft.to,
          amount: draft.amount.toString(),
        },
      );
      $("sendStage").textContent = L(
        "Submitting to Arc…",
        "Arc에 제출하는 중…",
      );
      const r = await submitBundle(b, a);
      if (isVault) {
        const reqs = local.get<Req[]>(reqKey(a.addr), []);
        const now = (await rpc.getBlock(r.blockNumber)).timestamp;
        reqs.push({
          id: b.digest,
          recipient: draft.to,
          amount: draft.amount.toString(),
          executeAfter: now + Number(state.delay ?? 0n),
          expiresAt: now + Number(state.delay ?? 0n) + 7 * 86400,
        });
        local.set(reqKey(a.addr), reqs);
      }
      $("sheetBody").innerHTML =
        `<div class="result enter">${panel("check", `<h1>${isVault ? L("Withdrawal requested", "출금을 요청했습니다") : L("Sent", "보냈습니다")}</h1><p class="sub">${usdc(draft.amount, 6)} USDC → ${short(draft.to)}</p><a class="mini" href="${EXPLORER}/tx/${r.hash}" target="_blank" rel="noreferrer">${L("View transaction", "거래 보기")} ${icon("ext")}</a>`, "success")}<button class="primary lg block" data-close>${L("Done", "완료")}</button></div>`;
      draft = undefined;
      await refreshAccount();
      await render();
      return isVault ? "Withdrawal queued." : "Sent.";
    } catch (e) {
      $("sheetBody").innerHTML = sendForm();
      input("sendTo").value = draft?.to ?? "";
      input("sendAmount").value = draft ? formatEther(draft.amount) : "";
      throw e;
    }
  },
  receiveSheet: () =>
    openSheet(
      L("Receive USDC", "USDC 받기"),
      `<p class="sub">${L("This is the address of your smart account. Give it to whoever is sending you USDC on Arc Testnet.", "내 스마트 계정의 주소입니다. Arc 테스트넷에서 USDC를 보내 줄 사람에게 알려 주세요.")}</p>
      <div class="address-box big"><span class="mono">${state.info.addr}</span><button class="icon copy" data-copy="${state.info.addr}" aria-label="${L("Copy", "복사")}">${icon("copy")}${icon("check", "done")}</button></div>
      <p class="note">${icon("coin")}${L("Only send USDC on Arc Testnet to this address. To bring USDC from another network, use the button below.", "이 주소로는 Arc 테스트넷의 USDC만 보내세요. 다른 네트워크의 USDC는 아래 버튼으로 가져올 수 있습니다.")}</p>
      <button class="block" data-action="bridgeSheet">${L("Bring USDC from other networks", "다른 네트워크에서 USDC 가져오기")}</button>`,
    ),
  bridgeSheet: async () => bridgeSheet(),
  bridgeConnect: async () => bridgeConnect(),
  bridge: async () => {
    try {
      return await bridgeRun();
    } catch (e) {
      const el = document.getElementById("bridgeStatus");
      if (el) el.textContent = "";
      throw e;
    }
  },
  bridgeFinish: async (el) => {
    const status = (text: string) => toast(text, "busy");
    return finishBridge(el.dataset.tx, status);
  },
  topupSheet: () =>
    openSheet(
      L("Add funds", "충전"),
      `<p class="sub">${L("Moves USDC from your fee balance to the smart account.", "수수료 잔고의 USDC를 스마트 계정으로 옮깁니다.")}</p>
      <form class="form" data-submit="topup">
        <label><span>${L("Amount", "금액")}</span><div class="amount"><input id="topupAmount" class="mono" inputmode="decimal" placeholder="0.00" required><span>USDC</span></div></label>
        <p class="hint">${L("Fee balance", "수수료 잔고")}: ${usdc(state.gas ?? 0n, 6)} USDC · ${L("keep a little for fees", "수수료로 조금 남겨 두세요")}</p>
        <button class="primary lg block" id="topupBtn">${L("Move to account", "계정으로 옮기기")}</button>
      </form>
      <div class="divider"><span>${L("or", "또는")}</span></div>
      <a class="button block" href="${FAUCET}" target="_blank" rel="noreferrer">${L("Get test USDC from the faucet", "faucet에서 테스트 USDC 받기")} ${icon("ext")}</a>`,
    ),
  topup: async () => {
    const amount = readAmount("topupAmount");
    await needGas();
    if (amount >= state.gas) throw Error("Not enough USDC for fees.");
    const s = signer();
    await receipt(
      await s.sendTransaction({ to: state.info.addr, value: amount }),
    );
    await refreshAccount();
    await render();
    closeSheet();
    return "Moved to your account.";
  },
  executeReq: async (el) => {
    const a = await account(current());
    await needGas();
    const c = a.c.connect(signer()) as Contract;
    await c.getFunction("executeWithdrawal").staticCall(el.dataset.id);
    await receipt(await c.getFunction("executeWithdrawal")(el.dataset.id));
    await refreshAccount();
    await render();
    return "Withdrawal executed.";
  },
  cancelReq: async (el) => {
    const { b, a } = await buildBundle("CancelWithdrawal", {
      requestId: el.dataset.id,
    });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    return "Withdrawal cancelled.";
  },
  rescueConnect: async () => {
    const text = input("rescueVault").value.trim();
    if (!isAddress(text)) throw Error("Enter a valid address.");
    rescue.vault = getAddress(text);
    rescue.signer = await connectChain(ARC_CHAIN);
    rescue.me = getAddress(await rescue.signer.getAddress());
    history.replaceState(null, "", "#/rescue/" + rescue.vault);
    try {
      await renderRescue();
    } catch (e) {
      rescue.signer = undefined;
      throw e;
    }
  },
  rescueCancel: async (el) => {
    await rescueCall("recoveryCancelWithdrawal", el.dataset.id);
    return "Withdrawal cancelled.";
  },
  rescueCancelChange: async () => {
    await rescueCall("recoveryCancelChange");
    return "Recovery address change cancelled.";
  },
  rescueRemoveTrusted: async (el) => {
    await rescueCall("recoveryRemoveTrusted", el.dataset.addr);
    return "Trusted address removed.";
  },
  rescueEvacuate: async () => {
    await rescueCall("recoveryEvacuate");
    return "Moved everything to the recovery wallet.";
  },
  trustedSheet: () =>
    openSheet(
      L("Add a trusted address", "신뢰 주소 추가"),
      `<p class="sub">${L("Use this for places you send to often, such as your own exchange deposit address.", "내 거래소 입금 주소처럼 자주 보내는 곳에 쓰세요.")}</p>
      <form class="form" data-submit="addTrusted">
        <label><span>${L("Address", "주소")}</span><input id="newTrusted" class="mono" placeholder="0x…" autocomplete="off" required></label>
        <p class="note">${icon("clock")}${L("It can be used after ", "")}${delayLabel(state.delay)}${L(". Until then, payments to it wait as usual.", " 뒤부터 쓸 수 있습니다. 그때까지는 이 주소로 보내도 평소처럼 대기합니다.")}</p>
        <button class="primary lg block">${L("Sign and add", "서명하고 추가하기")}</button>
      </form>`,
    ),
  addTrusted: async () => {
    const trusted = readRecipient(input("newTrusted").value, state.info.addr);
    if (state.info.trusted.some((t) => t.address === trusted))
      throw Error("This address is already listed.");
    const { b, a } = await buildBundle("AddTrusted", { trusted });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    closeSheet();
    return "Trusted address added.";
  },
  removeTrusted: async (el) => {
    const { b, a } = await buildBundle("RemoveTrusted", {
      trusted: el.dataset.addr,
    });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    return "Trusted address removed.";
  },
  recoverySheet: () =>
    openSheet(
      L("Recovery address", "복구 주소"),
      `<p class="sub">${L(
        "An emergency exit moves the whole balance to this address without waiting. Use an address whose keys you keep somewhere else.",
        "비상 탈출을 하면 대기 시간 없이 전액이 이 주소로 옮겨집니다. 키를 다른 곳에 보관하는 주소를 사용해 주세요.",
      )}</p>
      <form class="form" data-submit="changeRecovery">
        <label><span>${L("New recovery address", "새 복구 주소")}</span><input id="newRecovery" class="mono" placeholder="0x…" autocomplete="off" required></label>
        <p class="note">${icon("clock")}${L("The change can be applied after ", "변경은 ")}${delayLabel(state.delay)}${L(". Until then the current setting stays.", " 뒤에 적용할 수 있습니다. 그때까지는 지금 설정이 유지됩니다.")}</p>
        <button class="primary lg block">${L("Sign and request", "서명하고 요청하기")}</button>
      </form>`,
    ),
  changeRecovery: async () => {
    const recoveryAddress = await readRecovery(input("newRecovery").value);
    if (recoveryAddress === state.info.recovery.address)
      throw Error("This is already the recovery address.");
    const { b, a } = await buildBundle("ChangeRecovery", { recoveryAddress });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    closeSheet();
    return "Recovery address change requested.";
  },
  // Naming the current address cancels the pending change.
  cancelRecovery: async () => {
    const { b, a } = await buildBundle("ChangeRecovery", {
      recoveryAddress: state.info.recovery.address ?? ZeroAddress,
    });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    return "Recovery address change cancelled.";
  },
  applyRecovery: async () => {
    const a = await account(current());
    await needGas();
    const fn = (a.c.connect(signer()) as Contract).getFunction("applyRecovery");
    await fn.staticCall();
    await receipt(await fn());
    await refreshAccount();
    await render();
    return "Recovery address updated.";
  },
  evacuateSheet: () =>
    openSheet(
      L("Move everything", "전액 옮기기"),
      `<div class="review evacuate">
      <div class="review-amount"><b>${usdc(state.info.balance)}</b><small>USDC</small></div>
      <dl class="review-list">
        <div><dt>${L("To", "받는 주소")}</dt><dd class="mono">${state.info.recovery.address}</dd></div>
        <div><dt>${L("Timing", "도착")}</dt><dd>${L("Immediately", "바로 도착")}</dd></div>
      </dl>
      <p class="note">${icon("shield")}${L("If your keys may be stolen, stop using this Vault afterwards and create a new one with new keys.", "키를 도난당했을 수 있다면, 옮긴 뒤 이 Vault를 더 쓰지 말고 새 키로 새로 만드세요.")}</p>
      <button class="danger lg block" id="confirmEvacuate" data-action="evacuate">${L("Move everything now", "지금 전액 옮기기")}</button>
    </div>`,
    ),
  evacuate: async () => {
    if (state.info.balance === 0n) throw Error("Not enough balance.");
    const { b, a } = await buildBundle("Evacuate", {
      recoveryAddress: state.info.recovery.address,
    });
    await submitBundle(b, a);
    await refreshAccount();
    await render();
    closeSheet();
    return "Moved to your recovery address.";
  },
};

/* ───────────── Event wiring ───────────── */

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string, kind: "busy" | "ok" | "error") {
  const box = $("feedback");
  box.textContent = text;
  box.dataset.kind = kind;
  box.dataset.show = "true";
  clearTimeout(toastTimer);
  if (kind !== "busy")
    toastTimer = setTimeout(
      () => (box.dataset.show = "false"),
      kind === "ok" ? 4000 : 9000,
    );
}
$("feedback").onclick = () => ($("feedback").dataset.show = "false");
const hideBusy = () => {
  const box = $("feedback");
  if (box.dataset.kind === "busy") box.dataset.show = "false";
};

/** Contract errors in plain words. */
const REVERTS: Record<string, string> = {
  "Stale intent": "This signature has expired or was already used. Try again.",
  "Invalid authorization": "The contract did not accept the signatures.",
  "Invalid payment": "The contract cannot send to this address.",
  "Transfer failed": "The transfer failed. Check the address and the balance.",
  "Insufficient balance": "Not enough balance.",
  "Invalid recovery": "This address cannot be used as the recovery address.",
  "Unavailable request": "This withdrawal cannot be sent right now.",
  "Unknown request": "This withdrawal was already sent or cancelled.",
  "Unavailable change": "This change cannot be applied yet.",
};
async function runAction(
  name: string,
  el: HTMLElement,
  fn: (el: HTMLElement) => unknown,
) {
  const button = (el
    .closest("form")
    ?.querySelector("button:not([type=button])") ??
    (el.tagName === "BUTTON" ? el : null)) as HTMLButtonElement | null;
  if (button?.dataset.loading) return;
  if (button) {
    button.dataset.loading = "true";
    button.disabled = true;
  }
  try {
    const message = await fn(el);
    if (typeof message === "string" && message) toast(t(message), "ok");
    else hideBusy();
  } catch (e) {
    const msg =
      REVERTS[e.reason] ?? e.shortMessage ?? e.reason ?? e.message ?? String(e);
    toast(t(msg), "error");
    const form = el.closest("form") ?? app.querySelector("form");
    form?.classList.remove("shake");
    void (form as HTMLElement)?.offsetWidth;
    form?.classList.add("shake");
  } finally {
    if (button && document.body.contains(button)) {
      delete button.dataset.loading;
      button.disabled = !available(button);
    }
  }
}
document.addEventListener("click", (e) => {
  const target = e.target as Element;
  const copy = target.closest<HTMLElement>("[data-copy]");
  if (copy) {
    navigator.clipboard?.writeText(copy.dataset.copy).catch(() => {});
    copy.classList.add("copied");
    setTimeout(() => copy.classList.remove("copied"), 1400);
    return;
  }
  const el = target.closest<HTMLElement>("[data-action]");
  if (
    !el ||
    !(el.closest("#app") || el.closest("#sheet") || el.closest("#rescue"))
  )
    return;
  const fn = appActions[el.dataset.action];
  if (fn) {
    e.preventDefault();
    runAction(el.dataset.action, el, fn);
  }
});
document.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  const name = form.dataset.submit;
  if (!name) return;
  e.preventDefault();
  runAction(name, form, appActions[name]);
});
app.addEventListener("dragover", (e) => {
  const drop = (e.target as Element).closest(".drop");
  if (drop) {
    e.preventDefault();
    drop.classList.add("over");
  }
});
app.addEventListener("dragleave", (e) =>
  (e.target as Element).closest(".drop")?.classList.remove("over"),
);
app.addEventListener("drop", (e) => {
  const drop = (e.target as Element).closest(".drop");
  if (!drop) return;
  e.preventDefault();
  drop.classList.remove("over");
  const f = input("restoreFile");
  f.files = e.dataTransfer.files;
  f.dispatchEvent(new Event("change"));
});

/* ───────────── Advanced page ───────────── */

const pickedKey = () =>
  document.querySelector<HTMLInputElement>("#savedKey input:checked")?.value ??
  "";
async function refreshSaved() {
  const box = $("savedKey");
  const previous = pickedKey();
  const entries = await savedEntries();
  if (!entries.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = L("No saved backups", "저장된 백업 없음");
    box.replaceChildren(p);
    return;
  }
  box.replaceChildren(
    ...entries.map((e) => {
      const row = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "savedKey";
      input.value = e.id;
      const name = document.createElement("span");
      name.textContent = e.label;
      row.append(input, name);
      if (!e.downloaded) {
        const tag = document.createElement("small");
        tag.textContent = L("Not backed up", "백업 안 됨");
        row.append(tag);
      }
      return row;
    }),
  );
  const inputs = [...box.querySelectorAll<HTMLInputElement>("input")];
  (inputs.find((i) => i.value === previous) ?? inputs[0]).checked = true;
}
/** Whether the open wallet can do what a button on this page needs. */
function available(el: HTMLElement) {
  const need = el.dataset.needs ?? el.dataset.for;
  const kind = state.backup?.binding?.kind;
  if (!need) return true;
  if (!state.me) return false;
  if (need === "account") return Boolean(kind);
  return need === "vault" ? kind === "Vault" : true;
}
/* SLH-DSA-SHA2-128s: n = 16, 14 FORS trees of height 12, 7 layers of height 9. */
const N = 16,
  FORS = 14 * (1 + 12) * N,
  LAYER = (35 + 9) * N;
const hexPre = (hex: string) =>
  `<pre class="hex">${hex.replace(/(.{64})/g, "$1\n").trim()}</pre>`;
const keyRow = (label: string, size: string, body: string, note: string) =>
  `<div class="key-row"><div class="key-head"><b>${label}</b><span>${size}</span></div>${body}<p class="hint">${note}</p></div>`;
let keysShown = "";
function renderKeys() {
  const me = state.me,
    acct = state.backup?.binding?.account;
  const id = me
    ? `${me.address}:${me.publicKey}:${acct || ""}:${L("en", "ko")}`
    : "";
  if (id === keysShown) return;
  keysShown = id;
  const box = $("keyView");
  if (!me) {
    box.innerHTML = `<p class="hint">${L("Open your wallet to see its keys.", "지갑을 열면 키를 볼 수 있습니다.")}</p>`;
    return;
  }
  const pk = me.publicKey.replace(/^0x/, "");
  box.innerHTML =
    keyRow(
      L("ECDSA address", "ECDSA 주소"),
      L("20 bytes", "20바이트"),
      `<button class="addr small" data-copy="${me.address}">${me.address} ${icon("copy")}${icon("check", "done")}</button>`,
      L(
        "Derived from a secp256k1 public key. It also pays network fees. A large enough quantum computer could recover this key.",
        "secp256k1 공개키에서 나온 주소이고, 네트워크 수수료도 이 주소가 냅니다. 충분히 큰 양자컴퓨터가 나오면 이 키는 풀릴 수 있습니다.",
      ),
    ) +
    keyRow(
      L("SLH-DSA public key", "SLH-DSA 공개키"),
      L("32 bytes", "32바이트"),
      `<button class="pk" data-copy="0x${pk}"><span><small>PK.seed</small>${pk.slice(0, 32)}</span><span><small>PK.root</small>${pk.slice(32)}</span></button>`,
      L(
        "PK.seed is a random value mixed into every hash. PK.root is the root of the top tree. Verification recomputes a root from the signature and compares it with this value. The scheme uses only a hash function (SHA-256), and no known quantum algorithm breaks it in practice.",
        "PK.seed는 모든 해시에 섞이는 무작위 값이고, PK.root는 최상위 트리의 루트입니다. 서명을 따라 계산한 값이 이 루트와 같아야 검증을 통과합니다. 해시 함수(SHA-256)만 쓰기 때문에, 알려진 양자 알고리즘으로는 실용적으로 깰 수 없습니다.",
      ),
    ) +
    keyRow(
      L("SLH-DSA secret key", "SLH-DSA 비밀키"),
      L("64 bytes, not shown", "64바이트, 표시 안 함"),
      `<div class="sk"><span>SK.seed</span><span>SK.prf</span><span>PK.seed</span><span>PK.root</span></div>`,
      L(
        "SK.seed generates every one-time key in the trees, and SK.prf makes the per-signature random value. Both are encrypted with your password.",
        "SK.seed로 트리 안의 일회용 키를 모두 만들고, SK.prf로 서명마다 쓰는 무작위 값을 만듭니다. 둘 다 비밀번호로 암호화되어 있습니다.",
      ),
    ) +
    `<p class="onchain" id="keyChain">${acct ? L("Reading the key stored in your smart account…", "스마트 계정에 저장된 키를 읽는 중…") : L("This key is not linked to a smart account yet.", "이 키는 아직 스마트 계정과 연결되지 않았습니다.")}</p>`;
  if (acct)
    account(acct)
      .then((a) => {
        if (keysShown !== id) return;
        const ok = a.key === me.publicKey && a.owner === me.address;
        $("keyChain").innerHTML = ok
          ? `${icon("check")}${L(`Smart account ${short(acct)} stores the same two keys on Arc.`, `스마트 계정 ${short(acct)}이 Arc에 같은 두 키를 저장하고 있습니다.`)}`
          : L(
              "The keys stored on Arc do not match this wallet.",
              "Arc에 저장된 키가 이 지갑과 다릅니다.",
            );
      })
      .catch(() => {
        if (keysShown === id)
          $("keyChain").textContent = L(
            "Could not read the smart account.",
            "스마트 계정을 읽지 못했습니다.",
          );
      });
}
function renderAnatomy(signature: string) {
  const hex = signature.replace(/^0x/, ""),
    at = (a: number, b: number) => hex.slice(a * 2, b * 2);
  const total = hex.length / 2;
  const layers = Array.from({ length: 7 }, (_, i) => {
    const start = N + FORS + i * LAYER;
    return `<li><b>${L(`Layer ${i + 1}`, `${i + 1}층`)}</b> ${L("WOTS+ signature 560 B, authentication path 144 B", "WOTS+ 서명 560바이트, 인증 경로 144바이트")}${hexPre(at(start, start + LAYER))}</li>`;
  }).join("");
  const part = (
    cls: string,
    name: string,
    bytes: number,
    what: string,
    body: string,
  ) =>
    `<details class="part ${cls}"><summary><i></i><b>${name}</b><span>${bytes.toLocaleString()} ${L("bytes", "바이트")}</span></summary><p class="hint">${what}</p>${body}</details>`;
  $("anatomy").innerHTML =
    `<h3>${L("Inside this signature", "이 서명의 구성")}</h3>
    <div class="bar"><i class="r"></i><i class="f"></i><i class="h"></i></div>` +
    part(
      "r",
      L("Randomizer R", "랜덤값 R"),
      N,
      L(
        "Made from SK.prf and the message. It makes each signature different.",
        "SK.prf와 메시지로 만듭니다. 서명마다 값이 달라집니다.",
      ),
      hexPre(at(0, N)),
    ) +
    part(
      "f",
      "FORS",
      FORS,
      L(
        "The message hash picks one leaf in each of 14 trees. For each tree, the signature holds a 16-byte secret value and a 12-step authentication path to the root.",
        "메시지 해시로 트리 14개에서 리프를 하나씩 고릅니다. 트리마다 16바이트 비밀값과 루트까지의 인증 경로(12단계)가 들어갑니다.",
      ),
      hexPre(at(N, N + FORS)),
    ) +
    part(
      "h",
      L("Hypertree", "하이퍼트리"),
      7 * LAYER,
      L(
        "Seven layers of WOTS+ one-time signatures. Each layer signs the root of the tree below it, and the top layer leads to PK.root.",
        "WOTS+ 일회용 서명 7층입니다. 각 층이 아래층 트리의 루트에 서명하고, 맨 위층은 PK.root로 이어집니다.",
      ),
      `<ol class="layers">${layers}</ol>`,
    );
  $("anatomy").hidden = false;
}
function syncAdvanced() {
  renderKeys();
  $("advLocked").hidden = Boolean(state.me);
  document
    .querySelectorAll<HTMLButtonElement>("#advanced [data-needs]")
    .forEach((b) => {
      if (!b.dataset.loading) b.disabled = !available(b);
    });
  document
    .querySelectorAll<HTMLElement>("#advanced .needs")
    .forEach((p) => (p.hidden = !state.me || available(p)));
}
function clearCheck() {
  $("proof").textContent = "";
  $("anatomy").hidden = true;
  document.querySelectorAll<HTMLElement>("#checkSteps li").forEach((li) => {
    delete li.dataset.state;
    li.querySelector("em").textContent = "";
  });
}
const advanced: Record<string, () => Promise<string>> = {
  downloadKey: async () => {
    const id = pickedKey();
    const entry = (await savedEntries()).find((e) => e.id === id);
    if (!entry) throw Error("Select a saved backup first");
    downloadBackup(entry.backup);
    const [kind, key] = id.split(":");
    await markDownloaded(kind as "key" | "account", key);
    await refreshSaved();
    if (state.view === "dashboard") await render();
    return "Backup downloaded. Keep the file and password safe.";
  },
  restore: async () => {
    const backup = (await readFile(input("backup"), 8192)) as Backup;
    const pw = input("restorePassword");
    try {
      const me = await work("restore", { password: pw.value, backup });
      if (backup.binding) {
        const a = await account(backup.binding.account);
        if (a.key !== me.publicKey || a.owner !== me.address)
          throw Error("Account binding mismatch");
      }
      state.me = me;
      state.backup = backup;
      state.delay = undefined;
    } catch (e) {
      await work("lock");
      throw e;
    } finally {
      pw.value = "";
    }
    if (backup.binding) await storeAccount(backup, true);
    else await storeKey(backup, true);
    await refreshSaved();
    await decide();
    return "Restored and unlocked.";
  },
  probe: async () => {
    if (!state.me) throw Error("Open your wallet first.");
    const steps = [...document.querySelectorAll<HTMLElement>("#checkSteps li")];
    clearCheck();
    const key = state.me.publicKey;
    const message = keccak256(randomBytes(32));
    let signature = "";
    const run = async (i: number, job: () => Promise<string>) => {
      steps[i].dataset.state = "busy";
      try {
        steps[i].querySelector("em").textContent = await job();
        steps[i].dataset.state = "done";
      } catch (e) {
        steps[i].dataset.state = "failed";
        throw e;
      }
    };
    await run(0, async () => {
      const started = performance.now();
      signature = await work("sign", { message });
      renderAnatomy(signature);
      const sec = ((performance.now() - started) / 1000).toFixed(1);
      return L(`Signed in ${sec} s`, `${sec}초 걸림`);
    });
    await run(1, async () => {
      if (!(await pq.verifySlhDsaSha2128s(key, message, signature)))
        throw Error("Arc rejected the signature");
      return L("Accepted", "통과");
    });
    await run(2, async () => {
      const last = signature.at(-1) === "0" ? "1" : "0";
      if (
        await pq.verifySlhDsaSha2128s(
          key,
          message,
          signature.slice(0, -1) + last,
        )
      )
        throw Error("Arc accepted a changed signature");
      return L("Refused, as expected", "예상대로 거절");
    });
    $("proof").textContent = L(
      "Arc accepted your signature and refused the changed one.",
      "Arc가 내 서명은 통과시키고, 한 글자를 바꾼 서명은 거절했습니다.",
    );
    return "";
  },
  sign: async () => {
    const to = readRecipient(input("recipient").value, current());
    const a = await account(current());
    const { b } = await buildBundle(
      a.isVault ? "QueueWithdrawal" : "Transfer",
      {
        recipient: to,
        amount: readAmount("amount").toString(),
      },
    );
    download("arc-signed-payment.json", b);
    return "Signed file exported. Request ID: " + b.digest;
  },
  submit: async () => {
    const b = (await readFile(input("bundle"), 32768)) as SignedBundle;
    const a = await account(b.account);
    const r = await submitBundle(b, a);
    if (state.info?.addr === a.addr) await refreshAccount();
    return "Confirmed " + r.hash;
  },
  status: async () => {
    const a = await account(current()),
      r = await a.c.requests(input("request").value);
    const now = BigInt((await rpc.getBlock("latest")).timestamp);
    return ($("requestInfo").textContent =
      r.amount === 0n
        ? t("No pending request")
        : [
            now < r.executeAfter
              ? L("Waiting", "대기 중")
              : now > r.expiresAt
                ? L("Expired", "만료됨")
                : L("Ready to execute", "실행 가능"),
            r.recipient,
            formatEther(r.amount) + " USDC",
            L("Executable ", "실행 가능 시각 ") +
              new Date(Number(r.executeAfter) * 1000).toLocaleString(),
            L("Expires ", "만료 시각 ") +
              new Date(Number(r.expiresAt) * 1000).toLocaleString(),
          ].join("\n"));
  },
  execute: async () => {
    const a = await account(current());
    await needGas();
    const c = a.c.connect(signer()) as Contract,
      id = input("request").value;
    await c.getFunction("executeWithdrawal").staticCall(id);
    return (
      "Withdrawal confirmed " +
      (await receipt(await c.getFunction("executeWithdrawal")(id))).hash
    );
  },
  cancel: async () => {
    const { b } = await buildBundle("CancelWithdrawal", {
      requestId: input("request").value,
    });
    download("arc-signed-cancellation.json", b);
    return "Signed file exported. Request ID: " + b.digest;
  },
};
for (const [id, fn] of Object.entries(advanced))
  $(id).onclick = () => runAction(id, $(id), fn);

/* ───────────── Shell: routing, language, theme ───────────── */

function route() {
  let target = location.hash.slice(2).split("/")[0] || "home";
  if (
    ["keys", "create", "payments", "accounts", "account", "settings"].includes(
      target,
    )
  )
    target = "wallet";
  if (target === "playground") target = "advanced";
  if (!document.getElementById(target) || target === "app") target = "home";
  document.querySelectorAll("main > section").forEach((s) => {
    const show = s.id === target;
    if (show && (s as HTMLElement).hidden) {
      s.classList.remove("section-in");
      void (s as HTMLElement).offsetWidth;
      s.classList.add("section-in");
    }
    (s as HTMLElement).hidden = !show;
  });
  document
    .querySelectorAll<HTMLAnchorElement>("nav a")
    .forEach((a) =>
      a.setAttribute(
        "aria-current",
        a.hash === "#/" + target ? "page" : "false",
      ),
    );
  moveIndicator();
  if (target === "home") revealHome();
  if (target === "rescue") openRescue(location.hash.split("/")[2]);
}
function moveIndicator() {
  const nav = document.querySelector("nav");
  const cur = nav.querySelector<HTMLElement>('a[aria-current="page"]');
  const bar = nav.querySelector<HTMLElement>(".nav-ink");
  if (!cur || !bar) return;
  bar.style.width = cur.offsetWidth + "px";
  bar.style.transform = `translateX(${cur.offsetLeft}px)`;
}
const revealObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) =>
          entries.forEach((en) => {
            if (en.isIntersecting) {
              en.target.classList.add("in");
              revealObserver.unobserve(en.target);
            }
          }),
        { threshold: 0.15 },
      )
    : undefined;
function revealHome() {
  document.querySelectorAll(".reveal:not(.in)").forEach((el, i) => {
    (el as HTMLElement).style.setProperty("--i", String(i % 6));
    if (revealObserver) revealObserver.observe(el);
    else el.classList.add("in");
  });
}

function setLang(next: Lang) {
  applyLang(next);
  clearCheck();
  renderStory();
  renderDoor();
  localStorage.lang = next;
  $("langCode").textContent = next.toUpperCase();
  document
    .querySelectorAll("[data-set-lang]")
    .forEach((b) =>
      b.setAttribute(
        "aria-checked",
        String(b.getAttribute("data-set-lang") === next),
      ),
    );
  refreshSaved().catch(() => {});
  state.shown = state.view;
  render();
  requestAnimationFrame(moveIndicator);
}
// Phone menu. Wider screens always show the links, so the state is ignored there.
const navBtn = $("navBtn");
const toggleNav = (open: boolean) => {
  navBtn.setAttribute("aria-expanded", String(open));
  $("siteNav").classList.toggle("open", open);
};
navBtn.onclick = () =>
  toggleNav(navBtn.getAttribute("aria-expanded") !== "true");
$("siteNav").addEventListener("click", (e) => {
  if ((e.target as Element).closest("a")) toggleNav(false);
});
$("navTheme").onclick = () => $("theme").click();
document.addEventListener("pointerdown", (e) => {
  if (!(e.target as Element).closest("#siteNav, #navBtn")) toggleNav(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && navBtn.getAttribute("aria-expanded") === "true") {
    toggleNav(false);
    navBtn.focus();
  }
});

const langMenu = $("langMenu"),
  langBtn = $("langBtn");
const toggleLangMenu = (open: boolean) => {
  langMenu.hidden = !open;
  langBtn.setAttribute("aria-expanded", String(open));
};
langBtn.onclick = () => toggleLangMenu(langMenu.hidden);
langMenu.querySelectorAll<HTMLButtonElement>("[data-set-lang]").forEach(
  (b) =>
    (b.onclick = () => {
      setLang(b.dataset.setLang as Lang);
      toggleLangMenu(false);
      langBtn.focus();
    }),
);
document.addEventListener("pointerdown", (e) => {
  if (!(e.target as Element).closest("[data-lang-picker]"))
    toggleLangMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !langMenu.hidden) {
    toggleLangMenu(false);
    langBtn.focus();
  }
});

// The bunker is dark unless the visitor turns the light on.
let theme = localStorage.theme || "dark";
document.documentElement.dataset.theme = theme;
$("theme").onclick = () => {
  theme = theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = localStorage.theme = theme;
};
$("lockBtn").onclick = async () => {
  await work("lock");
  lockState();
  toast(t("Locked."), "ok");
};

// Boot
const nav = document.querySelector("nav");
nav.insertAdjacentHTML(
  "beforeend",
  '<i class="nav-ink" aria-hidden="true"></i>',
);
applyLang(initialLang());
renderStory();
renderDoor();
$("langCode").textContent = getLang().toUpperCase();
document
  .querySelectorAll("[data-set-lang]")
  .forEach((b) =>
    b.setAttribute(
      "aria-checked",
      String(b.getAttribute("data-set-lang") === getLang()),
    ),
  );
onhashchange = route;
addEventListener("resize", moveIndicator);
route();
document.fonts?.ready.then(moveIndicator);
refreshSaved().catch(() => {});
decide().catch((e) => toast(t(e.message), "error"));
