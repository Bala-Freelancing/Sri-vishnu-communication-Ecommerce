import { useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import type { Category } from "../../shared/catalogue";
import { slugify } from "../../shared/catalogue";
import { discountPercent, parseRupees, rupeesDecimal } from "../../shared/money";
import { createProductSchema, LIMITS, productInputSchema, type AdminProduct } from "../../shared/products";
import { Alert, Button, Card, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

/** Common brands in an Indian mobile and appliance showroom; any other name can be typed. */
const BRAND_SUGGESTIONS = [
  "Samsung", "Vivo", "Oppo", "Realme", "Xiaomi", "Redmi", "POCO", "OnePlus", "Apple", "Motorola", "iQOO", "Nothing", "Nokia",
  "LG", "Sony", "Panasonic", "Whirlpool", "Godrej", "Haier", "Voltas", "Blue Star", "Daikin", "IFB", "Bosch", "Prestige", "Philips", "boAt",
];

// Rows carry a local key so typing in one never moves focus when another row is added or removed.
interface VariantRow { key: string; id: number | null; label: string; mrp: string; price: string; stock: string }
interface ColourRow { key: string; id: number | null; name: string; swatch: string }
interface SpecRow { key: string; label: string; value: string }
interface FormState {
  name: string;
  slug: string;
  slugEdited: boolean;
  categoryId: string;
  brand: string;
  tagline: string;
  description: string;
  highlights: string;
  specs: SpecRow[];
  status: "draft" | "published";
  variants: VariantRow[];
  colours: ColourRow[];
}

const key = () => crypto.randomUUID();
const newVariant = (): VariantRow => ({ key: key(), id: null, label: "", mrp: "", price: "", stock: "0" });
const newColour = (): ColourRow => ({ key: key(), id: null, name: "", swatch: "#1d1d1f" });

const EMPTY: FormState = {
  name: "",
  slug: "",
  slugEdited: false,
  categoryId: "",
  brand: "",
  tagline: "",
  description: "",
  highlights: "",
  specs: [],
  status: "draft",
  variants: [newVariant()],
  colours: [],
};

const toForm = (p: AdminProduct): FormState => ({
  name: p.name,
  slug: p.slug,
  slugEdited: true,
  categoryId: String(p.categoryId),
  brand: p.brand,
  tagline: p.tagline,
  description: p.description,
  highlights: p.highlights.join("\n"),
  specs: p.specs.map((s) => ({ key: key(), ...s })),
  status: p.status,
  variants: p.variants.map((v) => ({ key: key(), id: v.id, label: v.label, mrp: rupeesDecimal(v.mrpPaise), price: rupeesDecimal(v.pricePaise), stock: String(v.stock) })),
  colours: p.colours.map((c) => ({ key: key(), id: c.id, name: c.name, swatch: c.swatch || "#1d1d1f" })),
});

export function ProductFormPage() {
  const { id } = useParams();
  const isNew = id === undefined;
  const { data, error, loading, reload } = useFetch<AdminProduct>(isNew ? null : `/products/${id}`);
  return (
    <div>
      <PageHeader title={isNew ? "Add product" : (data?.name ?? "Edit product")} subtitle={isNew ? "Draft products stay hidden from the store until published." : undefined} />
      {error && <Alert tone="error">{error}</Alert>}
      {!isNew && loading && !data && <Spinner />}
      {(isNew || data) && <ProductForm key={data?.updatedAt ?? "new"} initial={data} onReload={reload} />}
    </div>
  );
}

function ProductForm({ initial, onReload }: { initial: AdminProduct | null; onReload: () => void }) {
  const navigate = useNavigate();
  const categories = useFetch<Category[]>("/products/categories");
  const [form, setForm] = useState<FormState>(initial ? toForm(initial) : EMPTY);
  // Created once per form: saving twice (a double click, a retry) creates one product.
  const uid = useRef(crypto.randomUUID());
  // Error messages by field path, e.g. "name" or "variants.0.pricePaise".
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ text: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const patch = (p: Partial<FormState>, ...clear: string[]) => {
    setForm((f) => ({ ...f, ...p }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !clear.some((c) => k === c || k.startsWith(`${c}.`)))));
  };
  const setName = (name: string) => patch(form.slugEdited || initial ? { name } : { name, slug: slugify(name) }, "name", "slug");
  const updateVariant = (i: number, p: Partial<VariantRow>) => patch({ variants: form.variants.map((v, n) => (n === i ? { ...v, ...p } : v)) }, `variants.${i}`, "variants");
  const updateColour = (i: number, p: Partial<ColourRow>) => patch({ colours: form.colours.map((c, n) => (n === i ? { ...c, ...p } : c)) }, `colours.${i}`, "colours");
  const updateSpec = (i: number, p: Partial<SpecRow>) => patch({ specs: form.specs.map((s, n) => (n === i ? { ...s, ...p } : s)) }, `specs.${i}`);
  const rowErrors = (path: string) => errors[path];

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const found: Record<string, string[]> = {};
    const add = (path: string, text: string) => (found[path] = [...(found[path] ?? []), text]);

    const variants = form.variants.map((v, i) => {
      const mrp = parseRupees(v.mrp);
      const price = parseRupees(v.price);
      if (mrp === null) add(`variants.${i}.mrpPaise`, "Enter an amount, such as 29999");
      if (price === null) add(`variants.${i}.pricePaise`, "Enter an amount, such as 26999");
      const stock = /^\d{1,6}$/.test(v.stock.trim()) ? Number(v.stock) : -1;
      if (stock < 0) add(`variants.${i}.stock`, "Enter a whole number");
      return { id: v.id, label: v.label, mrpPaise: mrp ?? 0, pricePaise: price ?? 0, stock: Math.max(stock, 0) };
    });
    const base = {
      name: form.name,
      categoryId: Number(form.categoryId),
      brand: form.brand,
      tagline: form.tagline,
      description: form.description,
      highlights: form.highlights.split("\n").map((l) => l.trim()).filter(Boolean),
      specs: form.specs.map(({ label, value }) => ({ label, value })),
      status: form.status,
      variants,
      colours: form.colours.map((c) => ({ id: c.id, name: c.name, swatch: c.swatch })),
    };
    const parsed = productInputSchema.safeParse(base);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".");
        // A row that did not parse as an amount already has its own message.
        if (!found[path]) add(path, issue.message);
      }
    }
    if (Object.keys(found).length) {
      setErrors(found);
      setMessage({ text: "Please check the highlighted fields." });
      return;
    }
    if (!parsed.success) return;

    setSaving(true);
    try {
      if (initial) await api<AdminProduct>(`/products/${initial.id}`, { method: "PUT", body: { ...parsed.data, updatedAt: initial.updatedAt } });
      else {
        const body = { ...parsed.data, uid: uid.current, slug: form.slug };
        const checked = createProductSchema.safeParse(body);
        if (!checked.success) {
          setErrors({ slug: [checked.error.issues.find((i) => i.path[0] === "slug")?.message ?? "Check the web address"] });
          setSaving(false);
          return;
        }
        await api<AdminProduct>("/products", { method: "POST", body });
      }
      navigate("/products");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ text: err.message, conflict: err.code === "CONFLICT" && Object.keys(err.fields).length === 0 });
      } else {
        setMessage({ text: "Something went wrong. Please try again." });
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Basics</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Product name" required maxLength={120} className="sm:col-span-2" value={form.name} errors={errors.name} onChange={(e) => setName(e.target.value)} hint="For example: Galaxy A56 5G or 1.5 Ton 3 Star Split AC" />
          <TextField
            label="Web address"
            className="sm:col-span-2"
            value={form.slug}
            readOnly={initial !== null}
            maxLength={90}
            errors={errors.slug}
            onChange={(e) => patch({ slug: slugify(e.target.value), slugEdited: true }, "slug")}
            hint={initial ? "Fixed once added, so links to this product keep working." : `Shown as /products/${form.slug || "…"}. It cannot be changed later.`}
          />
          <SelectField label="Category" required value={form.categoryId} errors={errors.categoryId} onChange={(e) => patch({ categoryId: e.target.value }, "categoryId")}>
            <option value="">Choose a category</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Brand"
            required
            maxLength={40}
            list="brand-suggestions"
            autoComplete="off"
            value={form.brand}
            errors={errors.brand}
            onChange={(e) => patch({ brand: e.target.value }, "brand")}
            hint="Spell it the same way every time: the store groups products into brand pages by this name."
          />
          <datalist id="brand-suggestions">
            {BRAND_SUGGESTIONS.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          <TextField label="One-line summary" maxLength={160} className="sm:col-span-2" value={form.tagline} errors={errors.tagline} onChange={(e) => patch({ tagline: e.target.value }, "tagline")} hint="Shown under the name and used by Google." />
          <div className="sm:col-span-2">
            <label htmlFor="description" className="block text-[13px] text-neutral-600">
              Description
            </label>
            <textarea
              id="description"
              rows={4}
              maxLength={4000}
              value={form.description}
              onChange={(e) => patch({ description: e.target.value }, "description")}
              className="mt-1 block w-full rounded-md border-0 bg-white px-2.5 py-1.5 text-[15px] text-neutral-900 ring-1 ring-inset ring-[var(--ui-field-border)] focus:ring-2 focus:ring-inset focus:ring-[var(--ui-blue)]"
            />
            {errors.description?.[0] && <p className="mt-1.5 text-sm text-red-700">{errors.description[0]}</p>}
          </div>
          <SelectField label="Status" value={form.status} onChange={(e) => patch({ status: e.target.value as FormState["status"] })} hint="Draft products are hidden from customers.">
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </SelectField>
        </div>
      </Card>

      <Card>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Versions, prices and stock</h2>
          <span className="text-sm text-neutral-500">{form.variants.length} of {LIMITS.variants}</span>
        </div>
        <p className="mb-4 text-sm text-neutral-500">One row for each choice a customer can buy, such as 8 GB + 128 GB. Prices are in rupees. Set stock to 0 for out of stock.</p>
        {errors.variants?.[0] && <p className="mb-3 text-sm text-red-700">{errors.variants[0]}</p>}
        <div className="space-y-4">
          {form.variants.map((v, i) => {
            const mrp = parseRupees(v.mrp);
            const price = parseRupees(v.price);
            const off = mrp !== null && price !== null ? discountPercent(mrp, price) : 0;
            return (
              <div key={v.key} className="grid items-start gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_6rem_auto]">
                <TextField label="Version" value={v.label} maxLength={60} errors={rowErrors(`variants.${i}.label`)} onChange={(e) => updateVariant(i, { label: e.target.value })} />
                <TextField label="MRP (₹)" inputMode="decimal" value={v.mrp} errors={rowErrors(`variants.${i}.mrpPaise`)} onChange={(e) => updateVariant(i, { mrp: e.target.value })} />
                <TextField
                  label="Selling price (₹)"
                  inputMode="decimal"
                  value={v.price}
                  errors={rowErrors(`variants.${i}.pricePaise`)}
                  hint={off > 0 ? `${off}% off` : undefined}
                  onChange={(e) => updateVariant(i, { price: e.target.value })}
                />
                <TextField label="Stock" inputMode="numeric" value={v.stock} errors={rowErrors(`variants.${i}.stock`)} onChange={(e) => updateVariant(i, { stock: e.target.value })} />
                <Button
                  variant="secondary"
                  type="button"
                  className="sm:mt-6"
                  aria-label={`Remove version ${v.label || i + 1}`}
                  onClick={() => patch({ variants: form.variants.filter((_, n) => n !== i) }, "variants")}
                >
                  Remove
                </Button>
              </div>
            );
          })}
        </div>
        <Button variant="secondary" type="button" className="mt-4" disabled={form.variants.length >= LIMITS.variants} onClick={() => patch({ variants: [...form.variants, newVariant()] })}>
          Add version
        </Button>
        {initial && <p className="mt-3 text-sm text-neutral-500">A removed version is hidden from the store but kept in the records.</p>}
      </Card>

      <Card>
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Colours</h2>
          <span className="text-sm text-neutral-500">{form.colours.length} of {LIMITS.colours}</span>
        </div>
        {errors.colours?.[0] && <p className="mb-3 text-sm text-red-700">{errors.colours[0]}</p>}
        <div className="space-y-3">
          {form.colours.map((c, i) => (
            <div key={c.key} className="flex items-start gap-3">
              <div>
                <label htmlFor={`swatch-${c.key}`} className="block text-[13px] text-neutral-600">
                  Swatch
                </label>
                <input
                  id={`swatch-${c.key}`}
                  type="color"
                  value={c.swatch}
                  onChange={(e) => updateColour(i, { swatch: e.target.value })}
                  className="mt-1 h-9 w-12 cursor-pointer rounded-md border-0 bg-white p-1 ring-1 ring-inset ring-[var(--ui-field-border)]"
                />
              </div>
              <TextField label="Colour name" className="min-w-0 flex-1" value={c.name} maxLength={40} errors={rowErrors(`colours.${i}.name`) ?? rowErrors(`colours.${i}.swatch`)} onChange={(e) => updateColour(i, { name: e.target.value })} />
              <Button variant="secondary" type="button" className="mt-6" aria-label={`Remove colour ${c.name || i + 1}`} onClick={() => patch({ colours: form.colours.filter((_, n) => n !== i) }, "colours")}>
                Remove
              </Button>
            </div>
          ))}
        </div>
        <Button variant="secondary" type="button" className="mt-4" disabled={form.colours.length >= LIMITS.colours} onClick={() => patch({ colours: [...form.colours, newColour()] })}>
          Add colour
        </Button>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Highlights and specifications</h2>
        <label htmlFor="highlights" className="block text-[13px] text-neutral-600">
          Highlights (one per line, up to {LIMITS.highlights})
        </label>
        <textarea
          id="highlights"
          rows={4}
          value={form.highlights}
          onChange={(e) => patch({ highlights: e.target.value }, "highlights")}
          className="mt-1 block w-full rounded-md border-0 bg-white px-2.5 py-1.5 text-[15px] text-neutral-900 ring-1 ring-inset ring-[var(--ui-field-border)] focus:ring-2 focus:ring-inset focus:ring-[var(--ui-blue)]"
        />
        {Object.entries(errors).find(([k]) => k.startsWith("highlights"))?.[1][0] && <p className="mt-1.5 text-sm text-red-700">{Object.entries(errors).find(([k]) => k.startsWith("highlights"))![1][0]}</p>}
        <div className="mt-5 space-y-3">
          {form.specs.map((s, i) => (
            <div key={s.key} className="grid items-start gap-3 sm:grid-cols-[1fr_2fr_auto]">
              <TextField label="Label" value={s.label} maxLength={40} errors={rowErrors(`specs.${i}.label`)} onChange={(e) => updateSpec(i, { label: e.target.value })} />
              <TextField label="Value" value={s.value} maxLength={120} errors={rowErrors(`specs.${i}.value`)} onChange={(e) => updateSpec(i, { value: e.target.value })} />
              <Button variant="secondary" type="button" className="sm:mt-6" aria-label={`Remove specification ${s.label || i + 1}`} onClick={() => patch({ specs: form.specs.filter((_, n) => n !== i) })}>
                Remove
              </Button>
            </div>
          ))}
        </div>
        <Button variant="secondary" type="button" className="mt-4" disabled={form.specs.length >= LIMITS.specs} onClick={() => patch({ specs: [...form.specs, { key: key(), label: "", value: "" }] })}>
          Add specification
        </Button>
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Photos</h2>
        <p className="text-sm text-neutral-500">Photo upload arrives once picture storage is switched on. Until then the store shows a plain placeholder for this product.</p>
      </Card>

      {message && (
        <Alert tone="error">
          {message.text}
          {message.conflict && (
            <button type="button" onClick={onReload} className="ml-2 font-semibold underline">
              Load the latest version
            </button>
          )}
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" type="button" onClick={() => navigate("/products")}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save product
        </Button>
      </div>
    </form>
  );
}
