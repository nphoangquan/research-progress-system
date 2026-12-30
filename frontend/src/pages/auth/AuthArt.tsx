import type { CSSProperties, ReactNode } from 'react';

const ROAD =
  'M40 690H400C515 690 515 552 400 552H200C85 552 85 414 200 414H400C515 414 515 276 400 276H200C85 276 85 138 200 138H480';

interface Stop {
  at: number; // Percent of the road
  x: number; // Where its picture stands
  y: number;
  width: number;
  name: string;
  picture: ReactNode;
}

const STOPS: Stop[] = [
  {
    at: 6.7,
    x: 150,
    y: 566,
    width: 80,
    name: 'Đề cương',
    picture: (
      <g transform="rotate(-5 40 52)">
        <rect className="paper" width="80" height="100" rx="6" />
        <path className="ink" d="M14 20h34" strokeWidth="6" />
        <path className="ink thin" d="M14 38h52M14 50h52M14 62h40M14 74h48" />
      </g>
    ),
  },
  {
    at: 30.5,
    x: 262,
    y: 440,
    width: 132,
    name: 'Dữ liệu',
    picture: (
      <g>
        <rect className="paper" width="132" height="88" rx="8" />
        <path className="ink thin" d="M16 70h100" />
        {[22, 38, 30, 50].map((height, index) => (
          <rect
            key={height}
            className={index === 3 ? 'accent grow' : 'fill grow'}
            x={22 + index * 24}
            y={70 - height}
            width="14"
            height={height}
            rx="2"
          />
        ))}
      </g>
    ),
  },
  {
    at: 48.2,
    x: 190,
    y: 304,
    width: 142,
    name: 'Nhận xét',
    picture: (
      <g>
        <path
          className="paper"
          d="M12 0h118a12 12 0 0 1 12 12v48a12 12 0 0 1-12 12H46L26 90V72H12A12 12 0 0 1 0 60V12A12 12 0 0 1 12 0z"
        />
        <path className="ink thin" d="M18 22h104M18 38h70" />
        <path className="fix" d="M18 54c8-6 12 6 20 0s12 6 20 0 12 6 20 0" />
      </g>
    ),
  },
  {
    at: 71.7,
    x: 262,
    y: 158,
    width: 84,
    name: 'Duyệt bài',
    picture: (
      <g transform="rotate(4 45 52)">
        <rect className="paper" width="84" height="100" rx="6" />
        <path className="ink thin" d="M14 20h56M14 34h56M14 48h34" />
        <g className="stamp">
          <circle cx="64" cy="76" r="21" />
          <path d="M54 76l7 7 13-14" />
        </g>
      </g>
    ),
  },
  {
    at: 100,
    x: 416,
    y: 26,
    width: 128,
    name: 'Bảo vệ',
    picture: (
      <g>
        <path className="paper" d="M34 44v26c0 10 60 10 60 0V44L64 57z" />
        <path className="paper" d="M64 8l62 26-62 26L2 34z" />
        <path className="ink thin" d="M64 34l44 10v24" />
        <circle className="accent" cx="108" cy="72" r="6" />
        {[
          [-52, -34, '#f4b01e'],
          [-20, -52, '#e4512f'],
          [22, -50, '#f4b01e'],
          [56, -30, '#e4512f'],
          [-66, 4, '#ffffff'],
          [70, 6, '#ffffff'],
        ].map(([dx, dy, color]) => (
          <rect
            key={`${dx} ${dy}`}
            className="bit"
            x="60"
            y="30"
            width="8"
            height="8"
            rx="2"
            fill={String(color)}
            style={{ '--dx': dx, '--dy': dy } as CSSProperties}
          />
        ))}
      </g>
    ),
  },
];

/**
 * The way from the outline to the defence, walked again and again. One number, --go, moves from 0
 * to 100; the road, the walker and each stop work out where they are from it (see design.css)
 */
export default function AuthArt() {
  return (
    <div aria-hidden className="auth-art">
      <p>Từ đề cương tới ngày bảo vệ.</p>
      <svg viewBox="0 0 560 730">
        <path className="road" d={ROAD} />
        <path className="road gone" d={ROAD} pathLength="100" />
        {STOPS.map(({ at, x, y, name, picture }) => (
          <g key={name} className="stop" style={{ '--at': at } as CSSProperties}>
            <g transform={`translate(${x} ${y})`}>
              <g className="lift">{picture}</g>
            </g>
            <g className="post" style={{ offsetPath: `path('${ROAD}')` }}>
              <circle r="15" />
              <path d="M-6 0.5l4 4 8-9" />
            </g>
          </g>
        ))}
        {STOPS.map(({ x, y, width, name, at }) => (
          <text
            key={name}
            className="stop"
            style={{ '--at': at } as CSSProperties}
            x={at === 100 ? x - 24 : x + width + 24}
            y={y + 56}
            textAnchor={at === 100 ? 'end' : 'start'}
          >
            {name}
          </text>
        ))}
        <circle className="walker" r="9" style={{ offsetPath: `path('${ROAD}')` }} />
      </svg>
    </div>
  );
}
