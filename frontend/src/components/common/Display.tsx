import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { change, dateLabel } from "../../utils/formatting";
import { ranges, type Range } from "../../utils/dates";

export function State({
  loading,
  error,
  retry,
  empty,
}: {
  loading?: boolean;
  error?: Error | null;
  retry?: () => void;
  empty?: string;
}) {
  if (loading)
    return (
      <div className="skeleton" role="status">
        <span className="sr-only">Loading data</span>
        <i />
        <i />
        <i />
      </div>
    );
  if (error)
    return (
      <div role="alert" className="notice error">
        <AlertCircle size={19} />
        <span>{error.message}</span>
        {retry && (
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
    );
  if (empty)
    return (
      <div className="empty" role="status">
        <Inbox size={24} />
        {empty}
      </div>
    );
  return null;
}
export function Section({
  title,
  description,
  action,
  children,
  id,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section className="section" id={id}>
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Stat({
  name,
  value,
  detail,
  icon,
}: {
  name: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <Card className="stat">
      {icon && <span className="icon-badge">{icon}</span>}
      <span>{name}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </Card>
  );
}
export function Change({ value }: { value: number | null | undefined }) {
  return (
    <span
      className={
        value == null
          ? "muted"
          : value > 0
            ? "positive"
            : value < 0
              ? "negative"
              : ""
      }
    >
      {change(value)}
    </span>
  );
}
export function RangeControl({
  value,
  onChange,
  label = "Chart date range",
}: {
  value: Range;
  onChange: (range: Range) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {ranges.map((range) => (
        <button
          type="button"
          key={range}
          aria-pressed={value === range}
          onClick={() => onChange(range)}
        >
          {range}
        </button>
      ))}
    </div>
  );
}
export function Dates({
  start,
  end,
}: {
  start?: string | null;
  end?: string | null;
}) {
  return (
    <>
      {dateLabel(start)} <span aria-hidden="true">→</span> {dateLabel(end)}
    </>
  );
}
export function TableScroll({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}
