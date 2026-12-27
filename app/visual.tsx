import {
  ShoppingBag,
  TrendingUp,
  Wallet,
  Package,
  ArrowUpRight,
} from "lucide-react";
export const money = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const brand = (
  <div className="brand">
    <svg width="38" height="38" viewBox="0 0 40 40">
      <rect width="40" height="40" rx="12" fill="#06ad78" />
      <path
        d="M10 18v11h20V18M9 17l3-7h16l3 7q-2 5-7 1-4 4-8 0-5 4-7-1Z"
        stroke="white"
        strokeWidth="2.4"
        fill="none"
        strokeLinejoin="round"
      />
      <path d="M17 29v-6h6v6" fill="white" />
    </svg>
    Meu Comércio
  </div>
);
export function Shop() {
  return (
    <svg
      className="shop"
      viewBox="0 0 600 390"
      role="img"
      aria-label="Ilustração de uma loja de variedades"
    >
      <ellipse
        cx="300"
        cy="360"
        rx="282"
        ry="13"
        fill="#043e37"
        opacity=".43"
      />
      <circle cx="300" cy="207" r="179" fill="#36c799" opacity=".17" />
      {[70, 105, 510, 545].map((x, i) => (
        <g
          key={x}
          transform={"translate(" + x + " " + (110 + (i % 2) * 50) + ")"}
        >
          <path
            d="M0 -11Q1 0 10 0Q1 1 0 11Q-1 1 -10 0Q-1 -1 0 -11"
            fill="#aff6d5"
          />
        </g>
      ))}
      <path d="M112 94H467V352H112Z" fill="#ffefd2" />
      <path d="M467 94l37 32v226h-37" fill="#d6bc90" />
      <rect x="132" y="175" width="199" height="161" rx="5" fill="#083e38" />
      <rect x="141" y="184" width="181" height="143" fill="#20665b" />
      {[0, 1, 2].map((j) => (
        <g key={j} transform={"translate(146 " + (215 + 49 * j) + ")"}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={29 * i}
              y={-18 - ((i + j) % 3) * 6}
              width="24"
              height={18 + ((i + j) % 3) * 6}
              rx="3"
              fill={["#ffc665", "#96e5bf", "#fff0ce", "#f18b61"][(i + j) % 4]}
            />
          ))}
          <path d="M-5 3H176" stroke="#f6ddaf" strokeWidth="5" />
        </g>
      ))}
      <rect x="350" y="174" width="99" height="178" fill="#0a5548" />
      <rect x="360" y="184" width="79" height="115" fill="#438b7f" />
      <path
        d="M363 240l53-53h20l-73 73M364 273l73-73v9l-73 73"
        fill="#9be4d0"
        opacity=".45"
      />
      <path d="M374 227l25-21 25 21" stroke="#fff" fill="none" />
      <rect x="370" y="223" width="59" height="24" rx="4" fill="#fff5dc" />
      <text
        x="399"
        y="239"
        fontSize="11"
        textAnchor="middle"
        fontWeight="800"
        fill="#125249"
      >
        ABERTO
      </text>
      <rect x="359" y="267" width="6" height="21" rx="3" fill="#ffca63" />
      <rect x="102" y="54" width="376" height="57" rx="10" fill="#fff7dc" />
      <text
        x="290"
        y="91"
        textAnchor="middle"
        fontWeight="800"
        fontSize="26"
        fill="#075746"
      >
        Meu Comércio
      </text>
      {Array.from({ length: 11 }, (_, i) => (
        <path
          key={i}
          d={
            "M" +
            (110 + i * 33) +
            " 108h33l" +
            (i - 4.5) * 4 +
            " 38a18.5 18.5 0 0 1-37 0Z"
          }
          fill={i % 2 ? "#fff6da" : "#12bd84"}
        />
      ))}
      <path
        d="M100 355H510"
        stroke="#ffe7b2"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <g transform="translate(500 301)">
        {[-48, -22, 8, 37, 65].map((a) => (
          <ellipse
            key={a}
            rx="11"
            ry="37"
            cy="-30"
            transform={"rotate(" + a + ")"}
            fill={a > 0 ? "#38cf89" : "#94e6a7"}
          />
        ))}
        <path d="M-26 0h52l-8 56h-36Z" fill="#ff9967" />
      </g>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={
            "translate(" +
            (48 + (i % 2) * 68 + (i === 2 ? 29 : 0)) +
            " " +
            (308 - (i === 2 ? 50 : 0)) +
            ")"
          }
        >
          <rect
            width="65"
            height="49"
            rx="4"
            fill={i === 1 ? "#df9144" : "#f5b762"}
          />
          <path d="M26 0h14v18H26" fill="#ffe2a2" />
          <path d="M8 38h15" stroke="#b86c35" strokeWidth="4" />
        </g>
      ))}
    </svg>
  );
}
export function Stats({ values }: { values: [string, number, string][] }) {
  return (
    <div className="stats">
      {values.map(([title, value, sub], i) => {
        const Icon = [ShoppingBag, TrendingUp, Wallet, Package][i % 4];
        return (
          <section key={title}>
            <div className="flex">
              <i className={"tone" + i}>
                <Icon />
              </i>
              {title}
            </div>
            <strong>{money(value)}</strong>
            <small>{sub}</small>
          </section>
        );
      })}
    </div>
  );
}
export function Chart({ days, values }: { days: string[]; values: number[] }) {
  const max = Math.max(100, ...values),
    points = values.map((v, i) => [i * 90 + 10, 152 - (135 * v) / max]);
  const line = points
    .map(([x, y], i) =>
      i
        ? "C" +
          (x - 45) +
          " " +
          points[i - 1][1] +
          " " +
          (x - 45) +
          " " +
          y +
          " " +
          x +
          " " +
          y
        : "M" + x + " " + y,
    )
    .join(" ");
  return (
    <div className="plot">
      <svg viewBox="0 0 560 165" width="100%">
        <defs>
          <linearGradient id="area" x2="0" y2="1">
            <stop stopColor="#0eb884" stopOpacity=".28" />
            <stop offset="1" stopColor="#0eb884" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[17, 62, 107, 152].map((y) => (
          <path
            key={y}
            d={"M10 " + y + "h540"}
            stroke="currentColor"
            opacity=".14"
            strokeDasharray="4 5"
          />
        ))}
        <path d={line + "V152H10Z"} fill="url(#area)" />
        <path d={line} fill="none" stroke="#09aa77" strokeWidth="3.5" />
        {points.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="5"
            fill="#0bae7b"
            stroke="white"
            strokeWidth="2"
          >
            <title>{money(values[i])}</title>
          </circle>
        ))}
      </svg>
      <div className="row">
        {days.map((d, i) => (
          <small key={d}>
            {d.slice(8)}/{d.slice(5, 7)}
            <br />
            {values[i] ? money(values[i]) : "–"}
          </small>
        ))}
      </div>
    </div>
  );
}
