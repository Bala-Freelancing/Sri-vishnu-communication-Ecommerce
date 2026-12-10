import { useState } from "react";
import { NEW_ARRIVALS, type HomePick, type ProductOption } from "../../shared/home";
import { AddProduct, PickRow } from "../components/home";
import { Alert, Badge, Button, Card, PageHeader, Spinner } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

/** The owner picks the home page's New arrivals row and its order. */
export function NewArrivalsPage() {
  const { data, error, loading, reload } = useFetch<HomePick[]>("/home/new-arrivals");
  const options = useFetch<ProductOption[]>("/home/product-options");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = data ?? [];
  const ids = picked.map((p) => p.id);

  async function save(next: number[]) {
    setMessage(null);
    setBusy(true);
    try {
      await api("/home/new-arrivals", { method: "PUT", body: { ids: next, expected: ids } });
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && err.code === "CONFLICT") reload();
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, by: -1 | 1) {
    const next = [...ids];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    void save(next);
  }

  const shown = picked.filter((p) => p.status === "published").length;
  return (
    <div className="space-y-5">
      <PageHeader
        title="New arrivals"
        subtitle={`Pick the ${NEW_ARRIVALS} products for the New arrivals row on the home page, in the order they should show. With none picked, the ${NEW_ARRIVALS} newest products show automatically.`}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && (
        <Card>
          <p className="text-sm text-neutral-700">
            {shown === 0 ? "Showing now: the newest products, automatically." : `Showing now: your ${shown === 1 ? "pick" : `${shown} picks`}.`}{" "}
            <a href="/" target="_blank" rel="noopener" className="font-medium text-[var(--ui-blue)] hover:underline">
              Open the store ›
            </a>
          </p>
        </Card>
      )}
      {picked.length > 0 && (
        <ul className="space-y-3">
          {picked.map((p, i) => (
            <li key={p.id}>
              <PickRow
                pick={p}
                badges={p.status === "published" ? <Badge tone="green">{`No. ${i + 1}`}</Badge> : <Badge>Draft, not shown</Badge>}
                actions={
                  <>
                    <Button variant="secondary" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.name} up`}>
                      Up
                    </Button>
                    <Button variant="secondary" disabled={busy || i === picked.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.name} down`}>
                      Down
                    </Button>
                    <Button variant="secondary" disabled={busy} onClick={() => void save(ids.filter((id) => id !== p.id))}>
                      Remove
                    </Button>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      )}
      {data && (
        <AddProduct
          label={picked.length >= NEW_ARRIVALS ? `The row is full (${NEW_ARRIVALS}). Remove one to add another.` : "Add a product to New arrivals"}
          options={options.data}
          exclude={ids}
          disabled={picked.length >= NEW_ARRIVALS}
          busy={busy}
          onAdd={(id) => void save([...ids, id])}
        />
      )}
    </div>
  );
}
