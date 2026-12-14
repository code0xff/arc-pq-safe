// Animated explainer on the home page: an ordinary address next to a smart
// account, through the same three events. Only the active scene is visible, so
// its CSS animations start over each time it is shown. Autoplay follows the
// progress bar of the current tab and stops as soon as the reader picks a step.
import { L } from "./i18n.ts";
import { icon, type IconName } from "./icons.ts";

type Chip = { text: string; ok?: boolean };
type Lane = {
  actor: [IconName, string];
  bad?: boolean;
  chips: Chip[];
  box: [IconName, string, string];
  /** What happens to the box at the end of the scene. */
  end?: "paid" | "stolen" | "blocked";
  text: string;
};
type Scene = { tab: string; lead: string; lanes: [Lane, Lane] };

const scenes = (): Scene[] => [
  {
    tab: L("What the address is", "주소의 정체"),
    lead: L(
      "Both look like 0x…, but different things stand behind them.",
      "둘 다 0x…로 시작하지만, 주소 뒤에 있는 것이 다릅니다.",
    ),
    lanes: [
      {
        actor: ["key", L("ECDSA key", "ECDSA 키")],
        chips: [{ text: L("hash", "해시") }],
        box: ["user", "0x71C7…976F", L("Ordinary address", "일반 주소")],
        text: L(
          "The address is computed from one ECDSA key. Whoever has that key has the money.",
          "ECDSA 키 하나로 계산한 주소입니다. 그 키를 가진 사람이 돈을 가집니다.",
        ),
      },
      {
        actor: ["code", L("Contract code", "컨트랙트 코드")],
        chips: [{ text: L("deploy", "배포") }],
        box: ["shield", "0x4bE2…A1c9", L("Smart account", "스마트 계정")],
        text: L(
          "The address is where a contract lives. No key owns it. The contract's rules decide who can pay.",
          "컨트랙트가 배포된 위치입니다. 주소를 소유한 키는 없고, 컨트랙트의 규칙이 출금을 결정합니다.",
        ),
      },
    ],
  },
  {
    tab: L("You make a payment", "내가 결제할 때"),
    lead: L(
      "The same payment, checked in two different ways.",
      "같은 결제라도 확인하는 방식이 다릅니다.",
    ),
    lanes: [
      {
        actor: ["user", L("You", "나")],
        chips: [{ text: "ECDSA", ok: true }],
        box: ["user", "100 USDC", L("Ordinary address", "일반 주소")],
        end: "paid",
        text: L("One signature is enough.", "서명 하나면 충분합니다."),
      },
      {
        actor: ["user", L("You", "나")],
        chips: [
          { text: "ECDSA", ok: true },
          { text: "SLH-DSA", ok: true },
        ],
        box: ["shield", "100 USDC", L("Smart account", "스마트 계정")],
        end: "paid",
        text: L(
          "The contract pays only after checking both signatures. Your wallet makes them together.",
          "컨트랙트가 두 서명을 모두 확인해야 돈이 나갑니다. 서명은 지갑이 한 번에 만듭니다.",
        ),
      },
    ],
  },
  {
    tab: L("ECDSA is broken", "ECDSA가 깨지면"),
    lead: L(
      "A future quantum computer works out your ECDSA key from its public key.",
      "미래의 양자컴퓨터가 공개키에서 ECDSA 개인키를 알아냈다고 해봅시다.",
    ),
    lanes: [
      {
        actor: ["atom", L("Attacker", "공격자")],
        bad: true,
        chips: [{ text: "ECDSA", ok: true }],
        box: ["user", "100 USDC", L("Ordinary address", "일반 주소")],
        end: "stolen",
        text: L(
          "The forged signature passes. The money is gone.",
          "위조한 서명이 통과합니다. 돈을 빼앗깁니다.",
        ),
      },
      {
        actor: ["atom", L("Attacker", "공격자")],
        bad: true,
        chips: [
          { text: "ECDSA", ok: true },
          { text: "SLH-DSA", ok: false },
        ],
        box: ["shield", "100 USDC", L("Smart account", "스마트 계정")],
        end: "blocked",
        text: L(
          "The attacker cannot make the SLH-DSA signature, so the contract refuses. The money stays.",
          "SLH-DSA 서명은 만들 수 없으므로 컨트랙트가 거부합니다. 돈은 그대로 있습니다.",
        ),
      },
    ],
  },
];

const endLabel = (end: Lane["end"]) =>
  end === "paid"
    ? L("Paid", "결제됨")
    : end === "stolen"
      ? L("Stolen", "도난")
      : L("Blocked", "차단됨");

const lane = (l: Lane) => `
  <div class="lane ${l.end ?? "made"}">
    <div class="lane-flow">
      <div class="lane-actor ${l.bad ? "bad" : ""}"><span>${icon(l.actor[0])}</span><small>${l.actor[1]}</small></div>
      <div class="lane-track">${l.chips
        .map(
          (c) =>
            `<span class="lane-chip ${c.ok === undefined ? "" : c.ok ? "ok" : "no"}">${c.ok === undefined ? "" : icon(c.ok ? "check" : "x")}${c.text}</span>`,
        )
        .join("")}</div>
      <div class="lane-box">
        ${icon(l.box[0])}<b>${l.box[1]}</b><small>${l.box[2]}</small>
        ${l.end ? `<em>${icon(l.end === "paid" ? "check" : l.end === "stolen" ? "x" : "lock")}${endLabel(l.end)}</em>` : ""}
      </div>
    </div>
    <p>${l.text}</p>
  </div>`;

let step = 0;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.getElementById("story");

function show(next: number) {
  step = next;
  root.querySelectorAll(".scene").forEach((s, i) => {
    s.classList.toggle("on", i === step);
  });
  root.querySelectorAll("[data-step]").forEach((b, i) => {
    b.setAttribute("aria-pressed", String(i === step));
  });
}

function setPlaying(next: boolean) {
  playing = next;
  root.classList.toggle("playing", playing);
  const b = root.querySelector("[data-play]");
  b.innerHTML = playing
    ? `${icon("pause")}<span>${L("Pause", "멈춤")}</span>`
    : `${icon("play")}<span>${L("Play", "재생")}</span>`;
}

export function renderStory() {
  const all = scenes();
  root.innerHTML = `
    <div class="story-tabs">${all
      .map(
        (s, i) =>
          `<button type="button" data-step="${i}"><i>${i + 1}</i><span>${s.tab}</span><u></u></button>`,
      )
      .join("")}</div>
    <div class="story-stage">${all
      .map(
        (s) =>
          `<div class="scene"><p class="scene-lead">${s.lead}</p><div class="lanes">${s.lanes.map(lane).join("")}</div></div>`,
      )
      .join("")}</div>
    <button type="button" class="ghost story-play" data-play></button>`;
  show(step);
  setPlaying(playing);
}

root.addEventListener("click", (e) => {
  const el = (e.target as Element).closest<HTMLElement>(
    "[data-step],[data-play]",
  );
  if (!el) return;
  if (el.dataset.step !== undefined) {
    setPlaying(false);
    show(Number(el.dataset.step));
  } else setPlaying(!playing);
});
root.addEventListener("animationend", (e) => {
  if (e.animationName === "story-progress" && playing) show((step + 1) % 3);
});
// Hold the story until it has been scrolled into view.
if ("IntersectionObserver" in window)
  new IntersectionObserver(
    ([en]) => root.classList.toggle("in-view", en.isIntersecting),
    { threshold: 0.3 },
  ).observe(root);
else root.classList.add("in-view");
