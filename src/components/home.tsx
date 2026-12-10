// Pieces shared by the home page controls (Banners and New arrivals pages).
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { HomePick, ProductOption } from "../../shared/home";
import { formatRupees } from "../../shared/money";
import { Button, Card, SelectField } from "./ui";

/** One picked product: photo, name, price and whatever status and buttons the page adds. */
export function PickRow({ pick, badges, actions }: { pick: HomePick; badges?: ReactNode; actions: ReactNode }) {
  return (
    <Card className="flex flex-wrap items-center gap-4">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-neutral-100">
        {pick.imageSrc && <img src={pick.imageSrc} alt="" className="h-full w-full object-contain" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <Link to={`/products/${pick.id}`} className="font-semibold text-neutral-900 hover:underline">
            {pick.name}
          </Link>
          {badges}
        </p>
        <p className="mt-0.5 text-sm text-neutral-500">{[pick.brand, pick.pricePaise === null ? "No price yet" : formatRupees(pick.pricePaise)].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </Card>
  );
}

/** A list of published products not already picked, and an Add button. */
export function AddProduct({
  options,
  exclude,
  disabled,
  busy,
  label,
  onAdd,
  children,
}: {
  options: ProductOption[] | null;
  exclude: number[];
  disabled?: boolean;
  busy: boolean;
  label: string;
  onAdd: (id: number) => void;
  children?: ReactNode;
}) {
  const [choice, setChoice] = useState("");
  const left = (options ?? []).filter((o) => !exclude.includes(o.id));
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label={label} value={choice} onChange={(e) => setChoice(e.target.value)} className="min-w-64 flex-1" disabled={disabled || options === null}>
          <option value="">{options === null ? "Loading…" : left.length ? "Choose a product" : "No more published products"}</option>
          {left.map((o) => (
            <option key={o.id} value={o.id}>
              {o.brand ? `${o.name} (${o.brand})` : o.name}
            </option>
          ))}
        </SelectField>
        <Button
          type="button"
          loading={busy}
          disabled={disabled || choice === ""}
          onClick={() => {
            onAdd(Number(choice));
            setChoice("");
          }}
        >
          Add
        </Button>
      </div>
      {children}
    </Card>
  );
}
