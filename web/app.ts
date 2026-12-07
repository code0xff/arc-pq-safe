import type { SignedBundle, Backup, WorkerOperations } from "./types.ts";
import {
  id as eventTopic,
  zeroPadValue,
  BrowserProvider,
  JsonRpcProvider,
  Contract,
  ContractFactory,
  formatEther,
  parseEther,
  hexlify,
  randomBytes,
  keccak256,
  verifyTypedData,
  getAddress,
} from "ethers";
import {
  storeAccount,
  savedAccounts,
  storeKey,
  savedKeys,
  markDownloaded,
} from "./store.ts";
import factoryArtifact from "../generated/PQAccountFactory.json";
import wallet from "../generated/PQWallet.json";
import vault from "../generated/PQVault.json";
import { CHAIN, RPC, typed, digest } from "./sdk.ts";
import { t, applyLang, initialLang, getLang, type Lang } from "./i18n.ts";
const $ = <K extends string>(id: K) => {
  const element = document.getElementById(id);
  if (!element) throw Error("Missing UI element: " + id);
  return element as K extends "saved" | "kind" | "delay"
    ? HTMLSelectElement
    : K extends
          | "address"
          | "backup"
          | "bundle"
          | "request"
          | "amount"
          | "password"
          | "recipient"
      ? HTMLInputElement
      : HTMLElement;
};
const rpc = new JsonRpcProvider(RPC);
const pq = new Contract(
  "0x1800000000000000000000000000000000000004",
  ["function verifySlhDsaSha2128s(bytes,bytes,bytes) view returns(bool)"],
  rpc,
);
const worker = new Worker(new URL("./worker.ts", import.meta.url), {
  type: "module",
});
let pub,
  seq = 0;
const pending = new Map();
worker.onmessage = ({ data }) => {
  const task = pending.get(data.id);
  pending.delete(data.id);
  if ("error" in data) task.reject(Error(data.error));
  else task.resolve(data.result);
};
function work<K extends keyof WorkerOperations>(
  op: K,
  params?: WorkerOperations[K][0],
): Promise<WorkerOperations[K][1]> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, ...params });
  });
}
function download(name, obj) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function file(id, max) {
  const f = ($(id) as HTMLInputElement).files[0];
  if (!f || f.size > max) throw Error("Choose a valid file.");
  return JSON.parse(await f.text());
}
function route() {
  const parts = location.hash.slice(2).split("/");
  let target = parts[0] || "home";
  if (target === "account" && /^0x[0-9a-fA-F]{40}$/.test(parts[1] || "")) {
    $("address").value = parts[1];
    target = parts[2] === "requests" ? "payments" : "accounts";
    if (target === "accounts") queueMicrotask(() => $("inspect").click());
  }
  if (["sign", "submit"].includes(target)) target = "payments";
  if (target === "settings") target = "keys";
  if (!document.getElementById(target)) target = "home";
  document
    .querySelectorAll("section")
    .forEach((s) => (s.hidden = s.id !== target));
  document
    .querySelectorAll<HTMLAnchorElement>("nav a")
    .forEach((a) =>
      a.setAttribute(
        "aria-current",
        a.hash === "#/" + target ? "page" : "false",
      ),
    );
  $("active").textContent =
    t("Account: ") +
    ($("address").value || t("Select an address under Account."));
}
const delayText = (n: bigint) =>
  getLang() === "ko" ? "대기 시간 " + n + "초" : "Delay " + n + " seconds";
function setLang(next: Lang) {
  applyLang(next);
  localStorage.lang = next;
  $("langCode").textContent = next.toUpperCase();
  const saved = $("saved") as HTMLSelectElement;
  listAccounts().catch(() => {});
  document
    .querySelectorAll("[data-set-lang]")
    .forEach((b) =>
      b.setAttribute(
        "aria-checked",
        String(b.getAttribute("data-set-lang") === next),
      ),
    );
  route();
}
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
applyLang(initialLang());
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
route();
let theme =
  localStorage.theme ||
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
document.documentElement.dataset.theme = theme;
$("theme").onclick = () => {
  theme = theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = localStorage.theme = theme;
};
const CHAIN_HEX = "0x" + CHAIN.toString(16);
async function switchChain(ethereum: NonNullable<typeof window.ethereum>) {
  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_HEX }],
    });
  } catch (e) {
    const err = e as {
      code?: number;
      message?: string;
      data?: { originalError?: { code?: number } };
    };
    const unknown =
      err.code === 4902 ||
      err.data?.originalError?.code === 4902 ||
      /unrecognized|not added|unknown chain/i.test(err.message ?? "");
    if (!unknown) throw e;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: CHAIN_HEX,
          chainName: "Arc Testnet",
          nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
          rpcUrls: [RPC],
          blockExplorerUrls: ["https://explorer.testnet.arc.io"],
        },
      ],
    });
  }
}
async function signer() {
  const ethereum = window.ethereum;
  if (!ethereum) throw Error("An EIP-1193 wallet is required.");
  await ethereum.request({ method: "eth_requestAccounts" });
  if (Number(await ethereum.request({ method: "eth_chainId" })) !== CHAIN)
    await switchChain(ethereum);
  const browser = new BrowserProvider(ethereum);
  if ((await browser.getNetwork()).chainId !== BigInt(CHAIN))
    throw Error("Select Arc Testnet");
  return browser.getSigner();
}
async function probe() {
  if (!pub) throw Error("Unlock a backup first.");
  const message = keccak256(randomBytes(32)),
    signature = await work("sign", { message });
  if (!(await pq.verifySlhDsaSha2128s(pub, message, signature)))
    throw Error("Arc rejected the signature");
  return message;
}
async function account() {
  const addr = getAddress($("address").value.trim());
  const c = new Contract(addr, vault.abi, rpc);
  const [owner, key, balance, nonce] = await Promise.all([
    c.ecdsaSigner(),
    c.pqPublicKey(),
    rpc.getBalance(addr),
    c.nonce(),
  ]);
  // Compare the runtime with the compiler output, masking only immutable values.
  const code = (await rpc.getCode(addr)).slice(2).toLowerCase();
  const { default: templates } = await import("../generated/templates.json");
  const matches = Object.entries(templates).filter(([, t]) => {
    if (t.code.length !== code.length) return false;
    let masked = code;
    for (const { start, length } of t.refs)
      masked =
        masked.slice(0, start * 2) +
        "0".repeat(length * 2) +
        masked.slice((start + length) * 2);
    return masked === t.code;
  });
  if (matches.length !== 1) throw Error("Unknown account implementation.");
  const isVault = matches[0][0] === "PQVault";
  return {
    addr,
    owner,
    key,
    balance,
    nonce,
    isVault,
    c: new Contract(addr, isVault ? vault.abi : wallet.abi, rpc),
  };
}
async function receipt(tx) {
  toast(t("Submitted ") + tx.hash, "busy");
  const r = await tx.wait();
  if (r?.status !== 1) throw Error("Receipt unavailable or failed: " + tx.hash);
  return r;
}
async function sign(cancel = false) {
  const a = await account(),
    s = await signer();
  if (pub !== a.key || (await s.getAddress()) !== a.owner)
    throw Error(
      "Unlock the registered PQ key and connect its paired ECDSA signer.",
    );
  const action = cancel
    ? "CancelWithdrawal"
    : a.isVault
      ? "QueueWithdrawal"
      : "Transfer";
  const v: Record<string, string> = cancel
    ? { requestId: $("request").value }
    : {
        recipient: getAddress($("recipient").value),
        amount: parseEther($("amount").value).toString(),
      };
  Object.assign(v, {
    nonce: a.nonce.toString(),
    keyEpoch: "0",
    deadline: String((await rpc.getBlock("latest")).timestamp + 900),
  });
  const { domain, types } = typed(a.addr, action),
    hash = digest(a.addr, action, v);
  const ec = await s.signTypedData(domain, types, v),
    signature = await work("sign", { message: hash });
  const b = {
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
  download("arc-signed-intent.json", b);
  return "Signed bundle exported. Request ID: " + hash;
}
async function prepare(
  b: SignedBundle,
  a: Awaited<ReturnType<typeof account>>,
) {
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
  };
  const fn = a.c.getFunction(methods[b.action]);
  const args =
    b.action === "CancelWithdrawal"
      ? [v.requestId, v.nonce, v.keyEpoch, v.deadline, b.ec, b.pq]
      : [v, b.ec, b.pq];
  await fn.staticCall(...args);
  return { method: methods[b.action], args };
}
const short = (h: string) => h.slice(0, 10) + "…" + h.slice(-6);
// Fills the Account tab list (accounts) and the Keys tab list (keys and accounts).
async function listAccounts(select?: string) {
  const [items, keys] = await Promise.all([savedAccounts(), savedKeys()]);
  const box = $("saved") as HTMLSelectElement;
  box.replaceChildren(new Option(t("Select a saved account"), ""));
  for (const item of items)
    box.add(
      new Option(item.backup.binding.kind + " · " + item.account, item.account),
    );
  const keyBox = $("savedKey") as HTMLSelectElement;
  const previous = select ?? keyBox.value;
  keyBox.replaceChildren();
  const mark = (downloaded?: boolean) =>
    downloaded === false ? " · " + t("not backed up") : "";
  for (const k of keys)
    keyBox.add(
      new Option(
        t("Key ") + short(k.publicKey) + mark(k.downloaded),
        "key:" + k.publicKey,
      ),
    );
  for (const a of items)
    keyBox.add(
      new Option(
        a.backup.binding.kind + " · " + short(a.account) + mark(a.downloaded),
        "account:" + a.account,
      ),
    );
  if (!keyBox.options.length) keyBox.add(new Option(t("No saved keys"), ""));
  const pending = [
    ...keys
      .filter((k) => k.downloaded === false)
      .map((k) => "key:" + k.publicKey),
    ...items
      .filter((a) => a.downloaded === false)
      .map((a) => "account:" + a.account),
  ];
  backupWarning(pending);
  if ([...keyBox.options].some((o) => o.value === previous))
    keyBox.value = previous;
  return items;
}
function backupWarning(pending: string[]) {
  for (const section of ["keys", "accounts"]) {
    const intro = document.querySelector("#" + section + " .intro");
    let box = document.getElementById(section + "Warn");
    if (!pending.length || !intro) {
      box?.remove();
      continue;
    }
    if (!box) {
      box = document.createElement("div");
      box.id = section + "Warn";
      box.className = "warn";
      box.setAttribute("role", "alert");
      intro.after(box);
    }
    const text = document.createElement("p");
    text.textContent = t(
      "You have keys that are not backed up. If browser data is cleared, they cannot be recovered.",
    );
    const button = document.createElement("button");
    button.textContent = t("Download backup");
    button.onclick = () => {
      ($("savedKey") as HTMLSelectElement).value = pending[0];
      $("downloadKey").click();
    };
    box.replaceChildren(text, button);
  }
}
listAccounts().catch(() => {});
async function selectedBackup() {
  const [kind, id] = ($("savedKey") as HTMLSelectElement).value.split(":");
  const backup =
    kind === "key"
      ? (await savedKeys()).find((k) => k.publicKey === id)?.backup
      : (await savedAccounts()).find((a) => a.account === id)?.backup;
  if (!backup) throw Error("Select a saved key first");
  return { kind: kind as "key" | "account", id, backup };
}
$("saved").onchange = () => {
  $("address").value = $("saved").value;
};
async function unlock(backup: Backup, fromFile = false) {
  try {
    pub = await work("restore", { password: $("password").value, backup });
    if (backup.binding) {
      const b = backup.binding;
      if (b.chainId !== CHAIN) throw Error("Wrong backup network");
      $("address").value = b.account;
      const a = await account();
      if (
        a.key !== pub ||
        a.owner !== b.owner ||
        (a.isVault ? "Vault" : "Wallet") !== b.kind
      )
        throw Error("Account binding mismatch");
      if (fromFile) await storeAccount(backup, true);
    } else if (fromFile) await storeKey(backup, true);
    if (fromFile) await listAccounts();
    $("fingerprint").textContent = t("PQ key: ") + pub;
    return "Unlocked for five minutes.";
  } catch (e) {
    await work("lock");
    pub = undefined;
    $("fingerprint").textContent = "";
    throw e;
  } finally {
    $("password").value = "";
  }
}
let historyCursor;
async function historyPage(older) {
  const a = await account();
  const end =
    older && historyCursor?.addr === a.addr
      ? historyCursor.next
      : await rpc.getBlockNumber();
  if (end < 0) return "Beginning of chain reached.";
  const start = Math.max(0, end - 999);
  const range = { fromBlock: start, toBlock: end };
  const [events, deposits] = await Promise.all([
    rpc.getLogs({ ...range, address: a.addr }),
    rpc.getLogs({
      ...range,
      address: "0xfffffffffffffffffffffffffffffffffffffffe",
      topics: [
        eventTopic("Transfer(address,address,uint256)"),
        null,
        zeroPadValue(a.addr, 32),
      ],
    }),
  ]);
  const items = [...events, ...deposits].sort(
    (a, b) => b.blockNumber - a.blockNumber || b.index - a.index,
  );
  const entries = items.map((l) => {
    if (l.address.toLowerCase() !== a.addr.toLowerCase())
      return (
        t("Deposit · ") +
        formatEther(BigInt(l.data)) +
        " USDC · " +
        l.transactionHash
      );
    const e = a.c.interface.parseLog(l);
    return (
      e.name +
      " · block " +
      l.blockNumber +
      " · " +
      l.transactionHash +
      " · " +
      String(e.args[0])
    );
  });
  const rangeText = t("Blocks ") + start + "–" + end;
  const line = rangeText + "\n" + (entries.join("\n") || t("No events"));
  $("history").textContent =
    older && historyCursor?.addr === a.addr
      ? $("history").textContent + "\n" + line
      : line;
  historyCursor = { addr: a.addr, next: start - 1 };
  return rangeText;
}
const actions = {
  unlockSaved: async () => unlock((await selectedBackup()).backup),
  downloadKey: async () => {
    const { kind, id, backup } = await selectedBackup();
    download(
      kind === "key"
        ? "arc-encrypted-key.json"
        : "arc-account-encrypted-key.json",
      backup,
    );
    await markDownloaded(kind, id);
    await listAccounts();
    return "Backup downloaded. Keep the file and password safe.";
  },

  activity: () => historyPage(false),
  older: () => historyPage(true),
  connect: async () => {
    const s = await signer();
    return ($("payer").textContent =
      t("Gas wallet: ") + (await s.getAddress()));
  },
  generate: async () => {
    const backup = await work("create", { password: $("password").value });
    pub = undefined;
    $("password").value = "";
    await storeKey(backup);
    await listAccounts("key:" + backup.publicKey);
    return "Key saved in this browser. Download a backup now: clearing site data or switching browsers loses it.";
  },
  restore: async () => unlock(await file("backup", 4096), true),
  lock: async () => {
    await work("lock");
    pub = undefined;
    $("fingerprint").textContent = "";
    return "Locked.";
  },
  inspect: async () => {
    const a = await account();
    $("balance").textContent = formatEther(a.balance) + " USDC";
    $("policy").textContent = a.isVault
      ? t("Vault · Timelocked withdrawal")
      : t("Wallet · Immediate transfer");
    $("authorization").textContent = "ECDSA + SLH-DSA";
    return ($("overview").textContent = [
      a.isVault ? "Quantum Vault" : "Quantum Wallet",
      formatEther(a.balance) + " USDC",
      t("Nonce ") + a.nonce,
      "ECDSA " + a.owner,
      "PQ " + a.key,
      ...(a.isVault ? [delayText(await a.c.withdrawalDelay())] : []),
    ].join("\n"));
  },
  deploy: async () => {
    const s = await signer(),
      owner = await s.getAddress(),
      isVault = $("kind").value === "Vault",
      key = pub;
    await probe();
    const artifact = isVault ? vault : wallet;
    const delay = isVault ? BigInt($("delay").value) : 0n;
    let r;
    const factoryAddress = getAddress(
      import.meta.env.VITE_FACTORY_ADDRESS ||
        "0xf8d98E42A10ce9436F3fa5b05d67BE522910Df27",
    );
    const factoryCode = await rpc.getCode(factoryAddress);
    if (factoryCode !== "0x" || import.meta.env.VITE_FACTORY_ADDRESS) {
      if (keccak256(factoryCode) !== factoryArtifact.runtimeHash)
        throw Error("Factory runtime mismatch");
      const factory = new Contract(factoryAddress, factoryArtifact.abi, s);
      r = await receipt(await factory.create(owner, key, isVault, delay));
      const ev = r.logs
        .filter((l) => l.address.toLowerCase() === factoryAddress.toLowerCase())
        .map((l) => factory.interface.parseLog(l))
        .find((l) => l?.name === "AccountCreated");
      if (!ev) throw Error("Missing creation event");
      $("address").value = ev.args.account;
    } else {
      const c = await new ContractFactory(
        artifact.abi,
        artifact.bytecode,
        s,
      ).deploy(owner, key, ...(isVault ? [delay] : []));
      r = await receipt(c.deploymentTransaction());
      $("address").value = await c.getAddress();
    }
    const a = await account();
    if (
      a.key !== key ||
      a.owner !== owner ||
      a.isVault !== isVault ||
      (isVault && (await a.c.withdrawalDelay()) !== delay)
    )
      throw Error("Deployment metadata mismatch");
    const backup = await work("bind", {
      binding: {
        chainId: CHAIN,
        account: a.addr,
        owner: a.owner,
        kind: a.isVault ? "Vault" : "Wallet",
      },
    });
    await storeAccount(backup);
    await listAccounts("account:" + a.addr);
    location.hash = "/accounts";
    await actions.inspect();
    return (
      "Deployed " +
      a.addr +
      " · " +
      r.hash +
      "\n" +
      t("Account backup saved in this browser. Download it from Keys.")
    );
  },
  deposit: async () => {
    const a = await account(),
      s = await signer();
    return (
      "Deposit confirmed " +
      (
        await receipt(
          await s.sendTransaction({
            to: a.addr,
            value: parseEther($("amount").value),
          }),
        )
      ).hash
    );
  },
  sign: () => sign(),
  cancel: () => sign(true),
  submit: async () => {
    const b = await file("bundle", 32768),
      a = await account();
    const { method, args } = await prepare(b, a);
    if (
      !confirm(
        [
          b.action,
          t("Account ") + a.addr,
          ...Object.entries(b.value).map(([k, v]) =>
            k === "amount" ? formatEther(String(v)) + " USDC" : k + " " + v,
          ),
        ].join("\n"),
      )
    )
      return "Submission cancelled.";
    const c = a.c.connect(await signer());
    return (
      "Confirmed " + (await receipt(await c.getFunction(method)(...args))).hash
    );
  },
  status: async () => {
    const a = await account(),
      r = await a.c.requests($("request").value);
    const now = BigInt((await rpc.getBlock("latest")).timestamp);
    return ($("requestInfo").textContent =
      r.amount === 0n
        ? t("No pending request")
        : [
            now < r.executeAfter
              ? t("Timelocked")
              : now > r.expiresAt
                ? t("Expired")
                : t("Ready to execute"),
            r.recipient,
            formatEther(r.amount) + " USDC",
            t("Executable ") +
              new Date(Number(r.executeAfter) * 1000).toISOString(),
            t("Expires ") + new Date(Number(r.expiresAt) * 1000).toISOString(),
          ].join("\n"));
  },
  execute: async () => {
    const a = await account(),
      c = a.c.connect(await signer()),
      id = $("request").value;
    await c.getFunction("executeWithdrawal").staticCall(id);
    return (
      "Withdrawal confirmed " +
      (await receipt(await c.getFunction("executeWithdrawal")(id))).hash
    );
  },
  probe: async () => {
    return ($("proof").textContent =
      t("Arc verified 7,856-byte signature for digest ") + (await probe()));
  },
};
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string, kind: "busy" | "ok" | "error") {
  const box = $("feedback");
  box.textContent = text;
  box.dataset.kind = kind;
  box.dataset.show = "true";
  clearTimeout(toastTimer);
  if (kind === "ok")
    toastTimer = setTimeout(() => (box.dataset.show = "false"), 8000);
}
$("feedback").onclick = () => ($("feedback").dataset.show = "false");
for (const [id, fn] of Object.entries(actions))
  $(id).onclick = async () => {
    const buttons = Object.keys(actions).map(
      (id) => $(id) as HTMLButtonElement,
    );
    buttons.forEach((b) => (b.disabled = true));
    toast(t("Working…"), "busy");
    try {
      if (
        !["lock", "generate", "restore", "downloadKey"].includes(id) &&
        (await rpc.getNetwork()).chainId !== BigInt(CHAIN)
      )
        throw Error("Unexpected RPC network");
      toast(t(await fn()), "ok");
    } catch (e) {
      toast(t(e.shortMessage ?? e.message), "error");
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
