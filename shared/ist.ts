// Indian Standard Time helpers. IST is UTC+05:30 all year (India has no daylight saving),
// so a fixed offset is exact. Stored times are always milliseconds UTC.
const IST_OFFSET_MS = 330 * 60_000;

const display = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "12 Dec 2026, 11:00 am", whatever time zone the server or the visitor's phone is set to. */
export const formatIst = (ms: number): string => display.format(ms);

/** For <input type="datetime-local">: the IST wall-clock text ("2026-12-12T11:00") of a stored time, or "". */
export function toIstInput(ms: number | null): string {
  return ms === null ? "" : new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** Back from the input's IST wall-clock text to milliseconds UTC. "" gives null; unreadable text gives NaN. */
export function fromIstInput(text: string): number | null {
  if (text.trim() === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return Number.NaN;
  return Date.parse(`${text}:00Z`) - IST_OFFSET_MS;
}

const DAY_MS = 86_400_000;

/** Midnight in India, as milliseconds UTC, of the day that contains `ms`. */
export const istDayStart = (ms: number): number => Math.floor((ms + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;

/** The India date of a time, "2026-12-10". */
export const istDate = (ms: number): string => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
