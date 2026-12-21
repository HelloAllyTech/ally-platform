export interface ChartDatum {
  label: string;
  value: number;
}

/**
 * Quiet editorial bar chart: one accent colour, slim square bars, a light grid with a stronger
 * baseline, direct value labels.
 * It also renders an accessible data table, so the numbers are never only in the picture.
 */
export function BarChart({
  title,
  data,
  unit = "",
}: {
  title: string;
  data: ChartDatum[];
  unit?: string;
}) {
  const max = Math.max(1, ...data.map(d => d.value));
  const barW = 100 / Math.max(1, data.length);
  return (
    <figure className="m-0">
      <figcaption className="ds-type-label mb-ds-2 text-ds-ink">{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        className="h-48 w-full"
      >
        {[0.25, 0.5, 0.75, 1].map(f => (
          <line
            key={f}
            x1="0"
            y1={50 - f * 44}
            x2="100"
            y2={50 - f * 44}
            className="stroke-current text-ds-line"
            strokeWidth="0.3"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <line
          x1="0"
          y1="50"
          x2="100"
          y2="50"
          className="stroke-current text-ds-line-strong"
          strokeWidth="0.3"
          vectorEffect="non-scaling-stroke"
        />
        {data.map((d, i) => {
          const h = (d.value / max) * 44;
          return (
            <rect
              key={d.label}
              x={i * barW + barW * 0.35}
              y={50 - h}
              width={barW * 0.3}
              height={h}
              className="fill-current text-ds-accent"
            />
          );
        })}
      </svg>
      <div aria-hidden className="ds-type-caption flex justify-between text-ds-muted">
        {data.map(d => (
          <span key={d.label}>{d.label}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Label</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {data.map(d => (
            <tr key={d.label}>
              <th scope="row">{d.label}</th>
              <td>
                {d.value}
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
