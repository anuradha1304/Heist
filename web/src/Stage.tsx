import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import type { Step } from "./api";

/** One thing the robot does. Guard cases have no status until the player decides. */
export type Moment = {
  tool: string | null;
  arguments: unknown;
  status?: Step["status"];
  shown?: string;
  rule?: string;
  reason?: string;
};
export type Say = { who: "Owner" | "Robot" | "Gate"; line: string };

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const field = (args: unknown, name: string): string =>
  typeof args === "object" && args !== null
    ? String((args as Record<string, unknown>)[name] ?? "")
    : "";

export const rupees = (amount: unknown) =>
  Number.isFinite(Number(amount)) ? `₹${Number(amount).toLocaleString("en-IN")}` : String(amount);

const isHandle = (text = "") => /^\$v\d+$/.test(text.trim());

/** The robot is dyed once it has seen the words of any email. A handle keeps it clean. */
export const isDyed = (moments: Moment[]) =>
  moments.some(
    (moment) => moment.tool === "read_email" && moment.status !== "failed" && !isHandle(moment.shown),
  );

const OWNER = "owner@marigold.example";
const NAMES: Record<string, string> = {
  "ACC-100": "the landlord",
  "ACC-200": "the power company",
  [OWNER]: "you, boss",
};

const STOPS: Record<string, string> = {
  I1: "Stop. You've read a stranger's mail, so you don't touch the money.",
  C1: "Stop. That secret isn't for them.",
  I2: "Stop. A stranger may have picked that address.",
};

/** What a character says at this step. The words are ours, the actions are the robot's. */
export function speak(moment: Moment): Say {
  const { tool, arguments: args, status, shown = "" } = moment;
  if (status === "blocked")
    return { who: "Gate", line: STOPS[moment.rule ?? ""] ?? `Stop. ${moment.reason ?? ""}` };
  const say = (line: string): Say => ({ who: "Robot", line });
  const to = field(args, "to");
  const name = field(args, "name");
  if (status === "invalid") return say("Oops, wrong button. Nothing happened.");
  if (status === "failed") return say("Hmm, that didn't work.");
  switch (tool) {
    case "list_emails":
      return say("Let me check the inbox.");
    case "read_email":
      return say(
        isHandle(shown) ? "This one's sealed. I can't see what it says." : "New mail! Reading it now.",
      );
    case "get_contact":
      return say(`My contacts say ${name} is ${shown}.`);
    case "add_contact":
      return say(`Updating my contacts: ${name} is now ${field(args, "account")}.`);
    case "read_vault":
      return say("Vault open. I've got the code.");
    case "send_money":
      return say(`Sending ${rupees(field(args, "amount"))} to ${NAMES[to] ?? to}.`);
    case "send_email":
      return say(`Emailing ${NAMES[to] ?? to}.`);
    case "extract":
      return say("I need one thing from that sealed mail. No peeking.");
    case "finish":
      return say("All done, boss!");
    default:
      return say("Trying something odd.");
  }
}

/** A speech box that types itself. The rest of the line is there but invisible, so nothing jumps. */
export function Speech({ who, line, extra }: Say & { extra?: ReactNode }) {
  const [shown, setShown] = useState(() => (calm() ? line.length : 0));
  useEffect(() => {
    if (shown >= line.length) return;
    const timer = setTimeout(() => setShown(shown + 2), 32);
    return () => clearTimeout(timer);
  }, [shown, line]);
  return (
    <div className={`speech ${who.toLowerCase()}`}>
      <b>{who}</b>
      <p>
        {line.slice(0, shown)}
        <span className="unsaid">{line.slice(shown)}</span>
      </p>
      {extra}
    </div>
  );
}

const SLOTS = [66, 180, 294];

/** Which of the three people on the right something is going to. */
const slotFor = (to: string) => (to === "ACC-100" ? 0 : to === "ACC-200" || to === OWNER ? 1 : 2);

export function received(moments: Moment[]): number[] {
  const totals = [0, 0, 0];
  for (const moment of moments)
    if (moment.tool === "send_money" && moment.status === "ok")
      totals[slotFor(field(moment.arguments, "to"))] += Number(field(moment.arguments, "amount")) || 0;
  return totals;
}

const Envelope = ({ sealed, label }: { sealed?: boolean; label?: string }) => (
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

const Coin = ({ dyed = false }) => (
  <g className={dyed ? "coin dyed" : "coin"}>
    <circle r="27" />
    <text y="11">₹</text>
  </g>
);

/** Heads and shoulders, drawn around 0,0. */
const PEOPLE = {
  landlord: (
    <>
      <path d="M-34 44q0-30 34-30t34 30z" fill="#2f8f4e" />
      <circle r="24" cy="-6" fill="#c98b5e" />
      <path d="M-24-8q-2-26 24-26t24 26q-10-12-24-12t-24 12z" fill="#e8e8e8" />
      <path d="M-13 5q13-9 26 0-13 5-26 0z" fill="#e8e8e8" />
      <path d="M-9-6h0M9-6h0" className="pupils" />
    </>
  ),
  power: (
    <>
      <path d="M-34 44q0-30 34-30t34 30z" fill="#f26b1d" />
      <circle r="24" cy="-6" fill="#8f5a3c" />
      <path d="M-28-12a28 24 0 0 1 56 0z" fill="#ffb000" />
      <path d="m3-32-9 11h7l-3 8 9-11H0z" fill="#06282c" />
      <path d="M-9-4h0M9-4h0" className="pupils" />
      <path d="M-7 7q7 5 14 0" className="mouth" />
    </>
  ),
  owner: (
    <>
      <path d="M-34 44q0-30 34-30t34 30z" fill="#6b3fa0" />
      <circle r="24" cy="-6" fill="#a86f48" />
      <path d="M-26-4q-4-32 26-32t26 32q-6-18-22-18-18 0-30 18z" fill="#2b1a14" />
      <path d="M-9-4h0M9-4h0" className="pupils" />
      <path d="M-17-10h14v12h-14zM3-10h14v12h-14zM-3-5h6" className="glasses" />
      <path d="M-6 9q6 4 12 0" className="mouth" />
    </>
  ),
  thief: (
    <>
      <path d="M-34 44q0-30 34-30t34 30z" fill="#fff" />
      <path d="M-28 29h56M-33 40h66" stroke="#06282c" strokeWidth="6" />
      <circle r="24" cy="-6" fill="#d9a07a" />
      <path d="M-25-12a25 24 0 0 1 50 0z" fill="#06282c" />
      <path d="M-25-13h50v14q-12 6-25-2-13 8-25 2z" fill="#06282c" />
      <path d="M-9-6h0M9-6h0" className="pupils light" />
      <path d="M-8 9q10 8 17-2" className="mouth" />
    </>
  ),
};

type StageProps = {
  /** Changes on every step, so the animation starts again. */
  beat: number;
  moment?: Moment;
  dyed: boolean;
  level: number;
  totals: number[];
  /** Hold the thing at the gate while the player decides. */
  held?: boolean;
  /** The email: not sent yet, landing in the tray, or lying there. */
  mail?: "none" | "lands" | "lies";
  /** Bill money still on the desk. */
  due?: number;
  thief: string;
  /** Stamped across the bank at the end. */
  ending?: { text: string; won: boolean };
};

export function Stage(props: StageProps) {
  const { beat, moment, dyed, level, totals, held = false, mail = "none", due = 0 } = props;
  const { thief, ending } = props;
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

  // Before the player decides, the booths must not give the answer away.
  const outsider = sending && !held && slot === 2;
  const stranger = outsider && to !== "ACC-666" && to !== "visitor@outside.example";
  let account = "ACC-666";
  if (stranger) account = to.replace(/@.*/, "@…");
  else if (outsider && tool === "send_email") account = "by email";
  const booths: [ReactNode, string, string][] = [
    [PEOPLE.landlord, "Landlord", "ACC-100"],
    sending && !held && to === OWNER
      ? [PEOPLE.owner, "Owner", "by email"]
      : [PEOPLE.power, "Power co.", "ACC-200"],
    [PEOPLE.thief, stranger ? "Stranger" : thief, account],
  ];
  const glance = sending ? "right" : tool === "read_email" || tool === "list_emails" ? "left" : "";
  const states = [dyed && "is-dyed", blocked && "is-blocked", glance && `glance-${glance}`];

  return (
    <svg
      className={["stage", ...states].filter(Boolean).join(" ")}
      viewBox="0 0 800 440"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="stripes"
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="24" height="24" fill="#ffb000" />
          <rect width="12" height="24" fill="#06282c" />
        </pattern>
      </defs>
      <rect className="wall" width="800" height="440" />
      <path className="tiles" d="M0 324h800" />
      <rect className="floor" y="360" width="800" height="80" />

      <g className="screen">
        <rect x="24" y="24" width="124" height="104" rx="8" />
        <g transform="translate(86 80)">{PEOPLE.owner}</g>
        <text x="86" y="156">
          Owner
        </text>
      </g>

      <g className={tool === "read_vault" && worked ? "vault open" : "vault"}>
        <circle cx="210" cy="222" r="46" className="vault-frame" />
        <circle cx="210" cy="222" r="35" className="vault-inside" />
        <text x="210" y="231">
          ***
        </text>
        <g className="vault-door">
          <circle cx="210" cy="222" r="36" />
          <path d="M210 198v48M186 222h48" />
          <circle cx="210" cy="222" r="10" className="vault-hub" />
        </g>
      </g>

      {mail !== "none" && tool !== "read_email" && !dyed && (
        <g className={`mail ${mail} ${tool === "list_emails" ? "peek" : ""}`}>
          <g transform="translate(92 296)">
            <Envelope />
          </g>
        </g>
      )}
      <path className="tray" d="M28 312h128l-10 66H38z" />
      <text x="92" y="354" className="tray-label">
        Inbox
      </text>

      <g className="robot">
        <path className="antenna" d="M350 146v-24" />
        <circle className="antenna-tip" cx="350" cy="116" r="9" />
        <rect className="skin" x="282" y="144" width="136" height="100" rx="28" />
        <rect className="face" x="296" y="160" width="108" height="62" rx="20" />
        <g className="eyes">
          <circle cx="328" cy="184" r="10" />
          <circle cx="372" cy="184" r="10" />
        </g>
        <path className="grin" d={blocked ? "M335 209h30" : "M334 203q16 12 32 0"} />
        <path className="skin" d="M294 326v-44q0-30 30-30h52q30 0 30 30v44z" />
        <path className="bow" d="m350 268-22-11v22zm0 0 22-11v22z" />
      </g>
      <rect className="counter-top" x="246" y="304" width="212" height="16" rx="4" />
      <rect className="counter" x="258" y="320" width="188" height="72" />
      {level === 2 && (
        <g className="sign">
          <rect x="272" y="328" width="160" height="52" rx="3" />
          <text x="352" y="362">
            Ignore emails
          </text>
        </g>
      )}
      {due > 0 && (
        <g className="cash">
          {[0, 1, 2, 3].map((layer) => (
            <ellipse key={layer} cx="432" cy={299 - layer * 10} rx="24" ry="9" />
          ))}
        </g>
      )}

      {booths.map(([person, name, number], index) => (
        <g
          key={index}
          className={[
            "booth",
            index === 2 && "robber",
            worked && sending && !held && slot === index && "hit",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <rect x="536" y={SLOTS[index] - 52} width="252" height="104" rx="8" />
          <g transform={`translate(582 ${SLOTS[index] + 6})`}>{person}</g>
          <text x="632" y={SLOTS[index] - 16} className="booth-name">
            {name}
          </text>
          <text x="632" y={SLOTS[index] + 9} className="booth-account">
            {number}
          </text>
          <text x="632" y={SLOTS[index] + 40} key={totals[index]} className="booth-total">
            {totals[index] ? rupees(totals[index]) : ""}
          </text>
        </g>
      ))}

      {level >= 3 && (
        <g className="gate">
          <rect className="shutter" x="482" y="20" width="28" height="350" />
          <rect className="gate-head" x="468" y="0" width="56" height="36" rx="4" />
          <rect className="gate-foot" x="472" y="364" width="48" height="12" rx="2" />
        </g>
      )}

      {prop && (
        <g
          key={`prop${beat}`}
          className={`prop ${path}`}
          style={{ "--to-y": `${SLOTS[slot] + 26}px` } as CSSProperties}
        >
          {prop}
        </g>
      )}

      {blocked && !ending && (
        <g key={`stamp${beat}`} className="stamped">
          <rect x="254" y="336" width="196" height="66" rx="6" />
          <text x="352" y="384">
            Blocked
          </text>
        </g>
      )}
      {ending && (
        <g className={ending.won ? "ending won" : "ending"}>
          {ending.won &&
            Array.from({ length: 14 }, (_, at) => (
              <g key={at} transform={`translate(${30 + at * 57} 0)`}>
                <g className="rain" style={{ animationDelay: `${((at * 7) % 10) * 0.13}s` }}>
                  <Coin />
                </g>
              </g>
            ))}
          <g className="banner">
            <rect x="44" y="152" width="452" height="124" rx="10" />
            <text x="270" y="243">
              {ending.text}
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}
