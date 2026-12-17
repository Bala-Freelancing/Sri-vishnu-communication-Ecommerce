import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { z } from "zod";
import type { ProductOption } from "../../shared/home";
import { fromIstInput, toIstInput } from "../../shared/ist";
import { OFFER_LIVE_MAX, OFFER_ORDER_MAX, offerInputSchema, type DailyOffer, type OfferButton } from "../../shared/offers";
import { PageLinkField, PictureField } from "../components/fields";
import { Alert, Button, Card, CheckboxField, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

interface FormState {
  headline: string;
  subtext: string;
  code: string;
  imageKey: string;
  imageAlt: string;
  buttonKind: OfferButton;
  buttonLabel: string;
  link: string;
  isActive: boolean;
  sortOrder: number;
  showFrom: string;
  showUntil: string;
}

const EMPTY: FormState = { headline: "", subtext: "", code: "", imageKey: "", imageAlt: "", buttonKind: "whatsapp", buttonLabel: "", link: "", isActive: true, sortOrder: 1, showFrom: "", showUntil: "" };

const toForm = (o: DailyOffer): FormState => ({
  headline: o.headline,
  subtext: o.subtext,
  code: o.code,
  imageKey: o.imageKey,
  imageAlt: o.imageAlt,
  buttonKind: o.buttonKind,
  buttonLabel: o.buttonLabel,
  link: o.link,
  isActive: o.isActive,
  sortOrder: o.sortOrder,
  showFrom: toIstInput(o.showFrom),
  showUntil: toIstInput(o.showUntil),
});

const LIST = "/offers";

export function OfferFormPage() {
  const { id } = useParams();
  const isNew = id === undefined;
  const { data, error, loading, reload } = useFetch<DailyOffer>(isNew ? null : `/offers/${id}`);
  return (
    <div>
      <PageHeader title={isNew ? "Add offer" : "Edit offer"} subtitle="Pops up when a customer opens the shop, once per visit, while it is switched on and inside its dates." />
      {error && <Alert tone="error">{error}</Alert>}
      {!isNew && loading && !data && <Spinner />}
      {(isNew || data) && <OfferForm key={data?.updatedAt ?? "new"} initial={data} onReload={reload} />}
    </div>
  );
}

function OfferForm({ initial, onReload }: { initial: DailyOffer | null; onReload: () => void }) {
  const navigate = useNavigate();
  const products = useFetch<ProductOption[]>("/home/product-options");
  const [form, setForm] = useState<FormState>(initial ? toForm(initial) : EMPTY);
  // Created once per form: saving twice (a double click, a retry) adds one offer.
  const uid = useRef(crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ text: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: [] }));
  };
  const field = (key: "headline" | "subtext" | "code" | "imageAlt" | "buttonLabel" | "showFrom" | "showUntil") => ({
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
    const parsed = offerInputSchema.safeParse({ ...form, showFrom: times.showFrom, showUntil: times.showUntil });
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
      return setMessage({ text: "Please check the highlighted fields." });
    }
    setSaving(true);
    try {
      if (initial) await api<DailyOffer>(`/offers/${initial.id}`, { method: "PUT", body: { ...parsed.data, updatedAt: initial.updatedAt } });
      else await api<DailyOffer>("/offers", { method: "POST", body: { ...parsed.data, uid: uid.current } });
      navigate(LIST);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ text: err.message, conflict: err.code === "CONFLICT" });
      } else setMessage({ text: "Something went wrong. Please try again." });
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Offer</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Headline" required maxLength={80} className="sm:col-span-2" hint="For example: Flat ₹2,000 off on Galaxy S25 today" {...field("headline")} />
          <TextField label="Line under the headline" maxLength={200} className="sm:col-span-2" hint="Optional. For example: On exchange, only at our Thuraiyur showroom." {...field("subtext")} />
          <TextField label="Offer code" maxLength={24} hint="Optional. Letters, numbers and dashes, for example PONGAL500." {...field("code")} />
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Picture</h2>
        <PictureField label="Offer picture (optional)" hint="Shown at the top of the card. A square or landscape picture works best." value={form.imageKey} error={errors.imageKey?.[0]} onChange={(key) => set("imageKey", key)} />
        {form.imageKey && <TextField label="Describe the picture" maxLength={160} hint="Read aloud to people who cannot see it. Write any words that are in the picture." {...field("imageAlt")} />}
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Button</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Button" value={form.buttonKind} errors={errors.buttonKind} onChange={(e) => set("buttonKind", e.target.value as OfferButton)}>
            <option value="whatsapp">Ask on WhatsApp</option>
            <option value="page">Open a page on the shop</option>
            <option value="none">No button</option>
          </SelectField>
          {form.buttonKind === "page" && <PageLinkField label="Page" empty="Choose a page" value={form.link} errors={errors.link} products={products.data ?? []} onChange={(v) => set("link", v)} />}
          {form.buttonKind !== "none" && (
            <TextField label="Button text" maxLength={30} hint={form.buttonKind === "whatsapp" ? "Leave empty for “Ask on WhatsApp”. The message names the offer and its code." : "Leave empty for “View offer”."} {...field("buttonLabel")} />
          )}
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Dates</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starts (India time)" type="datetime-local" hint="Leave empty to start now." {...field("showFrom")} />
          <TextField label="Ends (India time)" type="datetime-local" hint="Shown on the card as “Offer ends …”. Leave empty to keep it until you switch it off." {...field("showUntil")} />
          <SelectField
            label="Position in the pop-up"
            value={String(form.sortOrder)}
            errors={errors.sortOrder}
            hint={`When several offers are live, up to ${OFFER_LIVE_MAX} show as slides in this order (1 first). On a tie, the one that starts later comes first.`}
            onChange={(e) => set("sortOrder", Number(e.target.value))}
          >
            {Array.from({ length: OFFER_ORDER_MAX }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </SelectField>
          <div className="sm:col-span-2">
            <CheckboxField label="Switch this offer on" description="Untick to stop the pop-up without deleting the offer." checked={form.isActive} onChange={(v) => set("isActive", v)} />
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
          Save offer
        </Button>
      </div>
    </form>
  );
}
