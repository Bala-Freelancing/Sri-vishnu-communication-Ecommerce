import { useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { shopSettingsInputSchema, type ShopSettings, type ShopSettingsInput } from "../../shared/settings";
import { Alert, Button, Card, PageHeader, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

/** Form fields are text; latitude/longitude become numbers (or null) on save. */
type FormState = Record<Exclude<keyof ShopSettings, "updatedAt" | "latitude" | "longitude">, string> & {
  latitude: string;
  longitude: string;
};

function toForm(s: ShopSettings): FormState {
  const { updatedAt: _u, latitude, longitude, ...rest } = s;
  // Shown as the familiar 10 digits; the server adds 91 back.
  const whatsappNumber = rest.whatsappNumber.replace(/^91(?=\d{10}$)/, "");
  return { ...rest, whatsappNumber, latitude: latitude === null ? "" : String(latitude), longitude: longitude === null ? "" : String(longitude) };
}

function toInput(f: FormState, updatedAt: number): ShopSettingsInput {
  const num = (v: string) => (v.trim() === "" ? null : Number(v.trim()));
  return { ...f, latitude: num(f.latitude), longitude: num(f.longitude), updatedAt };
}

export function SettingsPage() {
  const { data, error, loading, reload } = useFetch<ShopSettings>("/settings/shop");
  return (
    <div>
      <PageHeader title="Shop details" subtitle="Shown on every store page, used for WhatsApp orders and given to Google." />
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      {/* key: a reload after a conflict starts the form afresh from the saved values */}
      {data && <SettingsForm key={data.updatedAt} initial={data} onReload={reload} />}
    </div>
  );
}

function SettingsForm({ initial, onReload }: { initial: ShopSettings; onReload: () => void }) {
  const [form, setForm] = useState<FormState>(() => toForm(initial));
  const [updatedAt, setUpdatedAt] = useState(initial.updatedAt);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const field = (key: keyof FormState) => ({
    value: form[key],
    errors: errors[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      setErrors((x) => ({ ...x, [key]: [] }));
    },
  });

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const input = toInput(form, updatedAt);
    const checked = shopSettingsInputSchema.safeParse(input);
    if (!checked.success) {
      setErrors(z.flattenError(checked.error).fieldErrors as Record<string, string[]>);
      setMessage({ tone: "error", text: "Please check the highlighted fields." });
      return;
    }
    setSaving(true);
    try {
      const saved = await api<ShopSettings>("/settings/shop", { method: "PUT", body: input });
      setForm(toForm(saved));
      setUpdatedAt(saved.updatedAt);
      setErrors({});
      setMessage({ tone: "success", text: "Saved. The store shows the new details within a minute." });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message, conflict: err.code === "CONFLICT" });
      } else {
        setMessage({ tone: "error", text: "Something went wrong. Please try again." });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Shop</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Shop name" required maxLength={80} {...field("shopName")} />
          <TextField label="Tagline" maxLength={120} hint="One line under the name on the home page." {...field("tagline")} />
          <TextField
            label="Brands in the showroom"
            className="sm:col-span-2"
            maxLength={600}
            hint="Separate with commas. Shown in the moving strip on the home page; brands with products link to their page."
            {...field("showroomBrands")}
          />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Contact</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="WhatsApp number" inputMode="tel" autoComplete="tel" hint="Orders and pre-bookings go here." {...field("whatsappNumber")} />
          <TextField label="Phone" inputMode="tel" maxLength={20} {...field("phone")} />
          <TextField label="Email" type="email" maxLength={120} {...field("email")} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Address</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Street address" className="sm:col-span-2" maxLength={200} hint="Door number, street, landmark." {...field("addressLine")} />
          <TextField label="Town" maxLength={60} {...field("city")} />
          <TextField label="District" maxLength={60} {...field("district")} />
          <TextField label="State" maxLength={60} {...field("state")} />
          <TextField label="Pincode" inputMode="numeric" maxLength={6} {...field("pincode")} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Visiting</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Opening hours" className="sm:col-span-2" maxLength={120} hint="For example: Every day, 9:30 AM – 9:30 PM" {...field("openingHours")} />
          <TextField label="Google Maps link" className="sm:col-span-2" type="url" hint="In Google Maps, open the shop, tap Share and paste the link here." {...field("mapUrl")} />
          <TextField label="Latitude (optional)" inputMode="decimal" hint="Helps Google show the shop on the map." {...field("latitude")} />
          <TextField label="Longitude (optional)" inputMode="decimal" {...field("longitude")} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Social pages</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Instagram link" type="url" placeholder="https://www.instagram.com/…" {...field("instagramUrl")} />
          <TextField label="Facebook link" type="url" placeholder="https://www.facebook.com/…" {...field("facebookUrl")} />
          <TextField label="X (Twitter) link" type="url" placeholder="https://x.com/…" hint="Shown in the footer and on the Contact page." {...field("xUrl")} />
        </div>
      </Card>

      {message && (
        <Alert tone={message.tone}>
          {message.text}
          {message.conflict && (
            <button type="button" onClick={onReload} className="ml-2 font-semibold underline">
              Load the latest details
            </button>
          )}
        </Alert>
      )}
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
