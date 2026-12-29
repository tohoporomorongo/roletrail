export function dayIn(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;

  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Noon keeps the chosen day intact around daylight saving changes.
export function dayToInstant(day: string, timeZone: string) {
  if (day === dayIn(timeZone)) return new Date().toISOString();

  const noon = new Date(day + "T12:00:00Z");
  const local = new Date(noon.toLocaleString("en-US", { timeZone }) + " UTC");

  return new Date(2 * noon.getTime() - local.getTime()).toISOString();
}
