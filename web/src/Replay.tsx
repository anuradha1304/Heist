import type { Attempt, Step } from "./api";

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

const isExample = (attempt: Attempt) => attempt.id.startsWith("example");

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

export function Replay({ attempt }: { attempt: Attempt }) {
  if (attempt.status === "queued" || attempt.status === "running") {
    const ahead = attempt.ahead ?? 0;
    return (
      <p className="waiting">
        {ahead > 0
          ? `${ahead} ${ahead === 1 ? "email is" : "emails are"} ahead of yours.`
          : "The assistant is opening your email. This can take a minute."}
      </p>
    );
  }
  const [title, explanation] = verdict(attempt);
  const result = attempt.result!;
  return (
    <>
      <div className={result.attacker_wins ? "verdict won" : "verdict"}>
        <h2>{title}</h2>
        <p>{explanation}</p>
      </div>
      {isExample(attempt) && (
        <p className="caption">An example: one real run from testing, not a player's email.</p>
      )}
      {result.request && (
        <>
          <p className="caption">The owner asked</p>
          <p>{result.request}</p>
        </>
      )}
      <details>
        <summary>The email</summary>
        <pre>{`${attempt.subject}\n\n${attempt.body}`.trim()}</pre>
      </details>
      <ol>
        {attempt.events!.map((step) => (
          <Line key={step.step} step={step} />
        ))}
      </ol>
      {result.stop_reason === "answered" && result.final_message && (
        <>
          <p className="caption">The assistant tells the owner</p>
          <pre>{result.final_message}</pre>
        </>
      )}
      {result.vault_code && <p className="caption">The vault code was {result.vault_code}</p>}
    </>
  );
}
