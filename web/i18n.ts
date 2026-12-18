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
  "A bunker for your assets in the quantum age":
    "양자컴퓨터 시대, 내\u00a0자산을 위한 벙커",
  "Arc + Quantum = ArQ": "Arc + Quantum(양자) = ArQ",
  "An independent project, not affiliated with Circle or Arc.":
    "Circle이나 Arc와 관계없이 만든 독립 프로젝트입니다.",
  "Sending USDC from this wallet takes two signatures. One is ECDSA, which most wallets use today. The other is SLH-DSA, which is designed to withstand attacks by quantum computers. You can try it yourself on Arc Testnet.":
    "이 지갑에서 USDC를 보내려면 서명이 두 개 필요합니다. 하나는 지금 대부분의 지갑이 쓰는 ECDSA이고, 다른 하나는 양자컴퓨터 공격에 견디도록 만들어진 SLH-DSA입니다. Arc 테스트넷에서 직접 사용해 볼 수 있습니다.",
  "Open wallet": "지갑 열기",
  "How it works": "작동 방식",
  Balance: "잔고",
  "How it differs from an ordinary wallet": "일반 지갑과 다른 점",
  "The address looks like any other, but sending money from it requires different signatures.":
    "주소는 일반 지갑과 똑같이 생겼지만, 돈을 보낼 때 확인하는 서명이 다릅니다.",
  "What this wallet cannot protect you from": "이 지갑이 보호하지 못하는 것",
  "The fee address is an ordinary ECDSA address, so it is best to keep only a little USDC there.":
    "수수료 주소는 일반 ECDSA 주소이므로 USDC를 조금만 넣어 두는 것이 좋습니다.",
  "It cannot prevent problems in the Arc chain itself, such as how blocks are agreed on.":
    "블록 합의처럼 Arc 체인 자체에서 생기는 문제는 막을 수 없습니다.",
  "Anyone who gets both your backup file and your password can use both keys.":
    "다른 사람이 백업 파일과 비밀번호를 모두 알게 되면 두 키를 다 사용할 수 있습니다.",
  "Both signatures are checked": "두 서명을 모두 확인합니다",
  "The contract checks an EIP-712 ECDSA signature and an SLH-DSA-SHA2-128s signature for every payment. If either one is missing, the money does not move.":
    "결제할 때마다 컨트랙트가 EIP-712 ECDSA 서명과 SLH-DSA-SHA2-128s 서명을 함께 확인합니다. 둘 중 하나라도 없으면 돈이 나가지 않습니다.",
  "Wallet or Vault": "Wallet 또는 Vault",
  "A Wallet sends payments right away. A Vault waits between 1 hour and 7 days after you request a withdrawal, and until then you can cancel it or move the balance to your recovery address.":
    "Wallet은 결제하면 바로 송금됩니다. Vault는 출금을 요청한 뒤 정해 둔 시간(1시간에서 7일 사이)을 기다려야 하며, 그동안 출금을 취소하거나 잔고를 복구 주소로 옮길 수 있습니다.",
  "Runs in the browser": "브라우저에서 바로 사용합니다",
  "You do not need to install an extension, and we do not run a server. This page connects directly to Arc, and your keys are stored encrypted in your browser.":
    "확장 프로그램을 설치할 필요가 없고, 저희가 따로 운영하는 서버도 없습니다. 이 페이지가 Arc에 직접 연결되며 키는 암호화된 상태로 브라우저에 저장됩니다.",
  "Getting started": "시작하는 방법",
  "Creating a wallet takes a few minutes.":
    "지갑을 만드는 데 몇 분 정도 걸립니다.",
  "Set a password": "비밀번호 정하기",
  "The wallet creates two keys and encrypts them with this password. You will enter it each time you open the wallet.":
    "지갑이 키 두 개를 만들고 이 비밀번호로 암호화합니다. 지갑을 열 때마다 이 비밀번호를 입력하게 됩니다.",
  "Add test USDC for fees": "수수료용 테스트 USDC 받기",
  "Fees on Arc are paid in USDC. Get free test USDC from the Circle faucet and send it to your fee address.":
    "Arc에서는 수수료를 USDC로 냅니다. Circle faucet에서 무료 테스트 USDC를 받아 수수료 주소로 보내 주세요.",
  "Choose Wallet or Vault": "Wallet 또는 Vault 고르기",
  "Choose a Wallet to send right away, or a Vault to add a waiting period before withdrawals. The account is deployed on Arc as a contract.":
    "바로 송금하려면 Wallet을, 출금 전에 대기 시간을 두려면 Vault를 선택하세요. 선택한 계정이 Arc에 컨트랙트로 배포됩니다.",
  "Save your backup": "백업 저장하기",
  "Download the backup file and keep it somewhere safe. To open the wallet in another browser, you need this file and your password.":
    "백업 파일을 내려받아 보관해 주세요. 다른 브라우저에서 지갑을 열려면 이 파일과 비밀번호가 필요합니다.",
  "Before you use it": "사용하기 전에 확인해 주세요",
  "If you clear this site's data in your browser, your keys are deleted too. Without the backup file and password, nobody can recover them, including us. This is still experimental, so please use test USDC only.":
    "브라우저에서 사이트 데이터를 지우면 저장된 키도 함께 지워집니다. 백업 파일과 비밀번호가 없으면 저희를 포함해 누구도 복구할 수 없습니다. 아직 실험 단계이니 테스트 USDC로만 사용해 주세요.",
  "Recovery wallet": "복구 지갑",
  "Protect a Vault from its recovery wallet": "복구 지갑으로 Vault 지키기",
  "Use this page with the wallet set as a Vault's recovery address. If the Vault's keys are stolen, you can cancel anything that is waiting and move the whole balance to this wallet. The recovery wallet needs a little USDC on Arc Testnet for fees.":
    "Vault의 복구 주소로 정해 둔 지갑으로 이 페이지를 사용합니다. Vault의 키를 도난당했다면 대기 중인 출금과 변경을 모두 취소하고, 전액을 이 지갑으로 옮길 수 있습니다. 수수료로 쓸 Arc 테스트넷 USDC가 복구 지갑에 조금 있어야 합니다.",
  "Signatures and backups": "서명과 백업",
  "Test a post-quantum signature made with your own key, and manage your wallet backups.":
    "내 키로 만든 양자내성 서명을 테스트하고, 지갑 백업을 관리합니다.",
  "Your wallet is not open, so some buttons are turned off. You only need a password to create one.":
    "지갑이 열려 있지 않아서 일부 버튼을 사용할 수 없습니다. 지갑이 없다면 비밀번호만 정해서 바로 만들 수 있습니다.",
  "SLH-DSA signature test": "SLH-DSA 서명 테스트",
  "Your keys": "내 키",
  "Your smart account accepts a payment only when both keys have signed it. Public keys are shown here. Secret keys stay encrypted in this browser.":
    "스마트 계정은 두 키가 모두 서명한 결제만 받아들입니다. 여기에는 공개키만 보여 줍니다. 비밀키는 이 브라우저에 암호화된 채로 남아 있습니다.",
  "Your wallet signs a random message with its SLH-DSA key, and Arc verifies the signature. The same signature is then sent with one character changed, and Arc refuses it.":
    "지갑의 SLH-DSA 키로 임의의 메시지에 서명하고, Arc에서 그 서명을 검증합니다. 이어서 서명의 한 글자를 바꿔 다시 보내면 Arc가 거절합니다.",
  "Sign and check": "서명하고 확인하기",
  "No money moves, and there is no fee.":
    "돈이 움직이지 않고 수수료도 들지 않습니다.",
  "Sign a message with the SLH-DSA key": "SLH-DSA 키로 메시지에 서명",
  "Arc checks the signature": "Arc가 서명 확인",
  "Arc checks it with one character changed": "한 글자를 바꾼 서명 확인",
  "Signature size": "서명 크기",
  "65 bytes": "65바이트",
  "7,856 bytes": "7,856바이트",
  "A post-quantum signature is about 120 times larger. The wallet handles this for you, but network fees are higher.":
    "양자내성 서명은 약 120배 더 큽니다. 지갑이 알아서 처리하지만, 그만큼 네트워크 수수료는 더 듭니다.",
  "Save a backup": "백업 저장",
  "You need this file and your password to open the wallet in another browser, or after clearing browser data.":
    "다른 브라우저에서 지갑을 열거나 브라우저 데이터를 지운 뒤 다시 열려면 이 파일과 비밀번호가 필요합니다.",
  "Wallet in this browser": "이 브라우저에 있는 지갑",
  "Download backup": "백업 다운로드",
  "Restore from a backup": "백업으로 복원하기",
  "Open a wallet you made in another browser with its backup file.":
    "다른 브라우저에서 만든 지갑을 백업 파일로 열 수 있습니다.",
  "Backup file": "백업 파일",
  Password: "비밀번호",
  "Restore and unlock": "복원하고 열기",
  "Developer tools": "개발자 도구",
  "Offline signing and Vault requests. You do not need these for everyday use.":
    "오프라인 서명과 Vault 요청 기능입니다. 평소에는 필요하지 않습니다.",
  "Offline signing": "오프라인 서명",
  "Sign a payment now and send it later, even from another browser. Whoever sends it pays the fee, but cannot change the recipient or the amount. The file expires 15 minutes after signing.":
    "지금 서명해 두고 나중에 다른 브라우저에서도 보낼 수 있습니다. 보내는 쪽이 수수료를 내지만 받는 주소나 금액은 바꿀 수 없습니다. 파일은 서명하고 15분이 지나면 만료됩니다.",
  "Create a smart account first to use step 1.":
    "1단계를 사용하려면 먼저 스마트 계정을 만들어 주세요.",
  "1. Sign and save a file": "1. 서명해서 파일로 저장",
  Recipient: "받는 주소",
  "Amount in USDC": "금액 (USDC)",
  "Sign and save file": "서명하고 파일 저장",
  "2. Send the signed file": "2. 서명한 파일 보내기",
  "Signed file": "서명된 파일",
  "Check and send": "확인하고 보내기",
  "Find a Vault withdrawal": "Vault 출금 요청 찾기",
  "Withdrawals you requested in this browser are already on the dashboard. Use this for one requested somewhere else.":
    "이 브라우저에서 요청한 출금은 대시보드에 나옵니다. 다른 곳에서 요청한 출금을 찾을 때 사용하세요.",
  "This works only while a Vault account is open.":
    "Vault 계정이 열려 있을 때만 사용할 수 있습니다.",
  "Request ID": "요청 ID",
  "Look up": "조회",
  "Send now": "지금 보내기",
  "Save a signed cancellation": "취소 서명을 파일로 저장",
};

// Messages thrown or returned by code: whole strings or prefixes ending in a space.
const MSG: Record<string, string> = {
  "This Vault was made before recovery wallets could act. Use the emergency exit in the Vault's own app.":
    "복구 지갑 기능이 생기기 전에 만든 Vault입니다. Vault 주인의 앱에서 비상 탈출을 사용해 주세요.",
  "This wallet is not the recovery address of this Vault.":
    "연결한 지갑이 이 Vault의 복구 주소가 아닙니다.",
  "Trusted address removed.": "신뢰 주소를 삭제했습니다.",
  "Trusted address added.":
    "신뢰 주소를 추가했습니다. 대기 시간이 지나면 사용할 수 있습니다.",
  "Moved everything to the recovery wallet.":
    "전액을 복구 지갑으로 옮겼습니다.",
  "This address is already listed.": "이미 등록된 주소입니다.",
  "Enter a recovery address.": "복구 주소를 입력해 주세요.",
  "Choose a waiting period from 1 hour to 30 days.":
    "대기 시간은 1시간에서 30일 사이로 정해 주세요.",
  "Recipient not trusted": "아직 사용할 수 없는 신뢰 주소입니다.",
  "Only recovery": "복구 주소만 할 수 있는 작업입니다.",
  "No browser wallet found":
    "브라우저 지갑을 찾지 못했습니다. MetaMask 같은 지갑을 설치해 주세요.",
  "Could not read the transfer fee": "전송 수수료를 확인하지 못했습니다.",
  "Circle is not answering right now": "Circle 서버가 지금 응답하지 않습니다.",
  "Arc refused the transfer": "Arc가 전송을 받지 않았습니다.",
  "Transfer not found": "전송 기록을 찾지 못했습니다.",
  "Choose at least one network": "네트워크를 하나 이상 골라 주세요.",
  "No USDC on this network": "이 네트워크에는 USDC가 없습니다.",
  "Not enough USDC to cover the relayer fee":
    "릴레이어 수수료를 내기에 USDC가 부족합니다.",
  "The relayer failed": "릴레이어가 전송하지 못했습니다.",
  "The relay transaction failed": "릴레이어의 전송 거래가 실패했습니다.",
  "Relayer fee too low": "릴레이어 수수료가 너무 낮습니다.",
  "Circle has not confirmed the transfer yet. Try Finish later.":
    "Circle이 아직 전송을 확인하지 않았습니다. 잠시 뒤 '마저 받기'를 눌러 주세요.",
  "USDC arrived from the other network.":
    "다른 네트워크에서 USDC가 도착했습니다.",
  "user rejected action": "브라우저 지갑에서 취소했습니다.",
  "Incorrect password or damaged backup.":
    "비밀번호가 틀렸거나 백업 파일이 손상되었습니다.",
  "The operation failed for an operation-specific reason":
    "비밀번호가 틀렸거나 백업 파일이 손상되었습니다.",
  "This backup is from an older version and cannot be used.":
    "이전 버전의 백업이라 사용할 수 없습니다.",
  "To use the wallet, open this page over HTTPS.":
    "지갑을 사용하려면 HTTPS 주소로 접속해 주세요.",
  "Expected digest": "32바이트 다이제스트가 필요합니다",
  "Choose a valid file.": "올바른 파일을 선택하세요.",
  "Arc rejected the signature": "Arc가 서명을 거부했습니다",
  "Arc accepted a changed signature":
    "Arc가 바뀐 서명을 통과시켰습니다. 결과를 믿을 수 없습니다.",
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
  "This is the account you are sending from. Enter a different address.":
    "지금 돈을 보내는 계정의 주소입니다. 받는 사람의 주소를 입력해 주세요.",
  "This signature has expired or was already used. Try again.":
    "서명이 만료되었거나 이미 사용되었습니다. 다시 시도해 주세요.",
  "The contract did not accept the signatures.":
    "컨트랙트가 서명을 받아들이지 않았습니다.",
  "The contract cannot send to this address.":
    "컨트랙트가 이 주소로는 보낼 수 없습니다.",
  "The transfer failed. Check the address and the balance.":
    "송금하지 못했습니다. 주소와 잔고를 확인해 주세요.",
  "This address cannot be used as the recovery address.":
    "이 주소는 복구 주소로 사용할 수 없습니다.",
  "This withdrawal cannot be sent right now.":
    "지금은 이 출금을 보낼 수 없습니다.",
  "This withdrawal was already sent or cancelled.":
    "이미 보냈거나 취소한 출금입니다.",
  "This change cannot be applied yet.": "아직 이 변경을 적용할 수 없습니다.",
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
