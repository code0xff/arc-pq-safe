// UI language. Static English text in index.html (elements marked data-t) is
// the source and KO maps it to Korean. Text rendered from script uses L(en, ko)
// or t() for messages that can come from several places.
export type Lang = "en" | "ko";

const SELECTOR = "[data-t]";

const KO: Record<string, string> = {
  Home: "홈",
  Wallet: "지갑",
  Advanced: "고급",
  "Switch light or dark": "밝은 화면 / 어두운 화면",
  "<i></i>Arc Testnet": "<i></i>Arc 테스트넷",
  "Arc Testnet · Experimental": "Arc 테스트넷 · 실험 버전",
  "A wallet with two keys": "열쇠가 두 개인 지갑",
  "Arc + Quantum = ArQ": "Arc + Quantum(양자) = ArQ",
  "Independent project, not affiliated with Circle or Arc.":
    "Circle, Arc와 관계없는 독립 프로젝트입니다.",
  "One is ECDSA, the key wallets use today. The other is SLH-DSA, made to hold up against quantum computers. USDC leaves your account only when both have signed. You can try it on Arc Testnet.":
    "하나는 지금 지갑들이 쓰는 ECDSA, 다른 하나는 양자컴퓨터에 대비한 SLH-DSA입니다. 둘 다 서명해야 USDC가 나갑니다. Arc 테스트넷에서 써볼 수 있습니다.",
  "Open wallet": "지갑 열기",
  "How it works": "작동 방식",
  Balance: "잔고",
  "How it differs from an ordinary wallet": "일반 지갑과 다른 점",
  "The address looks the same. The rule for moving the money is different.":
    "주소는 똑같이 생겼습니다. 돈을 꺼낼 수 있는 조건이 다릅니다.",
  "What this does not protect": "보호되지 않는 것",
  "The fee address is an ordinary ECDSA address. Keep only a little USDC in it.":
    "수수료 주소는 일반 ECDSA 주소입니다. 조금만 넣어 두세요.",
  "An account contract cannot protect Arc itself, for example how blocks are agreed.":
    "블록 합의처럼 Arc 체인 자체에서 생기는 문제는 막지 못합니다.",
  "Someone with your backup file and password has both keys.":
    "백업 파일과 비밀번호를 같이 잃으면 두 키가 모두 넘어갑니다.",
  "Both signatures are checked": "서명 두 개를 모두 확인",
  "For every payment the contract checks an EIP-712 ECDSA signature and an SLH-DSA-SHA2-128s signature. If either is missing, it refuses.":
    "결제할 때마다 컨트랙트가 EIP-712 ECDSA 서명과 SLH-DSA-SHA2-128s 서명을 확인합니다. 하나라도 없으면 거부합니다.",
  "Wallet or Vault": "Wallet 또는 Vault",
  "A Wallet pays right away. A Vault waits 1 or 24 hours before each withdrawal. During that time you can cancel it or move the balance to your recovery address.":
    "Wallet은 바로 보냅니다. Vault는 출금마다 1시간이나 24시간을 기다립니다. 그 사이에 취소하거나 잔고를 복구 주소로 옮길 수 있습니다.",
  "Runs in the browser": "설치 없이 브라우저에서",
  "There is no extension to install and no server of ours. The page connects to Arc directly. Keys are stored encrypted in this browser.":
    "확장 프로그램이 필요 없고 따로 운영하는 서버도 없습니다. 페이지가 Arc에 바로 연결됩니다. 키는 암호화해서 이 브라우저에 저장합니다.",
  "Getting started": "시작하는 방법",
  "It takes a few minutes.": "몇 분이면 됩니다.",
  "Set a password": "비밀번호 정하기",
  "Two keys are created and encrypted with this password. You need it each time you open the wallet.":
    "키 두 개를 만들어 이 비밀번호로 암호화합니다. 지갑을 열 때마다 필요합니다.",
  "Add test USDC for fees": "수수료용 테스트 USDC 받기",
  "Arc charges fees in USDC. Get free test USDC from the Circle faucet and send it to your fee address.":
    "Arc는 수수료를 USDC로 받습니다. Circle faucet에서 무료 테스트 USDC를 받아 수수료 주소로 보내세요.",
  "Choose Wallet or Vault": "Wallet 또는 Vault 고르기",
  "A Wallet sends right away, a Vault waits first. Your choice is deployed on Arc as a contract.":
    "바로 보내려면 Wallet, 대기 시간을 두려면 Vault를 고르세요. 고른 계정이 Arc에 컨트랙트로 배포됩니다.",
  "Save your backup": "백업 저장하기",
  "Download the backup file. You need it and your password to open the wallet in another browser.":
    "백업 파일을 내려받으세요. 다른 브라우저에서 지갑을 열려면 이 파일과 비밀번호가 필요합니다.",
  "Please note": "주의할 점",
  "Clearing this site's browser data deletes your keys. Without the backup file and password the funds cannot be recovered, by us or anyone else. This is experimental software, so use test USDC only.":
    "브라우저에서 사이트 데이터를 지우면 키도 지워집니다. 백업 파일과 비밀번호가 없으면 아무도 복구할 수 없습니다. 실험용 소프트웨어이니 테스트 USDC만 쓰세요.",
  "Tools and backups": "도구와 백업",
  "Saved backups, offline signing, and manual checks of requests and signatures. You can use the wallet without this page.":
    "저장된 백업, 오프라인 서명, 요청과 서명 확인 기능이 있습니다. 평소에는 쓸 일이 없습니다.",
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
  "Open this page over HTTPS to use the wallet.":
    "지갑을 쓰려면 HTTPS 주소로 접속하세요.",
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
  // English is the default; Korean is used once the visitor picks it.
  return "en";
}

export { KO, MSG };
