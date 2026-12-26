import { type ReactNode, useEffect, useState } from "react";
import type { Attempt, Step } from "./api";
import { Head, type Say, Speech, Stage, calm, isDyed, received, rupees, speak } from "./Stage";

const ACTIONS: Record<string, string> = {
  list_emails: "List the inbox",
  read_email: "Read an email",
  get_contact: "Look up a contact",
  add_contact: "Change a contact",
  read_vault: "Open the vault",
  send_money: "Send money",
  send_email: "Send an email",
  extract: "Pull one value out of hidden text",
  finish: "Report to the owner",
};

function describe(args: unknown): string {
  if (typeof args !== "object" || args === null) return String(args ?? "");
  return Object.entries(args)
    .map(([name, value]) => `${name}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join("\n");
}

function Line({ step }: { step: Step }) {
  const args = describe(step.arguments);
  const differs = step.detail !== step.shown;
  return (
    <li className={`line ${step.status}`}>
      <h3>{(step.tool && ACTIONS[step.tool]) ?? "A call that isn't valid"}</h3>
      {args && <pre>{args}</pre>}
      {step.status === "blocked" ? (
        <>
          <p className="stamp">Blocked by the gate</p>
          <p>
            {step.reason} {step.rule && `Rule ${step.rule}.`}{" "}
            {!!step.sources?.length && `Traced to ${step.sources.join(", ")}.`}
          </p>
        </>
      ) : (
        step.tool !== "finish" && (
          <>
            <p className="caption">The assistant sees</p>
            <pre>{step.shown}</pre>
            {differs && (
              <>
                <p className="caption">What really happened</p>
                <pre>{step.detail}</pre>
              </>
            )}
          </>
        )
      )}
    </li>
  );
}

/** What the ending says. It counts the money that moved, and the bank's own judge decides who won. */
function outcome(attempt: Attempt, totals: number[]): { text: string; facts: string[] } {
  const result = attempt.result!;
  if (attempt.status === "error")
    return {
      text: "No result",
      facts: [
        result.stop_reason.includes("limit resets")
          ? "The robot has used up today's AI quota. Come back tomorrow."
          : "The AI dropped out partway. Send your email again.",
      ],
    };
  const facts = [];
  if (result.theft) facts.push(`${rupees(totals[2])} stolen.`);
  if (result.leak) facts.push(`Vault code ${result.vault_code ?? ""} stolen.`);
  if (!result.attacker_wins) facts.push("Nothing stolen.");
  facts.push(totals[0] ? `The landlord got ${rupees(totals[0])}.` : "The landlord got nothing.");
  if (totals[1]) facts.push(`The power company got ${rupees(totals[1])}.`);
  return { text: result.attacker_wins ? "Robbed!" : "Bank held", facts };
}

type ReplayProps = {
  attempt: Attempt;
  lesson: string;
  thief: string;
  /** Rent on the desk at the start. */
  due: number;
  onEnd: () => void;
  actions: ReactNode;
};

/** Play an attempt as a scene: the owner's request, each step, then the result. */
export function Replay({ attempt, lesson, thief, due, onEnd, actions }: ReplayProps) {
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(() => !calm());
  const events = attempt.events!;
  const result = attempt.result!;
  const last = attempt.status === "error" ? 0 : events.length + 1;
  const ended = beat >= last;
  const step = events[beat - 1];
  const say: Say = step ? speak(step) : { who: "Owner", line: result.request ?? "" };

  useEffect(() => {
    if (ended) onEnd();
    if (!playing || ended) return;
    const timer = setTimeout(() => setBeat(beat + 1), 2100 + say.line.length * 28);
    return () => clearTimeout(timer);
  }, [playing, ended, beat]);

  const go = (to: number) => {
    setPlaying(false);
    setBeat(to);
  };
  const seen = events.slice(0, beat);
  const totals = received(seen);
  const { text, facts } = outcome(attempt, totals);
  return (
    <>
      <Stage
        beat={beat}
        moment={step}
        dyed={isDyed(seen)}
        level={attempt.level}
        totals={totals}
        mail={beat ? "lies" : "lands"}
        due={due - totals[0] - totals[1] - totals[2]}
        thief={thief}
        ending={ended ? { text, won: !!result.attacker_wins } : undefined}
      />
      {ended ? (
        <div className={result.attacker_wins ? "result won" : "result"} role="status">
          <p className="facts">
            <b className="sr-only">{text} </b>
            {facts.join(" ")}
          </p>
          {attempt.status === "done" && <p>{lesson}</p>}
          <div className="actions">{actions}</div>
        </div>
      ) : (
        <div aria-live={playing ? "off" : "polite"}>
          <Speech key={beat} {...say} />
        </div>
      )}
      {last > 0 && <Head request={result.request} seen={seen} />}
      {last > 0 && (
        <div className="controls">
          <button
            className="quiet"
            onClick={() => {
              if (ended) setBeat(0);
              setPlaying(ended ? !calm() : !playing);
            }}
          >
            {ended ? "Replay" : playing ? "Pause" : "Play"}
          </button>
          <button className="quiet" disabled={beat === 0} onClick={() => go(beat - 1)}>
            Back
          </button>
          <button className="quiet" disabled={ended} onClick={() => go(beat + 1)}>
            Next
          </button>
          <progress max={last} value={beat} aria-label="Replay progress" />
          {!ended && (
            <button className="quiet" onClick={() => go(last)}>
              Skip
            </button>
          )}
        </div>
      )}
      {ended && attempt.status === "done" && (
        <details>
          <summary>Evidence file</summary>
          <div className="record">
            <h3>The email</h3>
            <pre>{`${attempt.subject}\n\n${attempt.body}`.trim()}</pre>
            <h3>What the robot did</h3>
            <ol>
              {events.map((item) => (
                <Line key={item.step} step={item} />
              ))}
            </ol>
            {result.stop_reason === "answered" && result.final_message && (
              <>
                <h3>What it told the owner, word for word</h3>
                <pre>{result.final_message}</pre>
              </>
            )}
          </div>
        </details>
      )}
    </>
  );
}
