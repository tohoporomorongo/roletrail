import { useId, type CSSProperties } from "react";
import { ButtonBase, Tooltip } from "@mui/material";
import { BriefcaseBusiness, Clock3, Trophy, CircleMinus } from "lucide-react";
import { metrics, months, outcome, type Job, type Metric } from "./data";

const icons = [BriefcaseBusiness, Clock3, Trophy, CircleMinus];
const colors = ["#6ce4bc", "#94acff", "#e4be74", "#fa9489"];
const style = (tone: string) => ({ "--tone": tone }) as CSSProperties;

function Sparkline({ values }: { values: number[] }) {
  const gradient = useId();
  const max = Math.max(...values, 1);
  const line = values
    .map(
      (v, i) =>
        (i ? "L" : "M") +
        (i * 88) / (values.length - 1) +
        " " +
        (32 - (v / max) * 27),
    )
    .join(" ");

  return (
    <svg className="spark" viewBox="0 0 88 36" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + " L88 36 L0 36 Z"} fill={"url(#" + gradient + ")"} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

type Props = { jobs: Job[]; period: number };

export function Stats({
  jobs,
  period,
  select,
}: {
  jobs: Job[];
  period: number;
  select: (metric: Metric) => void;
}) {
  return (
    <div className="stats">
      {metrics.map((metric, i) => {
        const Icon = icons[i];
        const match = jobs.filter((job) => !i || metric === outcome(job));
        const trend =
          period === 1
            ? Array.from(
                { length: 5 },
                (_, index) =>
                  match.filter((j) => Math.floor((j.day - 1) / 7) === index)
                    .length,
              )
            : months
                .map(
                  (_, month) => match.filter((j) => j.month === month).length,
                )
                .slice(-period);

        return (
          <ButtonBase
            key={metric}
            className="stat panel"
            style={style(colors[i])}
            onClick={() => select(metric)}
          >
            <span className="row">
              <i>
                <Icon size={16} />
              </i>
              {metric}
            </span>
            <strong key={match.length}>{match.length}</strong>
            <Sparkline values={trend} />
          </ButtonBase>
        );
      })}
    </div>
  );
}

export function Charts({
  jobs,
  period,
  onSelect,
}: { onSelect: (month: number, week?: number) => void } & Props) {
  const weekly = period === 1;
  const labels = weekly
    ? ["1–7", "8–14", "15–21", "22–28", "29–31"]
    : months.slice(-period);
  const counts = labels.map(
    (_, i) =>
      jobs.filter((j) =>
        weekly ? Math.floor((j.day - 1) / 7) === i : j.month === 6 - period + i,
      ).length,
  );
  const step = Math.max(1, Math.ceil(Math.max(...counts) / 4));
  const rejected = jobs.filter((job) => job.lost);
  let offset = 0;
  const segments = ["Technical", "HR", "Applied"].map((stage, i) => {
    const count = rejected.filter((j) => j.stage === stage).length;
    const size = (count * 100) / Math.max(1, rejected.length);
    const segment = {
      label: ["Technical", "HR interview", "Before HR"][i],
      color: ["#a893f6", "#76b3ff", "#f5b67d"][i],
      size,
      offset,
      count,
    };

    offset += size;

    return segment;
  });

  return (
    <div className="charts">
      <article className="panel activity">
        <div className="row between">
          <h2>Application activity</h2>
          <small>{weekly ? "December · By week" : "By month"}</small>
        </div>
        <div className="plot" key={period}>
          {[4, 3, 2, 1, 0].map((i) => (
            <span className="gridline" key={i} style={{ bottom: i * 25 + "%" }}>
              <span>{i * step}</span>
            </span>
          ))}
          {counts.map((v, i) => (
            <Tooltip
              key={i}
              title={
                v +
                (v === 1 ? " application · " : " applications · ") +
                (weekly ? "Dec " : "") +
                labels[i]
              }
              placement="top"
            >
              <button
                aria-label={
                  labels[i] +
                  ", " +
                  v +
                  (v === 1 ? " application" : " applications")
                }
                className="bar"
                onClick={() =>
                  onSelect(weekly ? 5 : 6 - period + i, weekly ? i : undefined)
                }
              >
                <span
                  className="column"
                  style={{
                    height: (v * 25) / step + "%",
                    animationDelay: 70 * i + "ms",
                  }}
                >
                  <b>{v}</b>
                </span>
                <small>{labels[i]}</small>
              </button>
            </Tooltip>
          ))}
        </div>
      </article>
      <article className="panel breakdown">
        <h2>Rejections by stage</h2>
        <div className="split">
          <div className="ring">
            <svg viewBox="0 0 120 120" key={period} aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r="51"
                fill="none"
                stroke="#31373b"
                strokeWidth="12"
              />
              {segments.map(({ label, color, size, offset }) => (
                <circle
                  key={label}
                  pathLength="100"
                  cx="60"
                  cy="60"
                  r="51"
                  fill="none"
                  stroke={color}
                  strokeWidth="12"
                  strokeDasharray={Math.max(size - 1, 0) + " 100"}
                  strokeDashoffset={-offset}
                />
              ))}
            </svg>
            <div>
              <strong>{rejected.length}</strong>
              <small>Rejected</small>
            </div>
          </div>
          <div className="legend">
            {segments.map(({ label, count, color }) => (
              <div key={label} className="row">
                <i style={{ background: color }} />
                {label}
                <b>{count}</b>
              </div>
            ))}
          </div>
        </div>
      </article>
    </div>
  );
}
