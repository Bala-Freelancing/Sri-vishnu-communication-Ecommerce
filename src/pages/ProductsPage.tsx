import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Category } from "../../shared/catalogue";
import { formatRupees } from "../../shared/money";
import type { ProductRow } from "../../shared/products";
import { Alert, Badge, Card, HeaderLink, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { useFetch } from "../lib/useFetch";

export function ProductsPage() {
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const categories = useFetch<Category[]>("/products/categories");

  // Wait for a pause in typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (status) params.set("status", status);
  const { data, error, loading } = useFetch<ProductRow[]>(`/products?${params.toString()}`);
  const filtered = q !== "" || category !== "" || status !== "";

  return (
    <div>
      <PageHeader title="Products" subtitle="Prices, stock and details for everything in the store." actions={<HeaderLink to="/products/new">Add product</HeaderLink>} />
      <Card className="mb-4 grid gap-4 sm:grid-cols-3">
        <TextField label="Search" type="search" value={typed} maxLength={60} placeholder="Product name or brand" onChange={(e) => setTyped(e.target.value)} />
        <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Published and draft</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </SelectField>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <Card>
          <p className="text-neutral-600">{filtered ? "No products match these filters." : "No products yet. Add the first one."}</p>
        </Card>
      )}
      {data && data.length > 0 && (
        <div className="ui-panel overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-neutral-200 text-[13px] text-neutral-600">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Product</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Category</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Versions</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">From</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">In stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {data.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--ui-row-hover)]">
                  <td className="px-4 py-3">
                    <Link to={`/products/${p.id}`} className="font-medium text-neutral-900 hover:underline">
                      {p.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-neutral-600">{p.categoryName}</td>
                  <td className="px-4 py-3">
                    <Badge tone={p.status === "published" ? "green" : "slate"}>{p.status === "published" ? "Published" : "Draft"}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">{p.variantCount}</td>
                  <td className="px-4 py-3 text-right">{p.fromPricePaise === null ? "—" : formatRupees(p.fromPricePaise)}</td>
                  <td className="px-4 py-3 text-right">{p.totalStock === 0 ? <Badge tone="red">Out of stock</Badge> : p.totalStock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.length === 200 && <p className="mt-3 text-sm text-neutral-500">Showing the first 200. Search or filter to narrow the list.</p>}
    </div>
  );
}
