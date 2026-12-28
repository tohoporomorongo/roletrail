const designs = [
  ["#1869ee", "M5 8l8-4 6 3-8 4v9l-6-3zm9 6 9-5v5l-9 5zm0 7 9-5v4l-9 5z"],
  ["#7c42ed", "M4 21V7l5-3 10 11V7l5-3v17l-5 3L9 13v8l-5 3z"],
  [
    "#089e83",
    "M14 3a11 11 0 1 0 11 11h-9l-4 4h7a7 7 0 1 1 0-9l3-3a11 11 0 0 0-8-3",
  ],
  ["#f26a29", "M3 21L10 7h5L8 21zm8 0 7-14h5l-7 14zm8 0 4-8 3 8z"],
  ["#27314c", "M14 2 25 8 14 14 3 8zM3 12l11 6 11-6v6l-11 6-11-6z"],
  ["#d33773", "M4 4h7v13h13v7H4zm11 0h9v9h-9z"],
];

export function CompanyIcon({ id }: { id: number }) {
  const [color, path] = designs[(id - 1) % designs.length];

  return (
    <svg
      viewBox="0 0 28 28"
      className="company-icon"
      style={{ background: color }}
      aria-hidden="true"
    >
      <path fill="white" d={path} />
    </svg>
  );
}
