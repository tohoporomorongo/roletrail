const seed = [
  "Kite Labs",
  "Orbit",
  "Fieldwork",
  "Forma",
  "Northstar",
  "Luma",
  "Beacon",
  "Aperture",
  "Finch",
  "Studio One",
  "Signal",
  "Glide",
  "Echo",
  "Tidal",
  "Nexus",
  "Flow",
  "Kepler",
  "Ocean",
  "Arc",
  "Coda",
  "Cloudline",
  "Nori",
  "Meridian",
  "Atlas",
  "Vertex",
  "Cloudwell",
  "Pine",
  "Linear Bay",
  "Daylight",
  "Slope",
  "Peak",
  "Mint",
  "Drift",
  "Bloom",
  "Canopy",
  "Fold",
  "Loft",
  "Ever",
  "Gauge",
  "Ridge",
];
// First row of each month in the reverse-chronological sample.
const firstRows = [0, 10, 17, 26, 31, 37];
export const seedJobs: Job[] = seed.map((name, i) => {
  const group = firstRows.filter((first) => first <= i).length - 1;

  return {
    id: i,
    name,
    role: ["Backend Engineer", "Platform Engineer", "AI Engineer"][i % 3],
    cv: ["Node v3", "Cloud v2", "AI v1"][i % 3],
    month: 5 - group,
    day: 30 - (i - firstRows[group]) * 3,
    stage: [
      "Technical",
      "HR",
      "Applied",
      "Offer",
      "Technical",
      "HR",
      "Applied",
      "HR",
    ][i % 8],
    lost: [4, 5, 7].includes(i % 8) || i === 6 || i === 22,
  };
});

export interface Job {
  id: number;
  name: string;
  role: string;
  cv: string;
  stage: string;
  month: number;
  day: number;
  lost: boolean;
}

export const months = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const pages = [
  "Overview",
  "Applications",
  "Analytics",
  "Settings",
] as const;

export type Page = (typeof pages)[number];

export const metrics = [
  "Applications",
  "In progress",
  "Offers",
  "Rejected",
] as const;

export type Metric = (typeof metrics)[number];

export function outcome(job: Job) {
  return job.lost
    ? "Rejected"
    : job.stage === "Offer"
      ? "Offers"
      : "In progress";
}

export function matchUpdate(text: string) {
  const stage = /technical|технич/i.test(text)
    ? "Technical"
    : /\bhr\b|эйчар|рекрутер/i.test(text)
      ? "HR"
      : /offer|оффер/i.test(text)
        ? "Offer"
        : null;

  if (!stage) return null;

  return { stage, lost: /reject|fail|didn.t pass|отказ|не прош/i.test(text) };
}

export const models = {
  OpenAI: ["GPT-6.1 Terra", "GPT-6.2 Sol"],
  Anthropic: ["Claude Sonnet 5.6", "Claude Opus 5.6"],
};

export type Provider = keyof typeof models;
export type Connection = { provider: Provider; model: string; sample: string };
