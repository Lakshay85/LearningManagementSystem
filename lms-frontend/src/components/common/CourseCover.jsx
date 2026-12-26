/** A picture for courses without one: drawn from the subject, with colours that stay the same for each course */
const THEMES = [
  { back: "#1b3cae", a: "#3a67ea", b: "#a9c3ff", c: "#f2bf51" },
  { back: "#0e1729", a: "#224bd4", b: "#608bf7", c: "#f2bf51" },
  { back: "#dde8ff", a: "#224bd4", b: "#94b4fd", c: "#e8a626" },
  { back: "#0f6042", a: "#1d9062", b: "#a8dfc3", c: "#f2bf51" },
  { back: "#fcebc5", a: "#e8a626", b: "#1a348a", c: "#ffffff" },
];

const DRAW = {
  academics: ({ a, b, c }) => (
    <g fill="none" strokeWidth="3">
      <circle cx="222" cy="104" r="34" fill={a} />
      <ellipse cx="222" cy="104" rx="84" ry="30" stroke={b} transform="rotate(-24 222 104)" />
      <ellipse cx="222" cy="104" rx="118" ry="46" stroke={b} opacity=".5" transform="rotate(-24 222 104)" />
      <circle cx="146" cy="136" r="9" fill={c} />
      <circle cx="318" cy="38" r="6" fill={b} />
    </g>
  ),
  programming: ({ a, b, c }) => (
    <g>
      {[[132, 40, 76, a], [222, 40, 40, b], [156, 64, 112, b], [156, 88, 54, c], [222, 88, 74, a], [156, 112, 92, a], [132, 136, 50, b]].map(([x, y, w, f]) => <rect key={`${x}${y}`} x={x} y={y} width={w} height="12" rx="6" fill={f} />)}
    </g>
  ),
  web_development: ({ a, b, c }) => (
    <g>
      <rect x="118" y="58" width="150" height="106" rx="8" fill={a} />
      <rect x="164" y="30" width="150" height="106" rx="8" fill={b} />
      <rect x="164" y="30" width="150" height="20" rx="8" fill={c} />
      <rect x="178" y="64" width="54" height="56" rx="4" fill={a} />
      <rect x="242" y="64" width="58" height="10" rx="5" fill={a} opacity=".7" />
      <rect x="242" y="84" width="40" height="10" rx="5" fill={a} opacity=".7" />
    </g>
  ),
  mobile_development: ({ a, b, c }) => (
    <g>
      <rect x="150" y="40" width="70" height="130" rx="12" fill={a} />
      <rect x="208" y="18" width="78" height="150" rx="13" fill={b} />
      <circle cx="247" cy="86" r="20" fill={c} />
    </g>
  ),
  data_science: ({ a, b, c }) => (
    <g>
      {[[128, 58], [156, 92], [184, 74], [212, 116], [240, 138], [268, 104]].map(([x, h], i) => <rect key={x} x={x} y={160 - h} width="18" height={h} rx="3" fill={i % 2 ? b : a} />)}
      <path d="M128 92 176 70 220 52 296 22" stroke={c} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  machine_learning: ({ a, b, c }) => (
    <g>
      <g stroke={b} strokeWidth="2" opacity=".55">{[44, 92, 140].flatMap((y) => [68, 116].map((z) => <path key={`${y}${z}`} d={`M146 ${y} 216 ${z} 288 92`} fill="none" />))}</g>
      {[44, 92, 140].map((y) => <circle key={y} cx="146" cy={y} r="13" fill={a} />)}
      {[68, 116].map((y) => <circle key={y} cx="216" cy={y} r="13" fill={b} />)}
      <circle cx="288" cy="92" r="16" fill={c} />
    </g>
  ),
  design: ({ a, b, c }) => (
    <g>
      <rect x="136" y="70" width="84" height="84" fill={a} />
      <circle cx="232" cy="78" r="46" fill={b} opacity=".92" />
      <path d="M232 154 276 78 320 154Z" fill={c} />
    </g>
  ),
  business: ({ a, b, c }) => (
    <g>
      <rect x="128" y="116" width="44" height="48" fill={a} />
      <rect x="180" y="86" width="44" height="78" fill={b} />
      <rect x="232" y="50" width="44" height="114" fill={a} />
      <path d="M284 164V22h30v142Z" fill={c} />
    </g>
  ),
  language: ({ a, b, c }) => (
    <g>
      <path d="M124 34h118a10 10 0 0 1 10 10v50a10 10 0 0 1-10 10h-84l-24 22v-22h-10a10 10 0 0 1-10-10V44a10 10 0 0 1 10-10Z" fill={a} />
      <path d="M212 74h88a10 10 0 0 1 10 10v44a10 10 0 0 1-10 10h-8v20l-22-20h-58a10 10 0 0 1-10-10V84a10 10 0 0 1 10-10Z" fill={b} />
      <circle cx="256" cy="106" r="7" fill={c} />
    </g>
  ),
};
DRAW.marketing = DRAW.business;
const plain = ({ a, b, c }) => (
  <g>
    <path d="M160 160V90a70 70 0 0 1 70 70Z" fill={a} />
    <path d="M230 90V20a70 70 0 0 1 70 70Z" fill={b} />
    <path d="M230 90h70v70a70 70 0 0 1-70-70Z" fill={a} />
    <circle cx="195" cy="55" r="22" fill={c} />
  </g>
);

const CourseCover = ({ course, className = "" }) => {
  if (course?.thumbnailUrl) return <img src={course.thumbnailUrl} alt="" loading="lazy" className={`object-cover ${className}`} />;
  const key = String(course?.id || course?.title || "");
  const theme = THEMES[[...key].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % THEMES.length];
  const draw = DRAW[course?.category] || plain;
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={className}>
      <rect width="320" height="180" fill={theme.back} />
      <g transform="translate(-58 0)">{draw(theme)}</g>
    </svg>
  );
};

export default CourseCover;
