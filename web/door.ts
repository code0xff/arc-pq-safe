// Hero mini game: the blast door rolls open only when both keys are on. The
// red button plays an attacker who has forged the ECDSA key and nothing else.
import { L } from "./i18n.ts";
import { icon } from "./icons.ts";
import interior from "./assets/bunker-interior.avif";
import leaf from "./assets/bunker-door.avif";

// Five lamps on each half of the door frame, one half per key.
const LEFT =
  "M258.1 335.5A152 152 0 0 1 210.7 312.4M187.0 291.1A152 152 0 0 1 159.1 246.3M150.3 215.8A152 152 0 0 1 150.3 163.0M159.1 132.5A152 152 0 0 1 187.0 87.7M210.7 66.4A152 152 0 0 1 258.1 43.3";
const RIGHT =
  "M341.9 43.3A152 152 0 0 1 389.3 66.4M413.0 87.7A152 152 0 0 1 440.9 132.5M449.7 163.0A152 152 0 0 1 449.7 215.8M440.9 246.3A152 152 0 0 1 413.0 291.1M389.3 312.4A152 152 0 0 1 341.9 335.5";
const lamps = (key: string, path: string) =>
  `<g class="lamps ${key}"><path class="glow" d="${path}"/><path class="bulb" d="${path}"/></g>`;

const root = document.getElementById("door");
const keys = { ec: false, pq: false };
let attack: "" | "forged" | "blocked" = "";
let timers: number[] = [];

function message() {
  if (attack === "forged")
    return keys.ec
      ? L(
          "ECDSA key forged. Checking signatures…",
          "ECDSA 키가 위조됐습니다. 서명을 확인하는 중…",
        )
      : L("Forging the ECDSA key…", "ECDSA 키를 위조하는 중…");
  if (attack === "blocked")
    return L(
      "The door stayed shut because the SLH-DSA signature is missing.",
      "SLH-DSA 서명이 없어서 열리지 않았습니다.",
    );
  if (keys.ec && keys.pq)
    return L(
      "Both keys are accepted. The door is opening.",
      "두 키를 모두 확인했습니다. 문이 열립니다.",
    );
  if (keys.ec || keys.pq)
    return keys.ec
      ? L(
          "The ECDSA key is on. The door also needs the SLH-DSA key.",
          "ECDSA 키를 켰습니다. 문을 열려면 SLH-DSA 키도 필요합니다.",
        )
      : L(
          "The SLH-DSA key is on. The door also needs the ECDSA key.",
          "SLH-DSA 키를 켰습니다. 문을 열려면 ECDSA 키도 필요합니다.",
        );
  return L(
    "The door is locked. Turn on both keys to open it.",
    "문이 잠겨 있습니다. 키 두 개를 모두 켜 보세요.",
  );
}

function update() {
  root.classList.toggle("open", !attack && keys.ec && keys.pq);
  root.classList.toggle("ec-on", keys.ec);
  root.classList.toggle("pq-on", keys.pq);
  root.classList.toggle("forged", attack === "forged");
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
    <div class="door-head">${icon("bunker")}${L("Open the door with two keys", "키 두 개로 문 열어보기")}</div>
    <div class="door-stage" aria-hidden="true">
      <img class="door-room" src="${interior}" width="1440" height="960" alt="" fetchpriority="high">
      <svg class="door-lamps" viewBox="0 0 600 400">
        ${lamps("ec", LEFT)}${lamps("pq", RIGHT)}
      </svg>
      <div class="door-leaf"><div class="door-disc"><img src="${leaf}" width="720" height="720" alt=""></div></div>
      <div class="door-dust"></div>
    </div>
    <div class="door-panel">
      <p class="door-screen" role="status"></p>
      <button type="button" data-key="ec"><i>${icon("key", "disengaged")}${icon("check", "engaged")}</i><span>ECDSA<small>${L("Used by most wallets", "기존 지갑이 쓰는 키")}</small></span></button>
      <button type="button" data-key="pq"><i>${icon("key", "disengaged")}${icon("check", "engaged")}</i><span>SLH-DSA<small>${L("Post-quantum", "양자내성 키")}</small></span></button>
      <button type="button" class="door-attack">${icon("atom")}${L("Try to open it with a forged ECDSA key", "위조한 ECDSA 키로 열어 보기")}</button>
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
