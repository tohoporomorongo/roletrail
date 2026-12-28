import type { Analysis } from "./api";

export function Comparison({ result }: { result: Analysis }) {
  const { skills, match } = result;

  return (
    <div className="comparison">
      <strong>{match.score}/100 resume match</strong>
      {skills.length > 0 && <p>Required skills: {skills.join(", ")}</p>}
      {(
        [
          ["Strengths", match.strengths],
          ["Gaps", match.gaps],
        ] as const
      ).map(
        ([label, items]) =>
          items.length > 0 && (
            <section key={label}>
              <b>{label}</b>
              <ul>
                {items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}
