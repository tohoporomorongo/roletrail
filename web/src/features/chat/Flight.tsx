export function Flight() {
  return (
    <svg
      className="flight"
      viewBox="0 0 360 160"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wing" x1="0" y1="0" x2=".75" y2="1">
          <stop stopColor="#cfc6ff" />
          <stop offset=".55" stopColor="#9678ff" />
          <stop offset="1" stopColor="#6b46ed" />
        </linearGradient>
        <linearGradient id="fold" x1=".1" y1="1" x2=".85" y2="0">
          <stop stopColor="#4627ae" />
          <stop offset="1" stopColor="#9c83ff" />
        </linearGradient>
        <linearGradient id="cloud" x2="0" y2="1">
          <stop stopColor="#e0dcff" />
          <stop offset="1" stopColor="#eeebff" />
        </linearGradient>
        <path id="star" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10" />
      </defs>
      <path
        d="M24 96c2-10 9-15 18-14 5-21 36-23 44-2 13-3 23 5 24 16"
        fill="url(#cloud)"
      />
      <path
        d="M245 119c1-9 9-16 19-14 6-24 42-28 51-1 13-3 22 4 24 15"
        fill="url(#cloud)"
      />
      <path
        d="M46 134c50 16 85-11 67-25-19-14-29 23-1 27 21 3 41-10 56-28"
        stroke="#a48bff"
        strokeWidth="2"
        strokeDasharray="4 6"
        strokeLinecap="round"
      />
      <path
        d="M123 66L249 16Q252 15 251 19L217 118Q216 121 213 119L179 96 162 110 155 79 123 70Q118 68 123 66Z"
        fill="url(#wing)"
      />
      <path d="M155 79L250 17 169 88 162 110Z" fill="url(#fold)" />
      <path d="M162 110L169 88 186 99Z" fill="#5530ce" />
      <path d="M169 88L250 17 217 118Q216 121 213 119Z" fill="url(#wing)" />
      <path d="M122 67L248 17 155 79 123 70Q120 69 122 67" fill="#b4a1ff" />
      <path
        d="M154 79L249 17 168 88"
        stroke="#e3deff"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <g fill="#8964f7">
        <use href="#star" transform="translate(111 34) scale(1.12)" />
        <use href="#star" transform="translate(283 66) scale(.83)" />
      </g>
      <g fill="#bca9ff">
        <use href="#star" transform="translate(70 49) scale(.56)" />
        <use href="#star" transform="translate(240 139) scale(.58)" />
        <circle cx="307" cy="39" r="3" />
        <circle cx="154" cy="21" r="2.6" />
        <circle cx="138" cy="93" r="2.2" />
        <circle cx="268" cy="94" r="2.4" />
        <circle cx="23" cy="116" r="2" />
      </g>
    </svg>
  );
}
