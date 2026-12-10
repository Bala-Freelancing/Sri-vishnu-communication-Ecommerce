import { useEffect, useRef, useState } from "react";
import type { DashboardDay } from "../../shared/home";
import { formatRupees } from "../../shared/money";
import { compactRupees, niceCeil } from "../lib/chartScale";

const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
/** "10 Dec" from the India date "2026-12-10". */
export const formatDay = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 24, left: 52 };

/** Columns of order value per India day. One series: no legend; the title says what it is. */
export function OrdersChart({ days }: { days: DashboardDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const top = niceCeil(Math.max(...days.map((d) => d.valuePaise), 0));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const barW = Math.max(2, Math.min(24, slot - 2));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const ticks = [0, top / 2, top];
  const labelled = new Set([0, Math.floor(days.length / 2), days.length - 1]);
  const h = hover === null ? null : days[hover]!;

  return (
    <div ref={box} className="relative">
      <svg width={width} height={HEIGHT} role="img" aria-label="Order value per day for the last 30 days. The table below has the numbers." className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#e8e8ed" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#6e6e73">
              {compactRupees(t)}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const barH = (d.valuePaise / top) * plotH;
          const r = Math.min(4, barH, barW / 2);
          const base = PAD.top + plotH;
          return (
            <g key={d.day}>
              {barH > 0 && (
                <path
                  d={`M${x},${base} V${base - barH + r} Q${x},${base - barH} ${x + r},${base - barH} H${x + barW - r} Q${x + barW},${base - barH} ${x + barW},${base - barH + r} V${base} Z`}
                  fill={hover === i ? "#0058b0" : "#0071e3"}
                />
              )}
              {labelled.has(i) && (
                <text x={x + barW / 2} y={HEIGHT - 6} textAnchor={i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"} fontSize={11} fill="#6e6e73">
                  {formatDay(d.day)}
                </text>
              )}
              {/* The whole column is the hover target, not just the bar. */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg bg-[var(--ui-ink)] px-3 py-2 text-xs text-white shadow"
          style={{ left: Math.min(Math.max(PAD.left + hover * slot + slot / 2 - 70, 0), width - 140), top: 0, width: 140 }}
        >
          <p className="font-semibold">{formatDay(h.day)}</p>
          <p>{formatRupees(h.valuePaise)}</p>
          <p className="text-white/70">{h.orders === 1 ? "1 order" : `${h.orders} orders`}</p>
        </div>
      )}
    </div>
  );
}
