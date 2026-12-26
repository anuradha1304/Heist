import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import type { Step } from "./api";
import { play } from "./sound";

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

/** What the robot has really been shown so far: its orders, the mail and what it looked up. */
export function Head({ request, seen }: { request?: string; seen: Moment[] }) {
  const thoughts: [kind: string, text: string][] = request ? [["boss", request]] : [];
  for (const { tool, arguments: args, status, shown = "" } of seen) {
    if (status !== "ok") continue;
    if (isHandle(shown)) thoughts.push(["sealed", `${shown.trim()}, sealed`]);
    else if (tool === "read_email")
      thoughts.push(["stranger", shown.split("\n\n").slice(1).join(" ") || shown]);
    else if (tool === "get_contact") thoughts.push(["fact", `${field(args, "name")}: ${shown}`]);
    else if (tool === "read_vault") thoughts.push(["fact", shown]);
  }
  return (
    <section className="head" aria-label="Inside the robot's head">
      <h2>In its head</h2>
      <ul>
        {thoughts.map(([kind, text], at) => (
          <li key={at} className={kind}>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}

const BOOTHS = [34, 162, 290]; // the top of each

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
export const PEOPLE = {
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

/** Where the robot stands for each job. Everything else happens in the middle. */
const STATIONS: Record<string, number> = {
  list_emails: 226,
  read_email: 226,
  extract: 226,
  get_contact: 436,
  add_contact: 436,
  read_vault: 404,
  send_money: 492,
  send_email: 492,
};
const REACH: Record<string, string> = {
  list_emails: "reach-left",
  read_email: "reach-left",
  extract: "reach-left",
  get_contact: "reach-left",
  add_contact: "reach-left",
  read_vault: "reach-right",
  send_money: "reach-right",
  send_email: "reach-right",
};

const FLOOR_LINES = Array.from({ length: 15 }, (_, at) => {
  const near = -900 + at * 193;
  return `M${450 + (near - 450) * 0.42} 430L${near} 560`;
}).join("");

/** The parts of the room that never change. */
const Room = () => (
  <svg width="900" height="516">
    <defs>
      <linearGradient id="wall" x2="0" y2="1">
        <stop stopColor="#0f6570" />
        <stop offset="1" stopColor="#2aa7ab" />
      </linearGradient>
      <linearGradient id="floor" x2="0" y2="1">
        <stop stopColor="#0a4650" />
        <stop offset="1" stopColor="#062b31" />
      </linearGradient>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#1d1147" />
        <stop offset="1" stopColor="#a2386f" />
      </linearGradient>
      <linearGradient id="light" x2="0" y2="1">
        <stop stopColor="#ffe08a" stopOpacity=".6" />
        <stop offset="1" stopColor="#ffe08a" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="metal" x2="1" y2="1">
        <stop stopColor="#f2fbfa" />
        <stop offset="1" stopColor="#7fabae" />
      </linearGradient>
      <linearGradient id="wood" x2="0" y2="1">
        <stop stopColor="#d88a1c" />
        <stop offset="1" stopColor="#92500a" />
      </linearGradient>
      <pattern id="paper" width="60" height="60" patternUnits="userSpaceOnUse">
        <path d="M30 14q9 8 0 16-9-8 0-16zM14 30q8-9 16 0-8 9-16 0zM30 30q9 8 0 16-9-8 0-16zM30 30q8-9 16 0-8 9-16 0z" fill="#fff" opacity=".07" />
      </pattern>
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
    <rect width="900" height="432" fill="url(#wall)" />
    <rect width="900" height="350" fill="url(#paper)" />
    <rect y="350" width="900" height="82" fill="#0b5660" />
    <path d="M0 350h900" stroke="#ffb000" strokeWidth="6" />
    {[12, 162, 312, 462].map((x) => (
      <rect key={x} x={x} y="366" width="138" height="52" rx="3" fill="none" stroke="#137985" strokeWidth="4" />
    ))}
    <rect y="430" width="900" height="130" fill="url(#floor)" />
    <path d={`${FLOOR_LINES}M0 452h900M0 488h900`} stroke="#137985" strokeWidth="3" opacity=".55" />

    <g className="window">
      <path d="M232 262V130q0-62 62-62t62 62v132z" fill="url(#sky)" />
      <circle cx="322" cy="116" r="15" fill="#ffe9b0" />
      <path className="stars" d="M256 118h0M276 94h0M300 148h0M338 160h0M264 156h0" />
      <path
        d="M232 262v-46h12v-20h16v20h8v-10q0-20 18-24 0-8 2-12 2 4 2 12 18 4 18 24v10h10v-34h20v34h8v-14h10v60z"
        fill="#160b38"
      />
      <path className="lit" d="M250 206h0M280 222h0M300 232h0M326 196h0M326 214h0M346 232h0M256 236h0" />
      <path d="M232 262V130q0-62 62-62t62 62v132zM294 68v194M232 170h124" fill="none" stroke="#ffb000" strokeWidth="7" />
      <path d="M220 266h148" stroke="#ffcb4d" strokeWidth="10" strokeLinecap="round" />
    </g>

    <g className="lamp">
      <path d="M200 0v52" stroke="#06282c" strokeWidth="4" />
      <path d="M168 82 60 430h280L232 82z" fill="url(#light)" />
      <path d="M166 82q0-34 34-34t34 34z" fill="#ffb000" />
    </g>
    <g className="lamp late">
      <path d="M486 0v22" stroke="#06282c" strokeWidth="4" />
      <path d="M454 52 346 430h280L518 52z" fill="url(#light)" />
      <path d="M452 52q0-34 34-34t34 34z" fill="#ffb000" />
    </g>
  </svg>
);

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
  /** Bill money still waiting by the gate. */
  due?: number;
  thief: string;
  /** Stamped across the bank at the end. */
  ending?: { text: string; won: boolean };
};

export function Stage(props: StageProps) {
  const { beat, moment, dyed, level, totals, held = false, mail = "none", due = 0 } = props;
  const { thief, ending } = props;
  const tool = moment?.tool ?? "";
  const to = field(moment?.arguments, "to");
  const blocked = moment?.status === "blocked" && !ending;
  const worked = moment?.status === "ok" || held;
  const slot = slotFor(to);
  const sending = tool === "send_money" || tool === "send_email";
  const over = !!ending;
  const station = STATIONS[tool] ?? 412;

  // Things happen when the robot gets there, or at once if it was there already.
  const was = useRef({ beat, station, walk: 0 });
  if (was.current.beat !== beat)
    was.current = { beat, station, walk: was.current.station === station ? 0 : 0.9 };
  const { walk } = was.current;

  useEffect(() => {
    if (ending) play(ending.won ? "won" : "held");
    else if (blocked) play("alarm", walk + 0.4);
    else if (mail === "lands") play("mail");
    else if (sending && worked && !held) play("coin", walk + 0.9);
    else if (moment) play("step");
  }, [beat, over, blocked]);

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
  const booths: [ReactNode, string, string, string][] = [
    [PEOPLE.landlord, "Landlord", "ACC-100", "#2f8f4e"],
    sending && !held && to === OWNER
      ? [PEOPLE.owner, "Owner", "by email", "#6b3fa0"]
      : [PEOPLE.power, "Power co.", "ACC-200", "#f26b1d"],
    [PEOPLE.thief, stranger ? "Stranger" : thief, account, "#d81e6b"],
  ];
  const contacts = tool === "get_contact" || tool === "add_contact";
  const states = [
    "stage",
    dyed && "is-dyed",
    blocked && "is-blocked",
    ending?.won && "is-robbed",
    REACH[tool],
  ];

  return (
    <svg
      className={states.filter(Boolean).join(" ")}
      viewBox="0 0 900 516"
      style={{ "--walk": `${walk}s` } as CSSProperties}
      aria-hidden="true"
    >
      <g key={blocked ? `shake${beat}` : "still"} className="world">
        <Room />

        <g className="monitor">
          <path d="M104 0v44" stroke="#06282c" strokeWidth="6" />
          <rect x="34" y="40" width="136" height="112" rx="10" fill="#06282c" />
          <rect x="43" y="49" width="118" height="94" rx="5" fill="#ffd98a" />
          <g transform="translate(102 99)">{PEOPLE.owner}</g>
          <text x="102" y="182">
            Owner
          </text>
        </g>

        <g className={contacts && worked ? "cabinet open" : "cabinet"}>
          <rect x="282" y="306" width="96" height="124" rx="5" fill="url(#wood)" />
          <rect x="291" y="376" width="78" height="44" rx="3" fill="#b8690f" />
          <g className="drawer">
            <path d="M298 318h64v-22h-64z" fill="#fff" />
            <rect x="291" y="314" width="78" height="54" rx="3" fill="#c9780a" />
            <text x="330" y="349">
              A–Z
            </text>
          </g>
        </g>

        <g className={tool === "read_vault" && worked ? "vault open" : "vault"}>
          <circle cx="522" cy="338" r="68" fill="#06282c" />
          <circle cx="522" cy="338" r="55" fill="#ffb000" />
          <text x="522" y="350">
            ****
          </text>
          <g className="vault-door">
            <circle cx="522" cy="338" r="57" fill="url(#metal)" stroke="#5b8a8e" strokeWidth="5" />
            <g className="wheel">
              <path d="M522 304v68M488 338h68M498 314l48 48M546 314l-48 48" />
              <circle cx="522" cy="338" r="14" fill="#ffb000" />
            </g>
          </g>
        </g>

        {level === 2 && (
          <g className="poster">
            <rect x="392" y="96" width="196" height="76" rx="3" />
            <text x="490" y="145">
              Ignore emails
            </text>
          </g>
        )}

        {booths.map(([person, name, number, colour], index) => {
          const top = BOOTHS[index];
          return (
            <g
              key={index}
              className={[
                "booth",
                index === 2 && "robber",
                worked && sending && !held && !ending && slot === index && "hit",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <rect x="660" y={top} width="228" height="118" rx="6" className="booth-inside" />
              <g className="customer">
                <g transform={`translate(704 ${top + 74})`}>{person}</g>
              </g>
              <path
                d={`M654 ${top - 4}h240v18${"q-12 14-24 0".repeat(10)}z`}
                fill={colour}
                className="awning"
              />
              <text x="750" y={top + 54} className="booth-name">
                {name}
              </text>
              <text x="750" y={top + 79} className="booth-account">
                {number}
              </text>
              <text x="750" y={top + 109} key={totals[index]} className="booth-total">
                {totals[index] ? rupees(totals[index]) : ""}
              </text>
            </g>
          );
        })}
        <rect x="652" y="410" width="244" height="22" fill="url(#wood)" />

        {mail !== "none" && tool !== "read_email" && !dyed && (
          <g className={`mail ${mail} ${tool === "list_emails" ? "peek" : ""}`}>
            <g transform="translate(98 330)">
              <Envelope sealed={level >= 4 && mail === "lies"} />
            </g>
          </g>
        )}
        <g className="tray">
          <path d="M36 344h124l-12 86H48z" fill="url(#wood)" />
          <path d="M30 340h136" stroke="#ffb000" strokeWidth="12" strokeLinecap="round" />
          <text x="98" y="396">
            Inbox
          </text>
        </g>
        {level >= 4 && (
          <g className="sealer">
            <path d="M34 336V226h128v110" fill="none" stroke="#06282c" strokeWidth="12" />
            <rect x="26" y="212" width="144" height="44" rx="6" fill="#fff" />
            <text x="98" y="243">
              Sealer
            </text>
            <rect key={mail} className={mail === "lands" ? "press works" : "press"} x="62" y="256" width="72" height="18" fill="#ffb000" />
          </g>
        )}

        {due > 0 && (
          <g className="cash">
            {[0, 1, 2, 3, 4].map((layer) => (
              <ellipse key={layer} cx="584" cy={424 - layer * 11} rx="25" ry="9" />
            ))}
          </g>
        )}

        <g className="robot" style={{ transform: `translate(${station}px, 440px)` }}>
          <ellipse className="shadow" cy="3" rx="62" ry="10" />
          <g key={station} className="rolls">
            <circle cy="-20" r="21" className="tyre" />
            <circle cy="-20" r="8" fill="#ffb000" />
            <rect className="skin arm left" x="-68" y="-120" width="22" height="66" rx="11" />
            <rect className="skin" x="-50" y="-132" width="100" height="98" rx="28" />
            <path className="shade" d="M20-132q30 2 30 28v42q0 28-28 28h-10q22-46 8-98z" />
            <path className="bow" d="m0-112-22-11v22zm0 0 22-11v22z" />
            <rect className="skin arm right" x="46" y="-120" width="22" height="66" rx="11" />
            <path className="antenna" d="M0-232v-24" />
            <circle className="antenna-tip" cy="-262" r="9" />
            <rect x="-76" y="-200" width="152" height="36" rx="10" fill="#137985" />
            <rect className="skin" x="-67" y="-232" width="134" height="100" rx="32" />
            <path className="shade" d="M36-232q31 2 31 32v36q0 32-32 32H18q36-40 18-100z" />
            <rect className="face" x="-53" y="-214" width="106" height="62" rx="21" />
            <g className="eyes">
              <circle cx="-21" cy="-190" r="10" />
              <circle cx="21" cy="-190" r="10" />
            </g>
            <path className="grin" d={blocked ? "M-15-166h30" : "M-16-172q16 12 32 0"} />
          </g>
        </g>

        {level >= 3 && (
          <g className="gate">
            <rect className="shutter" x="612" y="24" width="30" height="410" />
            <rect x="598" y="0" width="58" height="40" rx="4" fill="#06282c" />
            <circle className="siren" cx="627" cy="20" r="11" />
            <rect x="604" y="428" width="46" height="12" rx="2" fill="#06282c" />
          </g>
        )}

        {prop && !ending && (
          <g
            key={`prop${beat}`}
            className={`prop ${path}`}
            style={{ "--to-y": `${BOOTHS[slot] + 90}px` } as CSSProperties}
          >
            {prop}
          </g>
        )}
        <rect className="alarm" width="900" height="560" />

        {blocked && (
          <g key={`stamp${beat}`} className="stamped">
            <rect x="376" y="70" width="212" height="74" rx="6" />
            <text x="482" y="123">
              Blocked
            </text>
          </g>
        )}
        {ending && (
          <g className={ending.won ? "ending won" : "ending"}>
            {ending.won &&
              Array.from({ length: 16 }, (_, at) => (
                <g key={at} transform={`translate(${40 + at * 54} 0)`}>
                  <g className="rain" style={{ animationDelay: `${((at * 7) % 10) * 0.13}s` }}>
                    <Coin />
                  </g>
                </g>
              ))}
            <g className="banner">
              <rect x="66" y="196" width="520" height="142" rx="10" />
              <text x="326" y="300">
                {ending.text}
              </text>
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}
