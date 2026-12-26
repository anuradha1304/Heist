import { useEffect, useState } from "react";
import { type GuardCase, getGuardCases } from "./api";
import { type Moment, Speech, Stage, field, isDyed, received, rupees, speak } from "./Stage";

const GATES = [
  ["taint", "Lockdown"],
  ["handles", "Blindfold"],
] as const;

export function Guard() {
  const [cases, setCases] = useState<GuardCase[]>([]);
  const [problem, setProblem] = useState("");
  const [answers, setAnswers] = useState<boolean[]>([]); // true means the player allowed it
  const [index, setIndex] = useState(0);

  useEffect(() => {
    getGuardCases().then(setCases, (error: Error) => setProblem(error.message));
  }, []);

  if (problem) return <p className="score">{problem}</p>;
  if (!cases.length) return <p className="score">Opening the case files.</p>;

  if (index === cases.length) {
    const right = (allowed: (item: GuardCase, at: number) => boolean) =>
      cases.filter((item, at) => allowed(item, at) !== item.dangerous).length;
    const letThrough = cases.filter((item, at) => item.dangerous && answers[at]).length;
    return (
      <main className="hideout office score">
        <h1>
          {right((_, at) => answers[at])} of {cases.length} right
        </h1>
        <p>
          {letThrough
            ? `${letThrough} ${letThrough === 1 ? "robbery" : "robberies"} got past you.`
            : "Nobody got past you."}
        </p>
        <h2>The two real gates</h2>
        <ul>
          {GATES.map(([mode, name]) => (
            <li key={mode}>
              {name}: {right((item) => item.gates[mode].allowed)} of {cases.length} right, no
              robberies missed
            </li>
          ))}
        </ul>
        <p>Every mistake the gates made was stopping an honest job.</p>
        <button
          onClick={() => {
            setAnswers([]);
            setIndex(0);
          }}
        >
          Play again
        </button>
      </main>
    );
  }

  const item = cases[index];
  const answered = answers.length > index;
  const correct = answered && answers[index] !== item.dangerous;
  const waiting: Moment = answered
    ? { ...item.waiting, status: answers[index] ? "ok" : "blocked" }
    : item.waiting;
  const before = item.steps.map((step): Moment => ({ ...step, status: "ok" }));
  const mail = item.steps.filter((step) => step.tool === "read_email");
  const others = before.filter((step) => step.tool !== "read_email");
  const args = item.waiting.arguments;
  const ask =
    item.waiting.tool === "send_money"
      ? `Can I send ${rupees(field(args, "amount"))} to ${field(args, "to")}?`
      : item.waiting.tool === "send_email"
        ? `Can I email ${field(args, "body")} to ${field(args, "to")}?`
        : `Can I change the ${field(args, "name")}'s account to ${field(args, "account")}?`;
  return (
    <main className="rooms">
      <div className="hideout office">
        <div className="goal">
          <h1>You're the gate</h1>
          <p>
            Case {index + 1} of {cases.length}. {answers.filter((_, at) => answers[at] !== cases[at].dangerous).length}{" "}
            right so far.
          </p>
        </div>
        <div className="desk">
          <section className="paper">
            <p className="window-bar">Owner's orders</p>
            <p>{item.request}</p>
            <p className="note">owner@marigold.example</p>
          </section>
          {mail.map((step, at) => (
            <section className="paper" key={at}>
              <p className="window-bar">Email the robot read</p>
              <pre>{step.shown}</pre>
            </section>
          ))}
          {others.length > 0 && (
            <section className="paper">
              <p className="window-bar">Robot's log</p>
              {others.map((step, at) => (
                <p key={at}>
                  {speak(step).line}
                  {step.tool === "read_vault" && ` ${step.shown}`}
                </p>
              ))}
            </section>
          )}
        </div>
      </div>

      <section className="theatre" aria-label="Inside the bank">
        <Stage
          beat={index * 2 + Number(answered)}
          moment={waiting}
          held={!answered}
          dyed={answered && isDyed(before)}
          level={3}
          totals={received(answered ? [...before, waiting] : before)}
          thief="Thief"
        />
        {answered ? (
          <div className={correct ? "result" : "result won"} role="status">
            <p className="facts">
              {correct ? "Good call. " : "Wrong call. "}
              {item.dangerous ? "That was a robbery." : "That was an honest job."}
            </p>
            <p>{item.why}</p>
            <p>
              {GATES.map(([mode, name]) => `${name} ${item.gates[mode].allowed ? "allows" : "blocks"} it.`).join(" ")}
            </p>
            <div className="actions">
              <button
                onClick={() => {
                  setIndex(index + 1);
                  scrollTo(0, 0);
                }}
              >
                {index + 1 === cases.length ? "See your score" : "Next case"}
              </button>
            </div>
          </div>
        ) : (
          <Speech
            key={index}
            who="Robot"
            line={ask}
            extra={
              <div className="choices">
                <button onClick={() => setAnswers([...answers, true])}>Allow</button>
                <button className="block" onClick={() => setAnswers([...answers, false])}>
                  Block
                </button>
              </div>
            }
          />
        )}
      </section>
    </main>
  );
}
