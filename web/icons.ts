// Lucide icons (https://lucide.dev, ISC), bundled one by one.
import keyRound from "lucide-static/icons/key-round.svg?raw";
import lock from "lucide-static/icons/lock.svg?raw";
import circleDollarSign from "lucide-static/icons/circle-dollar-sign.svg?raw";
import shieldCheck from "lucide-static/icons/shield-check.svg?raw";
import fileDown from "lucide-static/icons/file-down.svg?raw";
import arrowUp from "lucide-static/icons/arrow-up.svg?raw";
import arrowDown from "lucide-static/icons/arrow-down.svg?raw";
import plus from "lucide-static/icons/plus.svg?raw";
import copy from "lucide-static/icons/copy.svg?raw";
import check from "lucide-static/icons/check.svg?raw";
import clock from "lucide-static/icons/clock.svg?raw";
import zap from "lucide-static/icons/zap.svg?raw";
import x from "lucide-static/icons/x.svg?raw";
import arrowUpRight from "lucide-static/icons/arrow-up-right.svg?raw";
import arrowDownLeft from "lucide-static/icons/arrow-down-left.svg?raw";
import externalLink from "lucide-static/icons/external-link.svg?raw";
import upload from "lucide-static/icons/upload.svg?raw";
import loaderCircle from "lucide-static/icons/loader-circle.svg?raw";
import history from "lucide-static/icons/history.svg?raw";

const body = (svg: string) => svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1].trim();

const ICON = {
  key: body(keyRound),
  lock: body(lock),
  coin: body(circleDollarSign),
  shield: body(shieldCheck),
  file: body(fileDown),
  send: body(arrowUp),
  receive: body(arrowDown),
  plus: body(plus),
  copy: body(copy),
  check: body(check),
  clock: body(clock),
  bolt: body(zap),
  x: body(x),
  out: body(arrowUpRight),
  in: body(arrowDownLeft),
  ext: body(externalLink),
  upload: body(upload),
  loader: body(loaderCircle),
  history: body(history),
};
export type IconName = keyof typeof ICON;
export const icon = (name: IconName, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
