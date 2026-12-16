import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Category } from "../../shared/catalogue";
import { formatRupees, rupeesDecimal } from "../../shared/money";
import { LOW_STOCK, type StockReport, type StockRow } from "../../shared/stock";
import { Alert, Badge, Button, Card, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

/** A spreadsheet runs text that starts with = + - @ as a formula, so such text is made plain. */
const csvCell = (v: string | number) => {
  const text = String(v);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

function downloadCsv(rows: StockRow[]) {
  const lines = [["Product", "Category", "Version", "Selling price (Rs)", "In stock", "Status"], ...rows.map((r) => [r.productName, r.categoryName, r.label, rupeesDecimal(r.pricePaise), r.stock, r.productStatus])];
  const blob = new Blob([lines.map((l) => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `stock-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function StockPage() {
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const categories = useFetch<Category[]>("/products/categories");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (level) params.set("level", level);
  const { data, error, loading, reload } = useFetch<StockReport>(`/stock?${params.toString()}`);

  const [edits, setEdits] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  async function save(row: StockRow) {
    const text = (edits[row.variantId] ?? String(row.stock)).trim();
    if (!/^\d{1,6}$/.test(text)) return setMessage(`Enter a whole number for ${row.productName}, ${row.label}.`);
    setMessage(null);
    setBusy(row.variantId);
    try {
      await api<StockRow>(`/stock/${row.variantId}`, { method: "PUT", body: { stock: Number(text), updatedAt: row.updatedAt } });
      setEdits(({ [row.variantId]: _done, ...rest }) => rest);
      setSaved(row.variantId);
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && err.code === "CONFLICT") {
        setEdits(({ [row.variantId]: _stale, ...rest }) => rest);
        reload();
      }
    } finally {
      setBusy(null);
    }
  }

  const s = data?.summary;
  return (
    <div>
      <PageHeader
        title="Stock"
        subtitle="How many of each version are in the shop. Change a quantity and save. Products are added and priced under Products."
        actions={
          data && data.rows.length > 0 ? (
            <Button variant="secondary" type="button" onClick={() => downloadCsv(data.rows)}>
              Download CSV
            </Button>
          ) : undefined
        }
      />
      {s && (
        <p className="mb-4 text-sm text-[var(--ui-ink-3)] tabular-nums">
          {s.versions} versions in the shop · {s.outOfStock} out of stock · {s.lowStock} low ({LOW_STOCK} or fewer) · stock worth {formatRupees(s.valuePaise)} at selling price
        </p>
      )}
      <Card className="mb-4 grid gap-4 sm:grid-cols-3">
        <TextField label="Search" type="search" value={typed} maxLength={60} placeholder="Product or version" onChange={(e) => setTyped(e.target.value)} />
        <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Show" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">Everything</option>
          <option value="out">Out of stock</option>
          <option value="low">Low stock</option>
          <option value="in">Well stocked</option>
        </SelectField>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.rows.length === 0 && (
        <Card>
          <p className="text-neutral-600">{q || category || level ? "Nothing matches these filters." : "No products yet. Add one under Products."}</p>
        </Card>
      )}
      {data && data.rows.length > 0 && (
        <div className="ui-panel overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-neutral-200 text-[13px] text-neutral-600">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Product</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Version</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Price</th>
                <th scope="col" className="px-4 py-2.5 font-medium">In stock</th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  <span className="sr-only">Level</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {data.rows.map((r) => {
                const draft = edits[r.variantId];
                const changed = draft !== undefined && draft.trim() !== String(r.stock);
                return (
                  <tr key={r.variantId} className="hover:bg-[var(--ui-row-hover)]">
                    <td className="px-4 py-2.5">
                      <Link to={`/products/${r.productId}`} className="font-medium text-neutral-900 hover:underline">
                        {r.productName}
                      </Link>
                      {r.productStatus === "draft" && <span className="ml-2 text-xs text-neutral-500">Draft</span>}
                    </td>
                    <td className="px-4 py-2.5 text-neutral-600">{r.label}</td>
                    <td className="px-4 py-2.5 text-right">{formatRupees(r.pricePaise)}</td>
                    <td className="px-4 py-2.5">
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void save(r);
                        }}
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Stock for ${r.productName}, ${r.label}`}
                          value={draft ?? String(r.stock)}
                          onChange={(e) => {
                            setSaved(null);
                            setEdits((x) => ({ ...x, [r.variantId]: e.target.value }));
                          }}
                          className="w-20 rounded-md border-0 bg-white px-2 py-1 text-right text-[15px] ring-1 ring-inset ring-[var(--ui-field-border)] focus:ring-2 focus:ring-inset focus:ring-[var(--ui-blue)]"
                        />
                        {changed && (
                          <Button type="submit" loading={busy === r.variantId} className="px-3 py-1">
                            Save
                          </Button>
                        )}
                        {!changed && !r.stockChecked && saved !== r.variantId && (
                          <Button type="submit" variant="secondary" loading={busy === r.variantId} className="px-3 py-1" aria-label={`Confirm ${r.stock} for ${r.productName}, ${r.label}`}>
                            Confirm
                          </Button>
                        )}
                        {saved === r.variantId && !changed && <span className="text-xs text-green-700">Saved</span>}
                      </form>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.stock === 0 ? <Badge tone="red">Out of stock</Badge> : !r.stockChecked ? <Badge tone="blue">Placeholder: confirm</Badge> : r.stock <= LOW_STOCK ? <Badge tone="amber">Low</Badge> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data?.truncated && <p className="mt-3 text-sm text-neutral-500">Showing the first 500. Search or filter to narrow the list.</p>}
    </div>
  );
}
