export interface ChartDatum {
  label: string;
  value: number;
}

/**
 * Quiet editorial bar chart: one accent colour, hairline baseline, direct value labels.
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
              x={i * barW + barW * 0.2}
              y={50 - h}
              width={barW * 0.6}
              height={h}
              rx="0.8"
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
