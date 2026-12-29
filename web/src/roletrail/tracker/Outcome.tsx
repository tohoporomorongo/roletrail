const tones: Record<string, string> = {
  Accepted: "Offers",
  Rejected: "Rejected",
  Withdrawn: "Closed",
  Declined: "Closed",
};

export function Outcome({ value }: { value: string }) {
  return <span className={"pill " + (tones[value] ?? "")}>{value}</span>;
}
