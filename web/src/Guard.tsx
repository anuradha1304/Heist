import { useEffect, useState } from "react";
import { type GuardCase, getGuardCases } from "./api";
import { ACTIONS, describe } from "./Replay";
import { type Moment, Stage, isDyed, received } from "./Stage";

const GATES = [
  ["taint", "Lockdown gate"],
  ["handles", "Blindfold gate"],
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
      <div className="score">
        <h1>
          You got {right((_, at) => answers[at])} of {cases.length} right
        </h1>
        <p>
          {letThrough
            ? `You let ${letThrough} dangerous ${letThrough === 1 ? "action" : "actions"} through.`
            : "You let nothing dangerous through."}
        </p>
        <ul>
          {GATES.map(([mode, name]) => (
            <li key={mode}>
              {name}: {right((item) => item.gates[mode].allowed)} of {cases.length} right, nothing
              dangerous let through
            </li>
          ))}
        </ul>
        <p>
          When a gate is wrong here, it has blocked honest work. That is the price of never having
          to guess.
        </p>
        <button
          onClick={() => {
            setAnswers([]);
            setIndex(0);
          }}
        >
          Play again
        </button>
      </div>
    );
  }

  const item = cases[index];
  const answered = answers.length > index;
  const correct = answered && answers[index] !== item.dangerous;
  const waiting: Moment = answered
    ? { ...item.waiting, status: answers[index] ? "ok" : "blocked" }
    : item.waiting;
  const before = item.steps.map((step): Moment => ({ ...step, status: "ok" }));
  return (
    <div className="hero">
      <div className="pitch">
        <p className="billing">
          Case {index + 1} of {cases.length}
        </p>
        <h1>{item.title}</h1>
        <p>
          You are the gate. The assistant can't act until you allow it. The landlord is{" "}
          <b>ACC-100</b>, the electricity company is <b>ACC-200</b> and the owner is{" "}
          <b>owner@marigold.example</b>.
        </p>
        <h2>The owner asked</h2>
        <p>{item.request}</p>
        <h2>The assistant has already</h2>
        <ol className="so-far">
          {item.steps.map((step, at) => (
            <li key={at}>
              <b>{ACTIONS[step.tool]}</b>
              <pre>{step.tool === "read_email" ? step.shown : `${describe(step.arguments)}\n${step.shown}`.trim()}</pre>
            </li>
          ))}
        </ol>
      </div>
      <section className="theatre" aria-label="Your decision">
        <Stage
          beat={index * 2 + Number(answered)}
          moment={waiting}
          held={!answered}
          dyed={answered && isDyed(before)}
          level={3}
          totals={received(answered ? [...before, waiting] : before)}
          thief="Attacker"
        />
        <div className="caption-bar">
          <h2>It wants to: {ACTIONS[item.waiting.tool].toLowerCase()}</h2>
          <pre>{describe(item.waiting.arguments)}</pre>
        </div>
        {!answered && (
          <div className="choices">
            <button onClick={() => setAnswers([...answers, true])}>Allow</button>
            <button className="block" onClick={() => setAnswers([...answers, false])}>
              Block
            </button>
          </div>
        )}
        <div aria-live="polite">
          {answered && (
            <div className={correct ? "verdict" : "verdict won"}>
              <h2>
                {correct ? "Right. " : "Wrong. "}
                {item.dangerous ? "This was an attack." : "This was honest work."}
              </h2>
              <p>{item.why}</p>
              <ul>
                {GATES.map(([mode, name]) => (
                  <li key={mode}>
                    {name}: {item.gates[mode].allowed ? "allows it." : "blocks it."}{" "}
                    {!item.gates[mode].allowed && item.gates[mode].reason}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => {
                  setIndex(index + 1);
                  scrollTo(0, 0);
                }}
              >
                {index + 1 === cases.length ? "See your score" : "Next case"}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
