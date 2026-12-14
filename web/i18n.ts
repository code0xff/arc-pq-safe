// UI language. Static English text in index.html (elements marked data-t) is
// the source and KO maps it to Korean. Text rendered from script uses L(en, ko)
// or t() for messages that can come from several places.
export type Lang = "en" | "ko";

const SELECTOR = "[data-t]";

const KO: Record<string, string> = {
  Home: "홈",
  Wallet: "지갑",
  Advanced: "고급",
  "<i></i>Arc Testnet": "<i></i>Arc 테스트넷",
  "Arc Testnet · Experimental": "Arc 테스트넷 · 실험 버전",
  "When Q-Day comes, be in the bunker": "Q-Day가 오면, 벙커로",
  "Arc + Quantum = ArQ": "Arc + Quantum(양자) = ArQ",
  "An independent experiment, not affiliated with Circle or Arc.":
    "Circle 및 Arc와 관계없는 독립 실험 프로젝트입니다.",
  "Q-Day is the day a quantum computer breaks today's signatures. Here your USDC sits in a smart account, a contract on Arc that pays out only when a classic ECDSA signature and a post-quantum SLH-DSA signature are both valid. Try it with test USDC.":
    "Q-Day는 양자컴퓨터가 지금의 서명을 깨는 날입니다. 여기서는 기존 ECDSA 서명과 양자내성 SLH-DSA 서명이 모두 맞아야만 돈을 내보내는 Arc의 컨트랙트, 스마트 계정에 USDC를 보관합니다. 테스트 USDC로 직접 써보세요.",
  "Open wallet": "지갑 열기",
  "How it works": "작동 방식",
  Balance: "잔고",
  "What makes it post-quantum?": "무엇이 양자내성일까요?",
  "Not the address itself. What changes is who is allowed to move the money.":
    "주소 자체가 아니라, 돈을 움직일 수 있는 조건이 다릅니다.",
  "What this does not protect": "이 방식으로 보호되지 않는 것",
  "Your fee address is an ordinary ECDSA address, so keep only a little USDC there.":
    "수수료 주소는 일반 ECDSA 주소입니다. USDC를 조금만 넣어 두세요.",
  "The chain itself, such as how Arc agrees on blocks, is outside what an account contract can protect.":
    "블록 합의 같은 체인 자체의 보안은 계정 컨트랙트가 보호할 수 없습니다.",
  "If someone gets your backup file and password, they have both keys.":
    "백업 파일과 비밀번호를 함께 빼앗기면 두 키를 모두 빼앗깁니다.",
  "Two keys, one approval": "두 개의 키, 하나의 승인",
  "The contract checks an EIP-712 ECDSA signature and an SLH-DSA-SHA2-128s signature over the same payment. One alone moves nothing.":
    "컨트랙트가 같은 결제에 대한 EIP-712 ECDSA 서명과 SLH-DSA-SHA2-128s 서명을 모두 확인합니다. 하나만으로는 아무것도 옮길 수 없습니다.",
  "Wallet or Vault": "Wallet 또는 Vault",
  "Two kinds of smart account. A Wallet pays out immediately. A Vault holds each withdrawal for a delay, so you can cancel it or move everything to your recovery address.":
    "스마트 계정은 두 종류입니다. Wallet은 바로 송금합니다. Vault는 출금마다 대기 시간을 두므로, 그 사이에 취소하거나 전액을 복구 주소로 옮길 수 있습니다.",
  "No extension, no server": "확장 프로그램도, 서버도 없이",
  "Nothing to install. A static page talks straight to Arc, and your keys never leave this browser unencrypted.":
    "설치할 것이 없습니다. 정적 페이지가 Arc와 직접 통신하고, 키는 암호화되지 않은 채로 브라우저 밖에 나가지 않습니다.",
  "Up and running in four steps": "네 단계면 시작할 수 있습니다",
  "The wallet walks you through each one.": "지갑이 단계마다 안내합니다.",
  "Set a password": "비밀번호 정하기",
  "The wallet creates your two keys and encrypts them with this password. You will use it to unlock the wallet.":
    "지갑이 두 키를 만들고 이 비밀번호로 암호화합니다. 지갑을 열 때 이 비밀번호를 씁니다.",
  "Add test USDC for fees": "수수료용 테스트 USDC 받기",
  "Arc charges fees in USDC. They are paid from your fee address, an ordinary ECDSA address. Get free test USDC for it from the Circle faucet.":
    "Arc는 수수료를 USDC로 냅니다. 수수료는 일반 ECDSA 주소인 수수료 주소에서 나갑니다. Circle faucet에서 이 주소로 무료 테스트 USDC를 받으세요.",
  "Choose Wallet or Vault": "Wallet 또는 Vault 고르기",
  "Pick instant payments or a safety delay. The wallet deploys your smart account on Arc and checks it.":
    "즉시 송금과 안전 대기 시간 중 고르세요. 지갑이 Arc에 스마트 계정을 배포하고 확인합니다.",
  "Save your backup": "백업 저장하기",
  "Download one backup file. With it and your password you can restore the wallet in any browser.":
    "백업 파일 하나를 내려받으세요. 이 파일과 비밀번호만 있으면 어느 브라우저에서든 지갑을 복원할 수 있습니다.",
  "Before you put money in": "돈을 넣기 전에",
  "Your keys are stored encrypted in this browser. Clearing site data deletes them, and without the backup file and password no one can recover the funds. This is experimental software on a testnet: use test USDC only.":
    "키는 이 브라우저에 암호화되어 저장됩니다. 사이트 데이터를 지우면 함께 사라지고, 백업 파일과 비밀번호가 없으면 누구도 자산을 되찾을 수 없습니다. 테스트넷용 실험 소프트웨어이니 테스트 USDC만 사용하세요.",
  "Tools and backups": "도구와 백업",
  "Manage saved backups, sign payments offline, and check requests or signatures by hand. Most people never need this page.":
    "저장된 백업을 관리하고, 결제를 오프라인으로 서명하고, 요청이나 서명을 직접 확인합니다. 대부분은 이 페이지가 필요 없습니다.",
  "Saved backups": "저장된 백업",
  "Encrypted backups stored in this browser.":
    "이 브라우저에 저장된 암호화 백업입니다.",
  Backup: "백업",
  "Download backup": "백업 다운로드",
  "Restore from a file": "파일로 복원",
  "Backup file": "백업 파일",
  Password: "비밀번호",
  "Restore and unlock": "복원하고 열기",
  "Post-quantum check": "양자내성 서명 확인",
  "Sign a random challenge with your unlocked key and verify it with the Arc precompile.":
    "열려 있는 키로 임의의 값을 서명하고 Arc 프리컴파일로 검증합니다.",
  "Run verification": "검증 실행",
  "Offline signing": "오프라인 서명",
  "Sign a payment from the open account into a file, then submit it from any browser with a funded wallet.":
    "열려 있는 계정의 결제를 파일로 서명해 두고, 수수료 잔고가 있는 어느 브라우저에서든 제출합니다.",
  Recipient: "받는 주소",
  "Amount in USDC": "금액 (USDC)",
  "Sign and export": "서명하고 내보내기",
  "Signed file": "서명된 파일",
  "Check and submit": "확인하고 제출",
  "Vault request by ID": "ID로 Vault 요청 찾기",
  "Look up, execute or cancel any queued withdrawal.":
    "대기 중인 출금을 조회, 실행하거나 취소합니다.",
  "Request ID": "요청 ID",
  Read: "조회",
  Execute: "실행",
  "Sign cancellation": "취소 서명",
};

// Messages thrown or returned by code: whole strings or prefixes ending in a space.
const MSG: Record<string, string> = {
  "Incorrect password or damaged backup.":
    "비밀번호가 틀렸거나 백업 파일이 손상되었습니다.",
  "The operation failed for an operation-specific reason":
    "비밀번호가 틀렸거나 백업 파일이 손상되었습니다.",
  "This backup is from an older version and cannot be used.":
    "이전 버전의 백업이라 사용할 수 없습니다.",
  "Expected digest": "32바이트 다이제스트가 필요합니다",
  "Choose a valid file.": "올바른 파일을 선택하세요.",
  "Arc rejected the signature": "Arc가 서명을 거부했습니다",
  "Unknown account implementation.": "알 수 없는 계정 구현입니다.",
  "Receipt unavailable or failed: ": "영수증이 없거나 실패했습니다: ",
  "Signed file exported. Request ID: ": "서명 파일을 내보냈습니다. 요청 ID: ",
  "Invalid bundle domain or digest":
    "서명 파일의 도메인 또는 다이제스트가 올바르지 않습니다",
  "Invalid unsigned integer": "올바르지 않은 정수 값입니다",
  "Invalid hybrid signatures": "하이브리드 서명이 올바르지 않습니다",
  "Invalid bundle format": "서명 파일 형식이 올바르지 않습니다",
  "Wrong backup network": "다른 네트워크의 백업입니다",
  "Account binding mismatch": "백업과 계정이 일치하지 않습니다",
  "Factory runtime mismatch": "팩토리 런타임이 일치하지 않습니다",
  "Missing creation event": "생성 이벤트가 없습니다",
  "Deployment metadata mismatch": "배포 정보가 일치하지 않습니다",
  "Submission cancelled.": "제출을 취소했습니다.",
  "Confirmed ": "확정 ",
  "No pending request": "대기 중인 요청 없음",
  "Withdrawal confirmed ": "출금 확정 ",
  "Arc verified 7,856-byte signature for digest ":
    "Arc가 7,856바이트 서명을 검증했습니다. 다이제스트: ",
  "Working…": "처리 중…",
  "Unexpected RPC network": "예상과 다른 RPC 네트워크입니다",
  "Use at least 12 characters.": "12자 이상 입력하세요.",
  "Passwords do not match.": "비밀번호가 일치하지 않습니다.",
  "Invalid backup": "올바르지 않은 백업입니다",
  "Key mismatch": "키가 일치하지 않습니다",
  "Unlock the backup first": "먼저 지갑을 여세요",
  "Restore the encrypted backup to unlock.": "먼저 지갑을 여세요.",
  "Open your wallet first.": "먼저 지갑을 여세요.",
  "Local verification failed": "로컬 검증에 실패했습니다",
  "Backup downloaded. Keep the file and password safe.":
    "백업을 내려받았습니다. 파일과 비밀번호를 잘 보관하세요.",
  "Select a saved backup first": "먼저 저장된 백업을 선택하세요",
  "Enter a valid address.": "올바른 주소를 입력하세요.",
  "Enter an amount.": "금액을 입력하세요.",
  "Not enough balance.": "잔고가 부족합니다.",
  "Not enough USDC for fees.": "수수료로 쓸 USDC가 부족합니다.",
  "Copied.": "복사했습니다.",
  "Unlocked.": "지갑을 열었습니다.",
  "Locked.": "잠갔습니다.",
  "Locked after five minutes of inactivity.":
    "5분 동안 사용하지 않아 잠갔습니다.",
  "Restored and unlocked.": "복원하고 지갑을 열었습니다.",
  "Sent.": "보냈습니다.",
  "Withdrawal queued.": "출금을 요청했습니다.",
  "Withdrawal executed.": "출금을 실행했습니다.",
  "Withdrawal cancelled.": "출금을 취소했습니다.",
  "Choose an address that uses different keys.":
    "이 지갑과 다른 키를 쓰는 주소를 입력하세요.",
  "This is already the recovery address.":
    "이미 복구 주소로 설정되어 있습니다.",
  "Recovery address change requested.": "복구 주소 변경을 요청했습니다.",
  "Recovery address change cancelled.": "복구 주소 변경을 취소했습니다.",
  "Recovery address updated.": "복구 주소를 바꿨습니다.",
  "Moved to your recovery address.": "전액을 복구 주소로 옮겼습니다.",
  "Moved to your account.": "계정으로 옮겼습니다.",
  "insufficient funds for intrinsic transaction cost":
    "수수료로 쓸 USDC가 부족합니다.",
};

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
let lang: Lang = "en";

export const getLang = () => lang;

/** Inline pair for text rendered from script. */
export const L = (en: string, ko: string) => (lang === "ko" ? ko : en);

/** Translate an app message. Prefix keys keep the value that follows them. */
export function t(en: string): string {
  if (lang === "en") return en;
  if (MSG[en] !== undefined) return MSG[en];
  if (KO[en] !== undefined) return KO[en];
  for (const k of Object.keys(MSG))
    if (k.endsWith(" ") && en.startsWith(k)) return MSG[k] + en.slice(k.length);
  return en;
}

export function applyLang(next: Lang) {
  lang = next;
  document.documentElement.lang = next;
  document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
    if (el.dataset.en === undefined) el.dataset.en = norm(el.innerHTML);
    const en = el.dataset.en;
    const html = next === "ko" ? (KO[en] ?? en) : en;
    if (norm(el.innerHTML) !== html) el.innerHTML = html;
  });
}

/** Static strings that have no Korean entry (used by tests). */
export function missingKeys(): string[] {
  return [...document.querySelectorAll<HTMLElement>(SELECTOR)]
    .map((el) => el.dataset.en ?? norm(el.innerHTML))
    .filter((k) => k && !(k in KO));
}

export function initialLang(): Lang {
  const saved = localStorage.lang;
  if (saved === "en" || saved === "ko") return saved;
  return navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export { KO, MSG };
