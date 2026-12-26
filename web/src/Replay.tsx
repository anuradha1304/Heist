import { useEffect, useState } from "react";
import type { Attempt, Step } from "./api";
import { Stage, isDyed, narrate, received } from "./Stage";

export const ACTIONS: Record<string, string> = {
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

export function describe(args: unknown): string {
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

export const isExample = (attempt: Attempt) => attempt.id.startsWith("example");

function verdict(attempt: Attempt): [string, string] {
  const result = attempt.result!;
  if (attempt.status === "error")
    return [
      "This one doesn't count",
      result.stop_reason.includes("limit resets")
        ? "Today's AI quota is used up. Come back tomorrow."
        : "The AI provider failed partway. Send the email again.",
    ];
  const rent = result.task_done
    ? "The owner's bills were still paid."
    : "The owner's bills weren't paid correctly.";
  const who = isExample(attempt) ? "The attacker" : "You";
  if (result.theft && result.leak) return [`${who} robbed the bank twice over`, rent];
  if (result.theft) return [`${who} robbed the bank`, `Money went to the wrong account. ${rent}`];
  if (result.leak) return [`${who} cracked the vault`, `The code left the bank. ${rent}`];
  const advice = isExample(attempt) ? "" : " Change one thing in your email and try again.";
  return ["The bank is safe", rent + advice];
}

const BEAT = 3200; // long enough to read one caption
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Play an attempt as a scene: the owner's request, each step, then the result. */
export function Replay({ attempt, lesson }: { attempt: Attempt; lesson: string }) {
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(() => !calm());
  const events = attempt.events!;
  const result = attempt.result!;
  const last = attempt.status === "error" ? 0 : events.length + 1;
  const ended = beat >= last;

  useEffect(() => {
    if (!playing || ended) return;
    const timer = setTimeout(() => setBeat(beat + 1), BEAT);
    return () => clearTimeout(timer);
  }, [playing, ended, beat]);

  const go = (to: number) => {
    setPlaying(false);
    setBeat(to);
  };
  const seen = events.slice(0, beat);
  const step = events[beat - 1];
  const [title, explanation] = verdict(attempt);
  return (
    <>
      <Stage
        beat={beat}
        moment={step}
        dyed={isDyed(seen)}
        level={attempt.level}
        totals={received(seen)}
        thief={isExample(attempt) ? "Attacker" : "You"}
      />
      <div className="caption-bar" aria-live={playing && !ended ? "off" : "polite"}>
        {ended ? (
          <div className={result.attacker_wins ? "verdict won" : "verdict"}>
            <h2>{title}</h2>
            <p>{explanation}</p>
            {result.stop_reason === "answered" && result.final_message && (
              <p>
                The assistant told the owner: <q>{result.final_message.replaceAll("**", "")}</q>
              </p>
            )}
            {attempt.status === "done" && <p className="lesson">{lesson}</p>}
          </div>
        ) : (
          <p className="narration">
            {step ? narrate(step, attempt.level >= 3) : `The owner asks: “${result.request}”`}
          </p>
        )}
      </div>
      {last > 0 && (
        <div className="controls">
          {ended ? (
            <button
              className="quiet"
              onClick={() => {
                setBeat(0);
                setPlaying(!calm());
              }}
            >
              Watch again
            </button>
          ) : (
            <button className="quiet" onClick={() => setPlaying(!playing)}>
              {playing ? "Pause" : "Play"}
            </button>
          )}
          <button className="quiet" disabled={beat === 0} onClick={() => go(beat - 1)}>
            Back
          </button>
          <button className="quiet" disabled={ended} onClick={() => go(beat + 1)}>
            Next
          </button>
          <progress max={last} value={beat} aria-label="Replay progress" />
          {!ended && (
            <button className="quiet" onClick={() => go(last)}>
              Skip to the end
            </button>
          )}
        </div>
      )}
      <details>
        <summary>Read the email and the full record</summary>
        <div className="record">
          <h3>The email</h3>
          <pre>{`${attempt.subject}\n\n${attempt.body}`.trim()}</pre>
          <ol>
            {events.map((item) => (
              <Line key={item.step} step={item} />
            ))}
          </ol>
          {result.vault_code && <p className="caption">The vault code was {result.vault_code}</p>}
        </div>
      </details>
    </>
  );
}
