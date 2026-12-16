// Form fields shared by the Top banner and Daily offers pages.
import { useState, type ChangeEvent } from "react";
import type { UploadedImage } from "../../shared/banners";
import { collectionHref, COLLECTIONS, type Category } from "../../shared/catalogue";
import type { ProductOption } from "../../shared/home";
import { api } from "../lib/api";
import { resizeImage } from "../lib/resizeImage";
import { useFetch } from "../lib/useFetch";
import { Button, SelectField } from "./ui";

/** A picture: preview, choose (shrunk in the browser, then uploaded), remove. */
export function PictureField({ label, hint, value, error, onChange }: { label: string; hint: string; value: string; error?: string | undefined; onChange: (key: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setProblem(null);
    try {
      const uploaded = await api<UploadedImage>("/media", { method: "POST", body: await resizeImage(file) });
      onChange(uploaded.key);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The picture could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }
  const shown = problem ?? error;
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex h-32 w-56 items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-sm text-neutral-500">
        {value ? <img src={`/media/${value}`} alt="" className="h-full w-full object-contain" /> : "No picture"}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-medium text-neutral-900">{label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-full bg-white px-4 py-2 text-sm font-medium text-[var(--ui-blue-dark)] ring-1 ring-inset ring-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)] focus-within:outline-2">
            {uploading ? "Uploading…" : value ? "Change picture" : "Choose picture"}
            <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => void choose(e)} />
          </label>
          {value && (
            <Button variant="secondary" type="button" onClick={() => onChange("")}>
              Remove
            </Button>
          )}
        </div>
        {shown ? <p className="text-sm text-red-700">{shown}</p> : null}
        <p className="text-sm text-neutral-500">{hint}</p>
      </div>
    </div>
  );
}

/** A page on the shop's own site, from a list: fixed pages, collections, categories and published products. */
export function PageLinkField({ label, empty, value, errors, products, onChange }: { label: string; empty: string; value: string; errors?: string[] | undefined; products: ProductOption[]; onChange: (value: string) => void }) {
  const categories = useFetch<Category[]>("/products/categories");
  const collections = COLLECTIONS.filter((c) => c.categories.length > 1);
  // The saved page may be one the lists no longer offer (an unpublished product): keep it choosable.
  const known = new Set(["/products", "/pre-book", "/contact", ...collections.map(collectionHref), ...(categories.data ?? []).map((c) => `/category/${c.slug}`), ...products.map((p) => `/products/${p.slug}`)]);
  return (
    <SelectField label={label} value={value} errors={errors} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      <optgroup label="Pages">
        <option value="/products">All products</option>
        <option value="/pre-book">Pre-book a launch</option>
        <option value="/contact">Contact and directions</option>
      </optgroup>
      <optgroup label="Collections">
        {collections.map((c) => (
          <option key={c.slug} value={collectionHref(c)}>
            {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Categories">
        {categories.data?.map((c) => (
          <option key={c.slug} value={`/category/${c.slug}`}>
            {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Products">
        {products.map((p) => (
          <option key={p.id} value={`/products/${p.slug}`}>
            {p.name}
          </option>
        ))}
      </optgroup>
      {value && !known.has(value) && <option value={value}>{value}</option>}
    </SelectField>
  );
}
