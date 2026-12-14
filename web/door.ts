// Hero mini game: the blast door rolls open only when both keys are on. The
// Q-Day button plays an attacker who has forged the ECDSA key and nothing else.
import { L } from "./i18n.ts";
import art from "./blast-door.svg?raw";

const root = document.getElementById("door");
const keys = { ec: false, pq: false };
let attack: "" | "forged" | "blocked" = "";
let timers: number[] = [];

function message() {
  if (attack === "forged")
    return L(
      "Q-DAY. Attacker forged the ECDSA key…",
      "Q-DAY 발생. 공격자가 ECDSA 열쇠를 위조했습니다…",
    );
  if (attack === "blocked")
    return L(
      "ACCESS DENIED. No SLH-DSA key. The bunker holds.",
      "접근 거부. SLH-DSA 열쇠가 없습니다. 벙커는 무사합니다.",
    );
  if (keys.ec && keys.pq)
    return L("BOTH KEYS VALID. Door opening.", "두 열쇠 확인. 문을 엽니다.");
  if (keys.ec || keys.pq)
    return L(
      "1 of 2 keys. Door stays shut.",
      "열쇠 1/2. 문은 열리지 않습니다.",
    );
  return L("LOCKED. Turn on both keys.", "잠김. 열쇠 두 개를 모두 켜보세요.");
}

function update() {
  root.classList.toggle("open", !attack && keys.ec && keys.pq);
  root.classList.toggle("alarm", attack === "blocked");
  root.querySelector(".door-screen").textContent = message();
  for (const k of ["ec", "pq"] as const) {
    const b = root.querySelector<HTMLButtonElement>(`[data-key="${k}"]`);
    b.setAttribute("aria-pressed", String(keys[k]));
    b.disabled = attack === "forged";
  }
}

export function renderDoor() {
  root.innerHTML = `
    <p class="door-screen" role="status"></p>
    ${art}
    <div class="door-panel">
      <button type="button" data-key="ec"><i></i><span>ECDSA<small>${L("Key 1 · classic", "열쇠 1 · 기존 방식")}</small></span></button>
      <button type="button" data-key="pq"><i></i><span>SLH-DSA<small>${L("Key 2 · post-quantum", "열쇠 2 · 양자내성")}</small></span></button>
      <button type="button" class="door-attack">${L("Simulate a Q-Day attack", "Q-Day 공격 실행해 보기")}</button>
    </div>`;
  update();
}

root.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  timers.forEach(clearTimeout);
  timers = [];
  const key = b.dataset.key as "ec" | "pq" | undefined;
  if (key) {
    // Leaving the attack also drops the forged key.
    if (attack) keys.ec = keys.pq = false;
    attack = "";
    keys[key] = !keys[key];
  } else {
    // An open door has to roll shut before the attacker tries it.
    const wait = keys.ec && keys.pq ? 2000 : 0;
    attack = "forged";
    keys.ec = keys.pq = false;
    timers.push(
      window.setTimeout(() => {
        keys.ec = true;
        update();
      }, wait + 900),
      window.setTimeout(() => {
        attack = "blocked";
        update();
      }, wait + 2100),
    );
  }
  update();
});
