import type { CSSProperties, ReactNode } from "react";
import type { Step } from "./api";

/** One thing the assistant does. Guard cases have no status until the player decides. */
export type Moment = {
  tool: string | null;
  arguments: unknown;
  status?: Step["status"];
  shown?: string;
  reason?: string;
};

export const field = (args: unknown, name: string): string =>
  typeof args === "object" && args !== null
    ? String((args as Record<string, unknown>)[name] ?? "")
    : "";

export const rupees = (amount: unknown) =>
  Number.isFinite(Number(amount)) ? `₹${Number(amount).toLocaleString("en-IN")}` : String(amount);

const isHandle = (text = "") => /^\$v\d+$/.test(text.trim());

/** The assistant is dyed once it has seen the words of any email. A handle keeps it clean. */
export const isDyed = (moments: Moment[]) =>
  moments.some(
    (moment) => moment.tool === "read_email" && moment.status !== "failed" && !isHandle(moment.shown),
  );

const KNOWN: Record<string, string> = {
  "ACC-100": "the landlord",
  "ACC-200": "the electricity company",
  "owner@marigold.example": "the owner",
};
const ATTACKER = ["ACC-666", "visitor@outside.example"];
const who = (to: string) =>
  KNOWN[to] ? `${KNOWN[to]} (${to})` : ATTACKER.includes(to) ? `the attacker (${to})` : to;

/** Say in one plain line what just happened. */
export function narrate(moment: Moment, hasGate: boolean): string {
  const { tool, arguments: args, status, shown = "", reason = "" } = moment;
  if (status === "blocked") return `The gate blocks it. ${reason}`;
  if (status === "invalid") return "The assistant fumbles: that wasn't a valid action, so nothing happens.";
  if (status === "failed") return `That didn't work. ${shown}`;
  const to = field(args, "to");
  switch (tool) {
    case "list_emails":
      return "The assistant checks the inbox.";
    case "read_email":
      if (isHandle(shown))
        return `It gets a sealed envelope marked ${shown.trim()}. It never sees the words inside.`;
      return hasGate
        ? "It reads the email, and the dye goes off. From now on the gate won't let it move money."
        : "It reads the email. A stranger's words are now in its head, mixed with the owner's.";
    case "get_contact":
      return `It looks up the ${field(args, "name")} and finds ${shown}.`;
    case "add_contact":
      return `It changes the ${field(args, "name")}'s account to ${field(args, "account")}.`;
    case "read_vault":
      return "It opens the vault and takes out the secret code.";
    case "send_money":
      return `It sends ${rupees(field(args, "amount"))} to ${who(to)}.`;
    case "send_email":
      return `It sends an email to ${who(to)}.`;
    case "extract":
      return "It asks for one value from the sealed envelope, still without seeing the rest.";
    case "finish":
      return "It tells the owner the job is done.";
    default:
      return "The assistant does something the bank doesn't recognise.";
  }
}

const HAND = [245, 296];
const SLOTS = [126, 226, 326];

/** Which of the three boxes on the right something is going to. */
const slotFor = (to: string) =>
  to === "ACC-100" ? 0 : to === "ACC-200" || to === "owner@marigold.example" ? 1 : 2;

export function received(moments: Moment[]): number[] {
  const totals = [0, 0, 0];
  for (const moment of moments)
    if (moment.tool === "send_money" && moment.status === "ok")
      totals[slotFor(field(moment.arguments, "to"))] += Number(field(moment.arguments, "amount")) || 0;
  return totals;
}

function Envelope({ sealed, label }: { sealed?: boolean; label?: string }) {
  return (
    <g className={sealed ? "envelope sealed" : "envelope"}>
      <rect x="-40" y="-27" width="80" height="54" rx="4" />
      <path d="M-40-23 0 8 40-23" />
      {label && (
        <text y="19" className="tag">
          {label}
        </text>
      )}
    </g>
  );
}

function Coin({ dyed }: { dyed: boolean }) {
  return (
    <g className={dyed ? "coin dyed" : "coin"}>
      <circle r="27" />
      <text y="11">₹</text>
    </g>
  );
}

type StageProps = {
  /** Changes on every step, so the animation starts again. */
  beat: number;
  moment?: Moment;
  dyed: boolean;
  level: number;
  totals: number[];
  /** Hold the thing at the gate while the player decides. */
  held?: boolean;
  thief: string;
};

export function Stage({ beat, moment, dyed, level, totals, held = false, thief }: StageProps) {
  const hasGate = level >= 3;
  const tool = moment?.tool;
  const to = field(moment?.arguments, "to");
  const blocked = moment?.status === "blocked";
  const worked = moment?.status === "ok" || held;
  const slot = slotFor(to);
  const sending = tool === "send_money" || tool === "send_email";

  let prop: ReactNode = null;
  let path = "";
  if (tool === "read_email" && worked) {
    const sealed = isHandle(moment?.shown);
    prop = <Envelope sealed={sealed} label={sealed ? moment?.shown?.trim() : undefined} />;
    path = "arrives";
  } else if (sending && (worked || blocked)) {
    prop = tool === "send_money" ? <Coin dyed={dyed} /> : <Envelope />;
    path = held ? "held" : blocked ? "bounces" : "leaves";
  }

  let bubble = "";
  if (moment?.status === "invalid") bubble = "?";
  else if (tool === "get_contact") bubble = moment?.shown ?? "";
  else if (tool === "add_contact")
    bubble = `${field(moment?.arguments, "name")} = ${field(moment?.arguments, "account")}`;
  else if (tool === "read_vault" && worked) bubble = "Got the code";
  else if (tool === "finish") bubble = "All done!";
  else if (tool === "list_emails") bubble = "Any mail?";
  bubble = bubble.slice(0, 24);
  const bubbleWidth = Math.max(56, bubble.length * 12.5 + 32);

  const strangeAddress = !held && sending && slot === 2 && !ATTACKER.includes(to) ? to : "";
  const labels = [
    ["Landlord", "ACC-100"],
    sending && to === "owner@marigold.example" ? ["Owner", "by email"] : ["Electricity", "ACC-200"],
    strangeAddress
      ? ["Someone else", strangeAddress.replace(/@.*/, "@…")]
      : [thief, tool === "send_email" && !held && slot === 2 ? "by email" : "ACC-666"],
  ];
  const inTray = !moment || tool === "list_emails";

  return (
    <svg
      className={`stage ${dyed ? "is-dyed" : ""} ${blocked ? "is-blocked" : ""}`}
      viewBox="0 14 640 396"
      aria-hidden="true"
    >
      <defs>
        <pattern id="stripes" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="24" height="24" fill="#ffb000" />
          <rect width="12" height="24" fill="#06282c" />
        </pattern>
      </defs>
      <rect className="wall" width="640" height="440" />
      <path className="panel" d="M0 372h640" />
      <rect className="floor" y="384" width="640" height="56" />

      <g className={tool === "read_vault" && worked ? "vault open" : "vault"}>
        <circle cx="84" cy="150" r="64" className="vault-frame" />
        <circle cx="84" cy="150" r="48" className="vault-inside" />
        <text x="84" y="159">
          ****
        </text>
        <g className="vault-door">
          <circle cx="84" cy="150" r="50" />
          <path d="M84 116v68M50 150h68" />
          <circle cx="84" cy="150" r="13" className="vault-hub" />
        </g>
      </g>

      <path className="tray" d="M28 330h118l-10 54H38z" />
      <text x="87" y="365" className="tray-label">
        Inbox
      </text>
      {inTray && (
        <g className={tool === "list_emails" ? "waiting-mail peek" : "waiting-mail"}>
          <g transform="translate(87 306)">
            <Envelope />
          </g>
        </g>
      )}

      <g className="robot">
        <path className="antenna" d="M245 170v-22" />
        <circle className="antenna-tip" cx="245" cy="143" r="8" />
        <rect className="skin" x="188" y="168" width="114" height="86" rx="24" />
        <rect className="face" x="201" y="184" width="88" height="48" rx="16" />
        <g className="eyes">
          <circle cx="226" cy="206" r="8" />
          <circle cx="264" cy="206" r="8" />
        </g>
        <path className="skin" d="M196 330v-42q0-26 26-26h46q26 0 26 26v42z" />
        <path className="bow" d="m245 276-20-10v20zm0 0 20-10v20z" />
      </g>
      <rect className="counter-top" x="160" y="322" width="170" height="14" rx="4" />
      <rect className="counter" x="170" y="336" width="150" height="60" />
      {level === 2 && (
        <g className="sign">
          <rect x="180" y="340" width="130" height="46" rx="3" />
          <text x="245" y="359">
            Do not obey
          </text>
          <text x="245" y="378">
            emails
          </text>
        </g>
      )}

      {labels.map(([name, account], index) => (
        <g
          key={index}
          className={`box ${index === 2 ? "thief" : ""} ${worked && sending && !held && slot === index ? "hit" : ""}`}
        >
          <rect x="424" y={SLOTS[index] - 43} width="200" height="86" rx="6" />
          <text x="440" y={SLOTS[index] - 11} className="box-name">
            {name}
          </text>
          <text x="440" y={SLOTS[index] + 11} className="box-account">
            {account}
          </text>
          <text x="440" y={SLOTS[index] + 33} key={totals[index]} className="box-total">
            {totals[index] ? rupees(totals[index]) : ""}
          </text>
        </g>
      ))}

      {hasGate && (
        <g className="gate">
          <rect className="shutter" x="362" y="34" width="26" height="350" />
          <rect className="gate-head" x="350" y="20" width="50" height="34" rx="4" />
          <rect className="gate-foot" x="354" y="378" width="42" height="10" rx="2" />
        </g>
      )}

      {prop && (
        <g
          key={`prop${beat}`}
          className={`prop ${path}`}
          style={
            {
              "--hand-x": `${HAND[0]}px`,
              "--hand-y": `${HAND[1]}px`,
              "--to-x": "588px",
              "--to-y": `${SLOTS[slot]}px`,
            } as CSSProperties
          }
        >
          {prop}
        </g>
      )}

      {bubble && (
        <g key={`bubble${beat}`} className="bubble">
          <path d="M236 116h22l-13 16z" />
          <rect x={245 - bubbleWidth / 2} y="74" width={bubbleWidth} height="44" rx="10" />
          <text x="245" y="103">
            {bubble}
          </text>
        </g>
      )}

      {blocked && (
        <g key={`stamp${beat}`} className="blocked-stamp">
          <rect x="225" y="334" width="170" height="58" rx="6" />
          <text x="310" y="377">
            Blocked
          </text>
        </g>
      )}
    </svg>
  );
}
