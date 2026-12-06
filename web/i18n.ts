// UI language. English text in index.html is the source; KO maps it to Korean.
export type Lang = "en" | "ko";

const SELECTOR = [
  "nav a",
  ".network",
  "#home h1, #home h2, #home h3, #home p, #home dt, #home dd",
  ".features b, .features span",
  ".intro p, .intro h1, .card h2, .card > p",
  ".summary dt, label > span, option, button:not(.icon, [data-set-lang]), a.button",
  "#overview, footer span",
].join(",");

const KO: Record<string, string> = {
  "5042002": "5042002",
  Home: "홈",
  Account: "계정",
  Keys: "키",
  Create: "생성",
  Payments: "결제",
  Playground: "검증",
  "<i></i>Arc Testnet": "<i></i>Arc 테스트넷",
  "Arc Testnet · Experimental": "Arc 테스트넷 · 실험 버전",
  "A USDC account that needs two signatures":
    "서명 두 개가 있어야 움직이는 USDC 계정",
  "Arc PQ Safe is a self-custodial Wallet or Vault for native USDC. Every payment is signed twice: once by your ECDSA wallet and once by a post-quantum SLH-DSA key that never leaves your browser. One signature alone moves nothing.":
    "Arc PQ Safe는 네이티브 USDC를 직접 보관하는 Wallet 또는 Vault입니다. 모든 결제는 두 번 서명됩니다. 한 번은 ECDSA 지갑으로, 한 번은 브라우저 밖으로 나가지 않는 양자내성 SLH-DSA 키로 서명합니다. 서명 하나만으로는 아무것도 옮길 수 없습니다.",
  "Get started": "시작하기",
  "Open an account": "계정 열기",
  "Hybrid authorization": "하이브리드 승인",
  "The contract checks an EIP-712 ECDSA signature and an SLH-DSA-SHA2-128s signature over the same digest.":
    "컨트랙트가 같은 다이제스트에 대한 EIP-712 ECDSA 서명과 SLH-DSA-SHA2-128s 서명을 모두 확인합니다.",
  "Wallet or Vault": "Wallet 또는 Vault",
  "A Wallet transfers immediately. A Vault queues each withdrawal behind a fixed delay you can cancel.":
    "Wallet은 바로 송금합니다. Vault는 출금마다 정해진 대기 시간을 두고, 그동안 취소할 수 있습니다.",
  "No server": "서버 없음",
  "A static page talking to Arc RPC. Keys are generated and encrypted in your browser.":
    "Arc RPC와 직접 통신하는 정적 페이지입니다. 키는 브라우저에서 만들고 암호화합니다.",
  "How to use it": "사용 방법",
  "Seven steps, from an empty browser to a settled payment.":
    "빈 브라우저에서 결제 완료까지 7단계입니다.",
  "Prepare a browser wallet": "브라우저 지갑 준비",
  'Add Arc Testnet to an EIP-1193 wallet such as MetaMask, then get test USDC from the <a href="https://faucet.circle.com/" rel="noreferrer">Circle faucet</a>. This wallet pays gas and becomes the ECDSA signer of your account.':
    'MetaMask 같은 EIP-1193 지갑에 Arc 테스트넷을 추가하고, <a href="https://faucet.circle.com/" rel="noreferrer">Circle faucet</a>에서 테스트 USDC를 받으세요. 이 지갑이 가스비를 내고 계정의 ECDSA 서명자가 됩니다.',
  "Chain ID": "체인 ID",
  RPC: "RPC",
  "https://rpc.testnet.arc.io": "https://rpc.testnet.arc.io",
  Currency: "통화",
  "USDC, 18 decimals": "USDC, 소수점 18자리",
  "Generate your post-quantum key": "양자내성 키 만들기",
  "Create the account": "계정 만들기",
  "Fund it": "입금하기",
  'Open <a href="#/accounts">Account</a> to see the address and balance. On <a href="#/payments">Payments</a>, enter an amount and click <b>Deposit from gas wallet</b>, or send test USDC to the account address from anywhere.':
    '<a href="#/accounts">계정</a> 탭에서 주소와 잔고를 확인합니다. <a href="#/payments">결제</a> 탭에서 금액을 입력하고 <b>가스 지갑에서 입금</b>을 누르거나, 다른 곳에서 계정 주소로 테스트 USDC를 보내도 됩니다.',
  "Sign a payment": "결제 서명",
  'On <a href="#/payments">Payments</a>, enter a recipient and amount and click <b>Sign payment and export bundle</b>. Your wallet signs the EIP-712 intent, the unlocked key adds the SLH-DSA signature, and a public bundle file is downloaded.':
    '<a href="#/payments">결제</a> 탭에서 받는 주소와 금액을 입력하고 <b>결제 서명 후 번들 내보내기</b>를 누르세요. 지갑이 EIP-712 내용을 서명하고, 잠금 해제된 키가 SLH-DSA 서명을 더한 뒤, 공개 번들 파일이 내려받아집니다.',
  "Submit it": "제출하기",
  "Select the bundle under <b>Signed bundle</b> and click <b>Simulate and submit bundle</b>. Review the decoded details first. Any funded wallet can pay this fee, so signing and submitting can happen on different machines.":
    "<b>서명된 번들</b>에서 파일을 선택하고 <b>시뮬레이션 후 번들 제출</b>을 누르세요. 해석된 내용을 먼저 확인하세요. 잔고가 있는 어떤 지갑이든 수수료를 낼 수 있어서, 서명과 제출을 서로 다른 기기에서 해도 됩니다.",
  "Vault only: execute or cancel": "Vault 전용: 실행 또는 취소",
  "A Vault payment is queued, not sent. Paste the request ID under <b>Vault requests</b> and click <b>Read request</b> to see its window. After the delay, click <b>Execute withdrawal</b>. To stop it, click <b>Sign cancellation and export</b> and submit that bundle. Requests expire seven days after the delay.":
    "Vault 결제는 바로 보내지지 않고 대기열에 들어갑니다. <b>Vault 요청</b>에 요청 ID를 붙여넣고 <b>요청 조회</b>를 누르면 실행 가능한 기간이 보입니다. 대기 시간이 지나면 <b>출금 실행</b>을 누르세요. 멈추려면 <b>취소 서명 후 내보내기</b>를 누르고 그 번들을 제출합니다. 요청은 대기 시간이 끝나고 7일 뒤 만료됩니다.",
  "Before you put money in": "입금하기 전에",
  'Withdrawals need both keys. Losing the encrypted backup, its password or the ECDSA wallet locks the funds for good, and no one can recover them. This is experimental software on a testnet; use test USDC only. You can check the post-quantum key at any time in the <a href="#/playground">Playground</a>.':
    '출금에는 두 키가 모두 필요합니다. 암호화 백업, 그 비밀번호, ECDSA 지갑 중 하나라도 잃으면 자금은 영구히 잠기고 누구도 되찾을 수 없습니다. 테스트넷용 실험 소프트웨어이니 테스트 USDC만 쓰세요. 양자내성 키는 언제든 <a href="#/playground">검증</a> 탭에서 확인할 수 있습니다.',
  "01 / Account": "01 / 계정",
  "Account overview": "계정 개요",
  "Native USDC held by a hybrid ECDSA and SLH-DSA account. Experimental, testnet only.":
    "ECDSA와 SLH-DSA 하이브리드 계정이 보관하는 네이티브 USDC입니다. 실험 버전이며 테스트넷 전용입니다.",
  "Native balance": "네이티브 잔고",
  Policy: "정책",
  Authorization: "승인 방식",
  "Saved accounts": "저장된 계정",
  "Vault or Wallet address": "Vault 또는 Wallet 주소",
  "Read account": "계정 조회",
  "Select an account to view its native USDC balance.":
    "계정을 선택하면 네이티브 USDC 잔고가 표시됩니다.",
  "Gas wallet": "가스 지갑",
  "An EIP-1193 wallet pays gas for deployments and deposits.":
    "배포와 입금 가스비는 EIP-1193 지갑이 냅니다.",
  "Connect gas wallet": "가스 지갑 연결",
  "Account activity": "계정 활동",
  "Recent activity": "최근 활동",
  "Previous 1,000 blocks": "이전 1,000블록",
  "02 / Keys": "02 / 키",
  "Signing keys": "서명 키",
  Unlock: "잠금 해제",
  Lock: "잠그기",
  "03 / Create": "03 / 생성",
  "Create account": "계정 생성",
  "Account policy": "계정 정책",
  Vault: "Vault",
  Wallet: "Wallet",
  "Vault delay": "Vault 대기 시간",
  "24 hours": "24시간",
  "1 hour": "1시간",
  Immediate: "즉시",
  "Deploy account": "계정 배포",
  "04 / Payments": "04 / 결제",
  "Native USDC": "네이티브 USDC",
  "Payments are signed offline into a bundle, then simulated and submitted by any gas wallet.":
    "결제는 오프라인에서 번들로 서명한 뒤, 어떤 가스 지갑으로든 시뮬레이션하고 제출합니다.",
  Sign: "서명",
  "Amount in USDC": "금액 (USDC)",
  "Deposit from gas wallet": "가스 지갑에서 입금",
  Recipient: "받는 주소",
  "Sign payment and export bundle": "결제 서명 후 번들 내보내기",
  Submit: "제출",
  "Signed bundle": "서명된 번들",
  "Simulate and submit bundle": "시뮬레이션 후 번들 제출",
  "Vault requests": "Vault 요청",
  "Queued amounts are unreserved. Execution expires seven days after the delay.":
    "대기 중인 금액은 따로 묶여 있지 않습니다. 실행은 대기 시간이 끝나고 7일 뒤 만료됩니다.",
  "Request ID": "요청 ID",
  "Read request": "요청 조회",
  "Execute withdrawal": "출금 실행",
  "Sign cancellation and export": "취소 서명 후 내보내기",
  "05 / Playground": "05 / 검증",
  "Verify a PQ signature": "PQ 서명 검증",
  "Sign a fresh challenge with the unlocked key and verify it against the Arc precompile.":
    "잠금 해제된 키로 새 챌린지를 서명하고 Arc 프리컴파일로 검증합니다.",
  "Run verification": "검증 실행",
  "Arc PQ Safe": "Arc PQ Safe",
  "ECDSA + SLH-DSA": "ECDSA + SLH-DSA",
  'Open <a href="#/keys">Keys</a>, enter a password and click <b>Generate new key</b>. The key is saved encrypted in this browser and listed under <b>Saved keys</b>. Click <b>Download backup</b> and keep the file with the password, then click <b>Unlock</b>.':
    '<a href="#/keys">키</a> 탭에서 비밀번호를 입력하고 <b>새 키 만들기</b>를 누르세요. 키는 이 브라우저에 암호화되어 저장되고 <b>저장된 키</b> 목록에 나타납니다. <b>백업 다운로드</b>로 파일을 받아 비밀번호와 함께 보관한 뒤 <b>잠금 해제</b>를 누르세요.',
  'Open <a href="#/create">Create</a>. Pick <b>Wallet</b> for immediate transfers or <b>Vault</b> with a 24 hour, 1 hour or zero delay, then click <b>Deploy account</b> and confirm in your wallet. The account backup is saved in this browser; download it from <a href="#/keys">Keys</a>.':
    '<a href="#/create">생성</a> 탭에서 바로 송금하는 <b>Wallet</b>이나, 24시간·1시간·즉시 중 대기 시간을 고른 <b>Vault</b>를 선택하세요. <b>계정 배포</b>를 누르고 지갑에서 승인합니다. 계정 백업은 이 브라우저에 저장되며, <a href="#/keys">키</a> 탭에서 내려받을 수 있습니다.',
  "Your post-quantum key is saved encrypted in this browser. Download a backup and keep your ECDSA wallet: losing either key prevents withdrawals.":
    "양자내성 키는 이 브라우저에 암호화되어 저장됩니다. 백업을 내려받고 ECDSA 지갑도 잘 보관하세요. 둘 중 하나라도 잃으면 출금할 수 없습니다.",
  Password: "비밀번호",
  "Encrypts new keys and unlocks saved ones. At least 12 characters.":
    "새 키를 암호화하고 저장된 키를 잠금 해제할 때 씁니다. 12자 이상.",
  "Generate new key": "새 키 만들기",
  "Saved in this browser": "이 브라우저에 저장됨",
  "Saved keys": "저장된 키",
  "Download backup": "백업 다운로드",
  "Keys stay encrypted in this browser. Clearing site data or switching browsers removes them, so download a backup and keep it with the password.":
    "키는 이 브라우저에 암호화된 채로 저장됩니다. 사이트 데이터를 지우거나 브라우저를 바꾸면 사라지니, 백업을 내려받아 비밀번호와 함께 보관하세요.",
  "Restore from a backup file": "백업 파일로 복원",
  "Backup file": "백업 파일",
  "Unlock file": "파일로 잠금 해제",
  "Unlock your key first. A connected EOA pays deployment gas and becomes the ECDSA signer.":
    "먼저 키를 잠금 해제하세요. 연결된 EOA가 배포 가스비를 내고 ECDSA 서명자가 됩니다.",
};

// Dynamic messages: whole strings or prefixes followed by a value.
const MSG: Record<string, string> = {
  "You have keys that are not backed up. If browser data is cleared, they cannot be recovered.":
    "백업하지 않은 키가 있습니다. 브라우저 데이터가 지워지면 복구할 수 없습니다.",
  "Incorrect password or damaged backup.":
    "비밀번호가 틀렸거나 백업 파일이 손상되었습니다.",
  "Expected digest": "32바이트 다이제스트가 필요합니다",
  "Account ": "계정 ",
  "Choose a valid file.": "올바른 파일을 선택하세요.",
  "Select an address under Account.": "계정 탭에서 주소를 선택하세요.",
  "Account: ": "계정: ",
  "An EIP-1193 wallet is required.": "EIP-1193 지갑이 필요합니다.",
  "Select Arc Testnet": "지갑에서 Arc 테스트넷을 선택하세요",
  "Unlock a backup first.": "먼저 백업으로 잠금 해제하세요.",
  "Arc rejected the signature": "Arc가 서명을 거부했습니다",
  "Unknown account implementation.": "알 수 없는 계정 구현입니다.",
  "Submitted ": "제출됨 ",
  "Receipt unavailable or failed: ": "영수증이 없거나 실패했습니다: ",
  "Unlock the registered PQ key and connect its paired ECDSA signer.":
    "등록된 PQ 키를 잠금 해제하고 짝이 되는 ECDSA 서명자를 연결하세요.",
  "Signed bundle exported. Request ID: ":
    "서명된 번들을 내보냈습니다. 요청 ID: ",
  "Invalid bundle domain or digest":
    "번들의 도메인 또는 다이제스트가 올바르지 않습니다",
  "Invalid unsigned integer": "올바르지 않은 정수 값입니다",
  "Invalid hybrid signatures": "하이브리드 서명이 올바르지 않습니다",
  "Invalid bundle format": "번들 형식이 올바르지 않습니다",
  "Select a saved account": "저장된 계정 선택",
  "Wrong backup network": "다른 네트워크의 백업입니다",
  "Account binding mismatch": "백업과 계정이 일치하지 않습니다",
  "PQ key: ": "PQ 키: ",
  "Unlocked for five minutes.": "5분 동안 잠금 해제되었습니다.",
  "Beginning of chain reached.": "체인의 처음에 도달했습니다.",
  "Deposit · ": "입금 · ",
  "Blocks ": "블록 ",
  "No events": "이벤트 없음",
  "Select a saved account first": "먼저 저장된 계정을 선택하세요",
  "Gas wallet: ": "가스 지갑: ",
  "Locked.": "잠겼습니다.",
  "Vault · Timelocked withdrawal": "Vault · 시간 잠금 출금",
  "Wallet · Immediate transfer": "Wallet · 즉시 송금",
  "Nonce ": "논스 ",
  "Factory runtime mismatch": "팩토리 런타임이 일치하지 않습니다",
  "Missing creation event": "생성 이벤트가 없습니다",
  "Deployment metadata mismatch": "배포 메타데이터가 일치하지 않습니다",
  "Deployed ": "배포 완료 ",
  "Deposit confirmed ": "입금 확정 ",
  "Submission cancelled.": "제출을 취소했습니다.",
  "Confirmed ": "확정 ",
  "No pending request": "대기 중인 요청 없음",
  Timelocked: "대기 중",
  Expired: "만료됨",
  "Ready to execute": "실행 가능",
  "Executable ": "실행 가능 시각 ",
  "Expires ": "만료 시각 ",
  "Withdrawal confirmed ": "출금 확정 ",
  "Arc verified 7,856-byte signature for digest ":
    "Arc가 7,856바이트 서명을 검증했습니다. 다이제스트: ",
  "Working…": "처리 중…",
  "Unexpected RPC network": "예상과 다른 RPC 네트워크입니다",
  "Use at least 12 characters.": "12자 이상 입력하세요.",
  "Invalid backup": "올바르지 않은 백업입니다",
  "Key mismatch": "키가 일치하지 않습니다",
  "Unlock the backup first": "먼저 백업으로 잠금 해제하세요",
  "Restore the encrypted backup to unlock.":
    "암호화 백업을 불러와 잠금 해제하세요.",
  "Local verification failed": "로컬 검증에 실패했습니다",
  "Key saved in this browser. Download a backup now: clearing site data or switching browsers loses it.":
    "키를 이 브라우저에 저장했습니다. 지금 백업을 내려받으세요. 사이트 데이터를 지우거나 브라우저를 바꾸면 사라집니다.",
  "Backup downloaded. Keep the file and password safe.":
    "백업을 내려받았습니다. 파일과 비밀번호를 잘 보관하세요.",
  "Account backup saved in this browser. Download it from Keys.":
    "계정 백업을 이 브라우저에 저장했습니다. 키 탭에서 내려받으세요.",
  "Select a saved key first": "먼저 저장된 키를 선택하세요",
  "not backed up": "백업 안 됨",
  "Key ": "키 ",
  "No saved keys": "저장된 키 없음",
};

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
let lang: Lang = "en";

export const getLang = () => lang;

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
    if (el.dataset.en === undefined) {
      const key = norm(el.innerHTML);
      if (!(key in KO)) return;
      el.dataset.en = key;
    }
    const en = el.dataset.en,
      ko = KO[en],
      now = norm(el.innerHTML);
    // Leave elements whose content the app has since replaced.
    if (now !== en && now !== ko) return;
    const html = next === "ko" ? ko : en;
    if (now !== html) el.innerHTML = html;
  });
}

/** Keys found in the page that have no Korean entry (used by tests). */
export function missingKeys(): string[] {
  return [...document.querySelectorAll<HTMLElement>(SELECTOR)]
    .map((el) => el.dataset.en ?? norm(el.innerHTML))
    .filter((k) => k && !(k in KO) && !/^[—\d]/.test(k));
}

export function initialLang(): Lang {
  const saved = localStorage.lang;
  if (saved === "en" || saved === "ko") return saved;
  return navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export { KO, MSG };
