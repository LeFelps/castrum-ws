import type { Revision } from "@/types/source-control";
const colors = ["#60a5fa", "#fbbf24", "#ec4899", "#2dd4bf", "#a78bfa", "#fb923c"];
const x = (i: number) => 9 + 14 * i;
export function Graph({
  rows,
  selected,
  select,
}: {
  rows: Revision[];
  selected?: string;
  select: (r: Revision) => void;
}) {
  const lanes: string[] = [];
  return (
    <div className="max-h-[38vh] overflow-auto rounded-lg border border-border bg-background/60">
      {rows.map((row) => {
        let lane = lanes.indexOf(row.oid);
        const start = lane < 0;
        if (start) {
          lane = lanes.indexOf("");
          if (lane < 0) lane = lanes.length;
          lanes[lane] = row.oid;
        }
        const before = [...lanes];
        lanes[lane] = "";
        const ends = row.parents.map((id, i) => {
          let next = lanes.indexOf(id);
          if (next < 0) {
            next = i ? lanes.indexOf("") : lane;
            if (next < 0) next = lanes.length;
            lanes[next] = id;
          }
          return next;
        });
        const color = colors[lane % colors.length];
        return (
          <button
            key={row.oid}
            title={row.title}
            onClick={() => select(row)}
            className={
              "flex h-8 w-full items-center gap-1.5 px-2 text-left text-xs hover:bg-accent " +
              (selected === row.oid ? "bg-primary/15" : "")
            }
          >
            <svg width={x(lanes.length)} height={32} className="shrink-0" aria-hidden>
              {before.map(
                (id, i) =>
                  id &&
                  !(start && lane === i) && (
                    <path
                      key={i}
                      stroke={colors[i % colors.length]}
                      strokeWidth="1.7"
                      d={`M${x(i)} 0V${lane === i ? 16 : 32}`}
                    />
                  ),
              )}
              {ends.map((to, i) => (
                <path
                  key={i}
                  stroke={colors[(to > lane ? to : lane) % colors.length]}
                  strokeWidth="1.7"
                  fill="none"
                  d={`M${x(lane)} 16 C${x(lane)} 25 ${x(to)} 22 ${x(to)} 32`}
                />
              ))}
              <circle
                cx={x(lane)}
                cy={16}
                r={row.parents.length > 1 || row.labels.length ? 5 : 3.5}
                stroke={color}
                strokeWidth="2"
                fill={row.parents.length > 1 || row.labels.length ? "var(--background)" : color}
              />
            </svg>
            <span className="min-w-0 flex-1 truncate">{row.title}</span>
            {row.labels.map((l) => (
              <span
                key={l}
                className={
                  "max-w-28 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold " +
                  (l.startsWith("#")
                    ? "bg-amber-400/20 text-amber-500"
                    : l.startsWith("origin/")
                      ? "bg-purple-400/20 text-purple-400"
                      : "bg-blue-400/20 text-blue-400")
                }
              >
                {l}
              </span>
            ))}
          </button>
        );
      })}
    </div>
  );
}
