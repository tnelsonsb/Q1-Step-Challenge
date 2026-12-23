import { weekRange } from "@/lib/format";
import type { Stop } from "@/lib/types";

const WIDTH = 640;
const HEIGHT = 96;

/** The route is one rolling line: a coast walk with the climb to Haleakalā at the end. */
function point(t: number) {
  const x = 14 + t * (WIDTH - 28);
  const y = 72 + Math.sin(t * Math.PI * 5) * 9 - 46 * Math.pow(t, 4);
  return [x, y] as const;
}
const line = (from: number, to: number) =>
  Array.from({ length: 41 }, (_, i) => point(from + ((to - from) * i) / 40))
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join("");

export function Destination({ stop, total, eyebrow, heading: Heading = "h1" }: { stop: Stop; total: number; eyebrow: string; heading?: "h1" | "h2" }) {
  const at = total > 1 ? (stop.stop_number - 1) / (total - 1) : 0;
  return (
    <section className="destination" aria-labelledby="destination">
      <p className="destination-when">{eyebrow}, {weekRange(stop.week_start)}</p>
      <Heading id="destination">{stop.stop_name}</Heading>
      <p className="destination-prompt">{stop.prompt}</p>
      {stop.prize_name && <p className="destination-prize"><b>Prize drawing:</b> {stop.prize_name}</p>}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Virtual trail: stop ${stop.stop_number} of ${total}`}>
        <path d={line(0, 1)} className="trail-ahead" />
        {at > 0 && <path d={line(0, at)} className="trail-done" />}
        {Array.from({ length: total }, (_, i) => {
          const [cx, cy] = point(total > 1 ? i / (total - 1) : 0);
          const here = i === stop.stop_number - 1;
          return <circle key={i} cx={cx} cy={cy} r={here ? 11 : 5} className={here ? "stop-here" : i < stop.stop_number ? "stop-done" : "stop-ahead"} />;
        })}
      </svg>
      <p className="destination-count">Virtual stop {stop.stop_number} of {total}</p>
    </section>
  );
}
