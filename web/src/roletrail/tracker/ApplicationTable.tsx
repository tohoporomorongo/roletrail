import { FileText } from "lucide-react";
import { previewUrl, type Card } from "./api";
import { formatDate } from "./dates";
import { Outcome } from "./Outcome";

const tone = (company: string) =>
  [...company].reduce((sum, c) => sum + c.codePointAt(0)!, 0) % 5;

export function Company({ item }: { item: Pick<Card, "company" | "role"> }) {
  return (
    <>
      <i className={"logo logo" + tone(item.company)}>
        {[...item.company][0]?.toUpperCase()}
      </i>
      <span>
        {item.company}
        <small>{item.role}</small>
      </span>
    </>
  );
}

export function ApplicationTable({
  items,
  timeZone,
}: {
  items: Card[];
  timeZone: string;
}) {
  return (
    <table className="applications">
      <thead>
        <tr>
          <th>Company & role</th>
          <th>Applied</th>
          <th>Resume</th>
          <th>Stage</th>
          <th>Outcome</th>
        </tr>
      </thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.id}>
            <td>
              <a className="company" href={"#applications/" + a.id}>
                <Company item={a} />
              </a>
            </td>
            <td>{formatDate(a.appliedAt, timeZone)}</td>
            <td>
              {a.resume ? (
                <a href={previewUrl(a.resume)} target="_blank" rel="noreferrer">
                  <FileText size={14} /> {a.resume.label} v{a.resume.version}
                </a>
              ) : (
                "—"
              )}
            </td>
            <td>{a.stage}</td>
            <td>
              <Outcome value={a.outcome} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
