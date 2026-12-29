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

export function StatTiles({
  tiles,
}: {
  tiles: {
    label: string;
    value: number;
    trend?: number[];
    onSelect: () => void;
  }[];
}) {
  return (
    <div className="stats">
      {tiles.map(({ label, value, trend, onSelect }, i) => {
        const Icon = icons[i];

        return (
          <ButtonBase
            key={label}
            className="stat panel"
            style={style(colors[i])}
            onClick={onSelect}
          >
            <span className="row">
              <i>
                <Icon size={16} />
              </i>
              {label}
            </span>
            <strong key={value}>{value}</strong>
            {trend && <Sparkline values={trend} />}
          </ButtonBase>
        );
      })}
    </div>
  );
}

export type Bar = { label: string; count: number; hint?: string };

export function Bars({
  metric = "application",
  caption,
  bars,
  onSelect,
}: {
  caption: React.ReactNode;
  metric?: "application" | "rejection";
  bars: Bar[];
  onSelect: (index: number) => void;
}) {
  const amount = (n: number) => n + " " + metric + (n === 1 ? "" : "s");
  const step = Math.max(
    1,
    Math.ceil(Math.max(...bars.map((b) => b.count)) / 4),
  );

  return (
    <article className="panel activity" data-metric={metric}>
      <div className="row between">
        <h2>Application activity</h2>
        {typeof caption === "string" ? <small>{caption}</small> : caption}
      </div>
      <div className="plot" key={metric + bars.length}>
        {[4, 3, 2, 1, 0].map((i) => (
          <span className="gridline" key={i} style={{ bottom: i * 25 + "%" }}>
            <span>{i * step}</span>
          </span>
        ))}
        {bars.map(({ label, count, hint }, i) => (
          <Tooltip
            key={i}
            title={amount(count) + " · " + (hint ?? label)}
            placement="top"
          >
            <button
              aria-label={label + ", " + amount(count)}
              className="bar"
              onClick={() => onSelect(i)}
            >
              <span
                className="column"
                style={{
                  height: (count * 25) / step + "%",
                  animationDelay: 70 * i + "ms",
                }}
              >
                <b>{count}</b>
              </span>
              <small>{label}</small>
            </button>
          </Tooltip>
        ))}
      </div>
    </article>
  );
}

export type Segment = {
  label: string;
  count: number;
  color: string;
  onSelect?: () => void;
};

export function Ring({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  const sizes = segments.map((s) => (s.count * 100) / Math.max(1, total));

  return (
    <article className="panel breakdown">
      <h2>Rejections by stage</h2>
      <div className="split">
        <div className="ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle
              cx="60"
              cy="60"
              r="51"
              fill="none"
              stroke="#31373b"
              strokeWidth="12"
            />
            {segments.map(({ label, color }, i) => (
              <circle
                key={label}
                pathLength="100"
                cx="60"
                cy="60"
                r="51"
                fill="none"
                stroke={color}
                strokeWidth="12"
                strokeDasharray={Math.max(sizes[i] - 1, 0) + " 100"}
                strokeDashoffset={
                  -sizes.slice(0, i).reduce((sum, size) => sum + size, 0)
                }
              />
            ))}
          </svg>
          <div>
            <strong>{total}</strong>
            <small>Rejected</small>
          </div>
        </div>
        <div className="legend">
          {segments.map(({ label, count, color, onSelect }) => {
            const content = (
              <>
                <i style={{ background: color }} />
                {label}
                <b>{count}</b>
              </>
            );

            return onSelect ? (
              <button key={label} className="row plain" onClick={onSelect}>
                {content}
              </button>
            ) : (
              <div key={label} className="row">
                {content}
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}

type Props = { jobs: Job[]; period: number };

const week = (job: Job) => Math.floor((job.day - 1) / 7);

export function Stats({
  jobs,
  period,
  select,
}: { select: (metric: Metric) => void } & Props) {
  return (
    <StatTiles
      tiles={metrics.map((metric, i) => {
        const match = jobs.filter((job) => !i || metric === outcome(job));
        const trend =
          period === 1
            ? [0, 1, 2, 3, 4].map(
                (index) => match.filter((j) => week(j) === index).length,
              )
            : months
                .map(
                  (_, month) => match.filter((j) => j.month === month).length,
                )
                .slice(-period);

        return {
          label: metric,
          value: match.length,
          trend,
          onSelect: () => select(metric),
        };
      })}
    />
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
  const lost = jobs.filter((job) => job.lost);

  return (
    <div className="charts">
      <Bars
        caption={weekly ? "December · By week" : "By month"}
        bars={labels.map((label, i) => ({
          label,
          hint: weekly ? "Dec " + label : label,
          count: jobs.filter((j) =>
            weekly ? week(j) === i : j.month === 6 - period + i,
          ).length,
        }))}
        onSelect={(i) =>
          onSelect(weekly ? 5 : 6 - period + i, weekly ? i : undefined)
        }
      />
      <Ring
        key={period}
        segments={["Technical", "HR", "Applied"].map((stage, i) => ({
          label: ["Technical", "HR interview", "Before HR"][i],
          color: ["#a893f6", "#76b3ff", "#f5b67d"][i],
          count: lost.filter((j) => j.stage === stage).length,
        }))}
      />
    </div>
  );
}
