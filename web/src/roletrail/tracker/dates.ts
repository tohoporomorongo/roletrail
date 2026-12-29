export function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(value));
}

// YYYY-MM-DD of an instant in the account time zone.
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

function offset(date: Date, timeZone: string) {
  const local = new Date(date.toLocaleString("en-US", { timeZone }) + " UTC");

  return local.getTime() - Math.floor(date.getTime() / 1000) * 1000;
}

// YYYY-MM-DDTHH:mm on the account's clock to an instant.
export function localToInstant(local: string, timeZone: string) {
  const wall = new Date(local + ":00Z").getTime();
  const guess = wall - offset(new Date(wall), timeZone);

  // The second pass uses the offset in force at the result itself.
  return new Date(wall - offset(new Date(guess), timeZone)).toISOString();
}

export const instantToLocal = (value: string, timeZone: string) =>
  new Date(new Date(value).getTime() + offset(new Date(value), timeZone))
    .toISOString()
    .slice(0, 16);

export const formatTime = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));

// Noon keeps the chosen day intact around daylight saving changes.
export const dayToInstant = (day: string, timeZone: string) =>
  day === dayIn(timeZone)
    ? new Date().toISOString()
    : localToInstant(day + "T12:00", timeZone);

export const formatDay = (day: string) => formatDate(day + "T12:00:00Z", "UTC");
