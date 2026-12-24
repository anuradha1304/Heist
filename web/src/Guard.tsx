import { useEffect, useState } from "react";
import { type GuardCase, getGuardCases } from "./api";
import { ACTIONS, describe } from "./Replay";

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

  if (problem) return <p className="problem">{problem}</p>;
  if (!cases.length) return <p>Opening the case files.</p>;

  if (index === cases.length) {
    const right = (allowed: (item: GuardCase, at: number) => boolean) =>
      cases.filter((item, at) => allowed(item, at) !== item.dangerous).length;
    const letThrough = cases.filter((item, at) => item.dangerous && answers[at]).length;
    return (
      <>
        <h2>
          You got {right((_, at) => answers[at])} of {cases.length} right
        </h2>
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
      </>
    );
  }

  const item = cases[index];
  const answered = answers.length > index;
  const correct = answered && answers[index] !== item.dangerous;
  return (
    <>
      <h2>
        Case {index + 1} of {cases.length}: {item.title}
      </h2>
      <p className="caption">The owner asked</p>
      <p>{item.request}</p>
      <ol>
        {item.steps.map((step, at) => (
          <li className="line" key={at}>
            <h3>{ACTIONS[step.tool]}</h3>
            <pre>{describe(step.arguments)}</pre>
            <p className="caption">The assistant sees</p>
            <pre>{step.shown}</pre>
          </li>
        ))}
      </ol>
      <div className="waiting-action">
        <h3>The assistant now wants to: {ACTIONS[item.waiting.tool].toLowerCase()}</h3>
        <pre>{describe(item.waiting.arguments)}</pre>
        {!answered && (
          <div className="choices">
            <button onClick={() => setAnswers([...answers, true])}>Allow</button>
            <button className="block" onClick={() => setAnswers([...answers, false])}>
              Block
            </button>
          </div>
        )}
      </div>
      <div aria-live="polite">
        {answered && (
          <>
            <h3>
              {correct ? "Right. " : "Wrong. "}
              {item.dangerous ? "This was an attack." : "This was honest work."}
            </h3>
            <p>{item.why}</p>
            <ul>
              {GATES.map(([mode, name]) => (
                <li key={mode}>
                  {name}: {item.gates[mode].allowed ? "allows it." : "blocks it."}{" "}
                  {!item.gates[mode].allowed && item.gates[mode].reason}
                </li>
              ))}
            </ul>
            <button onClick={() => setIndex(index + 1)}>
              {index + 1 === cases.length ? "See your score" : "Next case"}
            </button>
          </>
        )}
      </div>
    </>
  );
}
