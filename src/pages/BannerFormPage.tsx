import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { bannerInputSchema, MAX_VIDEO_BYTES, type Banner, type BannerKind, type UploadedImage } from "../../shared/banners";
import { fromIstInput, toIstInput } from "../../shared/ist";
import { Alert, Button, Card, CheckboxField, PageHeader, SelectField, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { resizeImage } from "../lib/resizeImage";
import { useFetch } from "../lib/useFetch";

interface FormState {
  headline: string;
  subtext: string;
  launchAt: string;
  productId: string;
  theme: "light" | "dark";
  imageKey: string;
  imageAlt: string;
  videoKey: string;
  isActive: boolean;
  showFrom: string;
  showUntil: string;
}

const EMPTY: FormState = { headline: "", subtext: "", launchAt: "", productId: "", theme: "light", imageKey: "", imageAlt: "", videoKey: "", isActive: true, showFrom: "", showUntil: "" };

const toForm = (b: Banner): FormState => ({
  headline: b.headline,
  subtext: b.subtext,
  launchAt: toIstInput(b.launchAt),
  productId: b.productId === null ? "" : String(b.productId),
  theme: b.theme,
  imageKey: b.imageKey,
  imageAlt: b.imageAlt,
  videoKey: b.videoKey,
  isActive: b.isActive,
  showFrom: toIstInput(b.showFrom),
  showUntil: toIstInput(b.showUntil),
});

export const basePath = (kind: BannerKind) => (kind === "launch" ? "/launches" : "/banners");
// Both kinds are listed together on the Banners page.
const LIST = "/banners";

export function BannerFormPage({ kind }: { kind: BannerKind }) {
  const { id } = useParams();
  const isNew = id === undefined;
  const { data, error, loading, reload } = useFetch<Banner>(isNew ? null : `/banners/${id}`);
  const launch = kind === "launch";
  // A link to a banner under the wrong menu item: go to where it belongs.
  if (data && data.kind !== kind) return <Navigate to={`${basePath(data.kind)}/${data.id}`} replace />;
  return (
    <div>
      <PageHeader
        title={isNew ? (launch ? "Add new launch" : "Add ad photo") : launch ? "Edit new launch" : "Edit ad photo"}
        subtitle={launch ? "Shown on the home page under the showroom photo, with a Pre-book now button, while it is switched on." : "Shown on the home page under the showroom photo when no launch is switched on."}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {!isNew && loading && !data && <Spinner />}
      {(isNew || data) && <BannerForm key={data?.updatedAt ?? "new"} kind={kind} initial={data} onReload={reload} />}
    </div>
  );
}

function BannerForm({ kind, initial, onReload }: { kind: BannerKind; initial: Banner | null; onReload: () => void }) {
  const navigate = useNavigate();
  const launch = kind === "launch";
  const back = LIST;
  const products = useFetch<{ id: number; name: string }[]>("/banners/product-options");
  const [form, setForm] = useState<FormState>(initial ? toForm(initial) : EMPTY);
  // Created once per form: saving twice (a double click, a retry) creates one banner.
  const uid = useRef(crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ text: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: [] }));
  };
  const field = (key: "headline" | "subtext" | "imageAlt" | "launchAt" | "showFrom" | "showUntil") => ({
    value: form[key],
    errors: errors[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  });

  async function choosePicture(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setErrors((x) => ({ ...x, imageKey: [] }));
    try {
      const uploaded = await api<UploadedImage>("/media", { method: "POST", body: await resizeImage(file) });
      set("imageKey", uploaded.key);
    } catch (err) {
      const text = err instanceof Error ? err.message : "The picture could not be uploaded.";
      setErrors((x) => ({ ...x, imageKey: [text] }));
    } finally {
      setUploading(false);
    }
  }

  async function chooseVideo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fail = (text: string) => setErrors((x) => ({ ...x, videoKey: [text] }));
    setErrors((x) => ({ ...x, videoKey: [] }));
    if (!/\.(mp4|webm)$/i.test(file.name) && !/^video\/(mp4|webm)$/.test(file.type)) return fail("Choose an MP4 or WebM video. QuickTime (.mov) files must be exported as MP4 first.");
    if (file.size > MAX_VIDEO_BYTES) return fail(`This video is ${(file.size / 1024 / 1024).toFixed(1)} MB. Keep it under ${MAX_VIDEO_BYTES / 1024 / 1024} MB, about 30 seconds.`);
    setUploadingVideo(true);
    try {
      // Check the browser can play it before it is stored.
      await new Promise<void>((resolve, reject) => {
        const probe = document.createElement("video");
        const url = URL.createObjectURL(file);
        const done = (err?: string) => {
          URL.revokeObjectURL(url);
          if (err) reject(new Error(err));
          else resolve();
        };
        probe.preload = "metadata";
        probe.onloadedmetadata = () => done(probe.duration > 120 ? "This video is longer than 2 minutes. Use a shorter one." : undefined);
        probe.onerror = () => done("This video cannot be played. Export it as an MP4 (H.264) and try again.");
        probe.src = url;
      });
      const uploaded = await api<UploadedImage>("/media/video", { method: "POST", body: file });
      set("videoKey", uploaded.key);
    } catch (err) {
      fail(err instanceof Error ? err.message : "The video could not be uploaded.");
    } finally {
      setUploadingVideo(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const times = { launchAt: fromIstInput(form.launchAt), showFrom: fromIstInput(form.showFrom), showUntil: fromIstInput(form.showUntil) };
    const bad = (Object.keys(times) as (keyof typeof times)[]).filter((k) => Number.isNaN(times[k]));
    if (bad.length) {
      setErrors(Object.fromEntries(bad.map((k) => [k, ["Choose a valid date and time"]])));
      return;
    }
    const base = {
      headline: form.headline,
      subtext: form.subtext,
      launchAt: times.launchAt,
      productId: form.productId === "" ? null : Number(form.productId),
      theme: form.theme,
      imageKey: form.imageKey,
      imageAlt: form.imageAlt,
      videoKey: form.videoKey,
      isActive: form.isActive,
      showFrom: times.showFrom,
      showUntil: times.showUntil,
    };
    const parsed = bannerInputSchema.safeParse(base);
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
      setMessage({ text: "Please check the highlighted fields." });
      return;
    }
    const input = initial ? { ...parsed.data, updatedAt: initial.updatedAt } : { ...parsed.data, uid: uid.current, kind };
    setSaving(true);
    try {
      if (initial) await api<Banner>(`/banners/${initial.id}`, { method: "PUT", body: input });
      else await api<Banner>("/banners", { method: "POST", body: input });
      navigate(back);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ text: err.message, conflict: err.code === "CONFLICT" });
      } else {
        setMessage({ text: "Something went wrong. Please try again." });
      }
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Words</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Headline" required maxLength={80} className="sm:col-span-2" hint={launch ? "For example: Redmi Note 15 Pro 5G is here" : "For example: Festival offer on Redmi phones"} {...field("headline")} />
          <TextField label="Line under the headline" maxLength={200} className="sm:col-span-2" {...field("subtext")} />
          {launch && <TextField label="Launch date and time (India time)" type="datetime-local" hint="Optional. Shown as “Launching 12 Dec 2026, 11:00 am”." {...field("launchAt")} />}
          <SelectField label="Product" value={form.productId} errors={errors.productId} onChange={(e) => set("productId", e.target.value)} hint={launch ? "Optional. Pre-book now names this product." : "Optional. Adds a “View product” button."}>
            <option value="">No product</option>
            {products.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Picture</h2>
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex h-36 w-48 items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-sm text-neutral-500">
            {form.imageKey ? <img src={`/media/${form.imageKey}`} alt="" className="h-full w-full object-contain" /> : "No picture"}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-full bg-white px-4 py-2 text-sm font-medium text-[var(--ui-blue-dark)] ring-1 ring-inset ring-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)] focus-within:outline-2">
                {uploading ? "Uploading…" : form.imageKey ? "Change picture" : "Choose picture"}
                <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => void choosePicture(e)} />
              </label>
              {form.imageKey && (
                <Button variant="secondary" type="button" onClick={() => set("imageKey", "")}>
                  Remove
                </Button>
              )}
            </div>
            {errors.imageKey?.length ? <p className="text-sm text-red-700">{errors.imageKey[0]}</p> : null}
            <p className="text-sm text-neutral-500">A product picture on a plain or transparent background works best. It is shrunk automatically.</p>
            <TextField label="Describe the picture" maxLength={160} hint="Read aloud to people who cannot see it, and used by Google." {...field("imageAlt")} />
          </div>
        </div>
      </Card>

      {launch && (
      <Card>
        <h2 className="mb-1 text-lg font-semibold">Launch video</h2>
        <p className="mb-4 text-sm text-neutral-500">Optional. The video replaces the picture on the banner and plays without sound; the picture above is shown before it starts.</p>
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex h-36 w-48 items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-sm text-neutral-500">
            {form.videoKey ? <video src={`/media/${form.videoKey}`} controls muted preload="metadata" className="h-full w-full object-cover" /> : "No video"}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-full bg-white px-4 py-2 text-sm font-medium text-[var(--ui-blue-dark)] ring-1 ring-inset ring-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)] focus-within:outline-2">
                {uploadingVideo ? "Uploading…" : form.videoKey ? "Change video" : "Choose video"}
                <input type="file" accept="video/mp4,video/webm,.mp4,.webm" className="sr-only" disabled={uploadingVideo} onChange={(e) => void chooseVideo(e)} />
              </label>
              {form.videoKey && (
                <Button variant="secondary" type="button" onClick={() => set("videoKey", "")}>
                  Remove
                </Button>
              )}
            </div>
            {errors.videoKey?.length ? <p className="text-sm text-red-700">{errors.videoKey[0]}</p> : null}
            <p className="text-sm text-neutral-500">MP4 (H.264) or WebM, up to {MAX_VIDEO_BYTES / 1024 / 1024} MB, about 30 seconds. A short video loads fastest on mobile data.</p>
          </div>
        </div>
      </Card>
      )}

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Look and timing</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Background" value={form.theme} onChange={(e) => set("theme", e.target.value as FormState["theme"])}>
            <option value="light">Light grey</option>
            <option value="dark">Near black</option>
          </SelectField>
          <div />
          <TextField label="Show from (India time)" type="datetime-local" hint="Leave empty to show straight away." {...field("showFrom")} />
          <TextField label="Hide after (India time)" type="datetime-local" hint="Leave empty to keep showing." {...field("showUntil")} />
          <div className="sm:col-span-2">
            <CheckboxField label={launch ? "Switch this launch on" : "Switch this ad photo on"} description={launch ? "Untick when the launch is over to hide it without deleting it." : "Untick to hide it without deleting it."} checked={form.isActive} onChange={(v) => set("isActive", v)} />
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
        <Button variant="secondary" type="button" onClick={() => navigate(back)}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={uploading || uploadingVideo}>
          {launch ? "Save launch" : "Save ad photo"}
        </Button>
      </div>
    </form>
  );
}
