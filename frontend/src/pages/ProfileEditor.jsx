import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { useLanguage } from "../providers/i18n.jsx";

async function prepareImage(file, key) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    throw new Error("Choose a JPEG, PNG or WebP photo under 5 MB.");
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const cover = key === "coverImage";
    canvas.width = cover ? 1200 : 96;
    canvas.height = cover ? 300 : 96;
    const scale = Math.max(
      canvas.width / image.width,
      canvas.height / image.height,
    );
    const width = canvas.width / scale;
    const height = canvas.height / scale;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      image,
      (image.width - width) / 2,
      (image.height - height) / 2,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    for (const quality of [0.8, 0.6, 0.4, 0.2]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= (cover ? 180000 : 6200)) return url;
    }
    throw new Error("Choose a simpler photo.");
  } finally {
    image.close();
  }
}

export default function ProfileEditor({ profile, onClose, onSaved }) {
  const { t } = useLanguage();
  const dialog = useRef(null);
  const [form, setForm] = useState(() => ({
    name: profile.name,
    bio: profile.bio,
    location: profile.location,
    portrait: profile.portrait || "",
    coverImage: profile.coverImage || "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  async function choosePhoto(event, key) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      change(key, await prepareImage(file, key));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { profile: updated } = await apiRequest("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      onSaved(updated);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="edit-heading"
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(28rem,92vw)] overflow-y-auto rounded-xl border bg-card p-6 text-card-foreground backdrop:bg-black/60"
    >
      <h2 className="mb-4 text-xl font-semibold" id="edit-heading">
        Edit profile
      </h2>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="space-y-4">
          {[
            ["portrait", "Profile photo"],
            ["coverImage", "Cover image"],
          ].map(([key, label]) => (
            <div key={key} className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">{label}</p>
              {form[key] && (
                <img
                  src={form[key]}
                  alt={label + " preview"}
                  className={
                    key === "portrait"
                      ? "size-14 rounded-full object-cover"
                      : "aspect-4/1 w-full rounded-md object-cover"
                  }
                />
              )}
              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer rounded-md border px-3 py-1.5 text-sm focus-within:ring-2">
                  {form[key] ? "Replace" : "Add"} {label.toLowerCase()}
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => choosePhoto(event, key)}
                  />
                </label>
                {form[key] && (
                  <button
                    type="button"
                    className="text-sm underline"
                    onClick={() => change(key, "")}
                  >
                    Remove {label.toLowerCase()}
                  </button>
                )}
              </div>
            </div>
          ))}
          {[
            [t("name"), "name", 80],
            ["Location", "location", 80],
            ["Bio", "bio", 240],
          ].map(([label, key, limit]) => {
            const Field = key === "bio" ? "textarea" : "input";
            return (
              <label key={key} className="block text-sm font-medium">
                {label}
                <Field
                  className="mt-1 block w-full rounded-md border bg-background px-3 py-2"
                  value={form[key]}
                  required={key === "name"}
                  minLength={key === "name" ? 2 : undefined}
                  maxLength={limit}
                  onChange={(e) => change(key, e.target.value)}
                />
              </label>
            );
          })}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="rounded-md border px-3 py-2"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="rounded-md bg-primary px-3 py-2 text-primary-foreground">
              {busy ? t("loading") : t("save")}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
