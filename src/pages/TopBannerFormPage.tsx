import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { z } from "zod";
import { heroInputSchema, heroProblems, type HeroKind, type HeroSlide } from "../../shared/hero";
import type { ProductOption } from "../../shared/home";
import { fromIstInput, toIstInput } from "../../shared/ist";
import { PageLinkField, PictureField } from "../components/fields";
import { Alert, Button, Card, CheckboxField, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

interface FormState {
  productId: string;
  imageKey: string;
  imageTallKey: string;
  imageAlt: string;
  headline: string;
  subtext: string;
  buttonLabel: string;
  link: string;
  isActive: boolean;
  showFrom: string;
  showUntil: string;
}

const EMPTY: FormState = { productId: "", imageKey: "", imageTallKey: "", imageAlt: "", headline: "", subtext: "", buttonLabel: "", link: "", isActive: true, showFrom: "", showUntil: "" };

const toForm = (h: HeroSlide): FormState => ({
  productId: h.productId === null ? "" : String(h.productId),
  imageKey: h.imageKey,
  imageTallKey: h.imageTallKey,
  imageAlt: h.imageAlt,
  headline: h.headline,
  subtext: h.subtext,
  buttonLabel: h.buttonLabel,
  link: h.link,
  isActive: h.isActive,
  showFrom: toIstInput(h.showFrom),
  showUntil: toIstInput(h.showUntil),
});

const LIST = "/banners";

export function TopBannerFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const isNew = id === undefined;
  const { data, error, loading, reload } = useFetch<HeroSlide>(isNew ? null : `/hero/${id}`);
  const asked = params.get("kind");
  if (isNew && asked !== "post" && asked !== "product") return <Navigate to={LIST} replace />;
  const kind: HeroKind = data?.kind ?? (asked === "product" ? "product" : "post");
  const product = kind === "product";
  return (
    <div>
      <PageHeader
        title={isNew ? (product ? "Add a product to the top banner" : "Add a picture to the top banner") : "Edit top banner"}
        subtitle="The big carousel at the top of the home page. While none of your banners is showing, the shop's category banners show instead."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {!isNew && loading && !data && <Spinner />}
      {(isNew || data) && <TopBannerForm key={data?.updatedAt ?? "new"} kind={kind} initial={data} onReload={reload} />}
    </div>
  );
}

function TopBannerForm({ kind, initial, onReload }: { kind: HeroKind; initial: HeroSlide | null; onReload: () => void }) {
  const navigate = useNavigate();
  const product = kind === "product";
  const products = useFetch<ProductOption[]>("/home/product-options");
  const [form, setForm] = useState<FormState>(initial ? toForm(initial) : EMPTY);
  // Created once per form: saving twice (a double click, a retry) adds one banner.
  const uid = useRef(crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ text: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: [] }));
  };
  const field = (key: "headline" | "subtext" | "buttonLabel" | "imageAlt" | "showFrom" | "showUntil") => ({
    value: form[key],
    errors: errors[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  });

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const times = { showFrom: fromIstInput(form.showFrom), showUntil: fromIstInput(form.showUntil) };
    const bad = (Object.keys(times) as (keyof typeof times)[]).filter((k) => Number.isNaN(times[k]));
    if (bad.length) return setErrors(Object.fromEntries(bad.map((k) => [k, ["Choose a valid date and time"]])));
    const parsed = heroInputSchema.safeParse({
      productId: form.productId === "" ? null : Number(form.productId),
      imageKey: form.imageKey,
      imageTallKey: form.imageTallKey,
      imageAlt: form.imageAlt,
      headline: form.headline,
      subtext: form.subtext,
      buttonLabel: form.buttonLabel,
      link: form.link,
      isActive: form.isActive,
      showFrom: times.showFrom,
      showUntil: times.showUntil,
    });
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
      return setMessage({ text: "Please check the highlighted fields." });
    }
    const problems = heroProblems(kind, parsed.data);
    if (Object.keys(problems).length) {
      setErrors(problems);
      return setMessage({ text: Object.values(problems)[0]![0]! });
    }
    setSaving(true);
    try {
      if (initial) await api<HeroSlide>(`/hero/${initial.id}`, { method: "PUT", body: { ...parsed.data, updatedAt: initial.updatedAt } });
      else await api<HeroSlide>("/hero", { method: "POST", body: { ...parsed.data, uid: uid.current, kind } });
      navigate(LIST);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ text: err.message, conflict: err.code === "CONFLICT" });
      } else setMessage({ text: "Something went wrong. Please try again." });
      setSaving(false);
    }
  }

  // A product that is no longer published still shows in the list, so the form can be saved as it is.
  const productList = products.data ?? [];
  const missing = initial !== null && initial.productId !== null && !productList.some((p) => p.id === initial.productId);

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      {product ? (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Product</h2>
          <p className="mb-4 text-sm text-neutral-500">The banner shows the product's main photo, name, price and offer, and opens the product page. It hides itself while the product is a draft or has no price.</p>
          <SelectField label="Product" required value={form.productId} errors={errors.productId} onChange={(e) => set("productId", e.target.value)}>
            <option value="">{products.data === null ? "Loading…" : "Choose a product"}</option>
            {missing && <option value={initial.productId!}>{initial.productName ?? "This product"} (not published)</option>}
            {productList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brand ? `${p.name} (${p.brand})` : p.name}
              </option>
            ))}
          </SelectField>
        </Card>
      ) : (
        <Card className="space-y-6">
          <h2 className="text-lg font-semibold">Pictures</h2>
          <PictureField
            label="Wide picture (computers and tablets)"
            hint="About 2.4 : 1, for example 1584 × 672 pixels. Keep words and faces away from the edges: the sides may be trimmed a little on some screens."
            value={form.imageKey}
            error={errors.imageKey?.[0]}
            onChange={(key) => set("imageKey", key)}
          />
          <PictureField
            label="Phone picture (optional)"
            hint="Tall, about 4 : 5, for example 928 × 1152 pixels. Without it, phones show the wide picture whole."
            value={form.imageTallKey}
            error={errors.imageTallKey?.[0]}
            onChange={(key) => set("imageTallKey", key)}
          />
          <TextField label="Describe the picture" maxLength={160} hint="Read aloud to people who cannot see it, and used by Google. Write any words that are in the picture." {...field("imageAlt")} />
        </Card>
      )}

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Words on the banner</h2>
        <p className="mb-4 text-sm text-neutral-500">
          {product ? "Optional. Leave empty to use the product's own name, tagline and “View product”." : "Optional. Leave all empty if the words are already in your picture."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Headline" maxLength={80} className="sm:col-span-2" {...field("headline")} />
          <TextField label="Line under the headline" maxLength={160} className="sm:col-span-2" {...field("subtext")} />
          {!product && (
            <PageLinkField label="Opens this page when tapped" empty="Nothing (picture only)" value={form.link} errors={errors.link} products={productList} onChange={(v) => set("link", v)} />
          )}
          {(product || form.link) && <TextField label="Button text" maxLength={30} hint={product ? "Leave empty for “View product”." : "Optional, for example “Shop now”."} {...field("buttonLabel")} />}
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Timing</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Show from (India time)" type="datetime-local" hint="Leave empty to show straight away." {...field("showFrom")} />
          <TextField label="Hide after (India time)" type="datetime-local" hint="Leave empty to keep showing." {...field("showUntil")} />
          <div className="sm:col-span-2">
            <CheckboxField label="Switch this banner on" description="Untick to hide it without deleting it." checked={form.isActive} onChange={(v) => set("isActive", v)} />
          </div>
        </div>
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
        <Button variant="secondary" type="button" onClick={() => navigate(LIST)}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save banner
        </Button>
      </div>
    </form>
  );
}
