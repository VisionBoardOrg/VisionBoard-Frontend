"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  User,
  Check,
  Loader2,
  AlertCircle,
  Pencil,
  X,
  Eye,
  EyeOff,
  Camera,
  Trash2,
  Globe,
} from "lucide-react";
import { readDateFormatPreference, type DateFormatPreference } from "@/lib/format-date";

interface ProfileSectionProps {
  initialName: string | null;
  initialEmail: string;
  initialImage?: string | null;
  isOAuthUser?: boolean;
}

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Africa/Lagos",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

async function downscaleAvatarToDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = rawDataUrl;
  });

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return rawDataUrl;

  // Center-crop square avatar
  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy = Math.max(0, (img.height - minSide) / 2);
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  const webp = canvas.toDataURL("image/webp", 0.82);
  if (webp.startsWith("data:image/webp")) return webp;
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function ProfileSection({
  initialName,
  initialEmail,
  initialImage = null,
  isOAuthUser = false,
}: ProfileSectionProps) {
  const router = useRouter();

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(initialName ?? "");
  const [email, setEmail] = useState(initialEmail);
  const [image, setImage] = useState<string | null>(initialImage ?? null);
  const [committedImage, setCommittedImage] = useState<string | null>(initialImage ?? null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);

  // Regional / Display preferences
  const [dateFormat, setDateFormat] = useState<DateFormatPreference>("MMM D, YYYY");
  const [timezone, setTimezone] = useState<string>("UTC");
  const [prefsSaved, setPrefsSaved] = useState(false);

  const [loading, setLoading] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDateFormat(readDateFormatPreference());
    const tzMatch = document.cookie.match(/(?:^|;\s*)vb_timezone=([^;]+)/);
    if (tzMatch?.[1]) {
      setTimezone(decodeURIComponent(tzMatch[1]));
    } else {
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected) setTimezone(detected);
      } catch {
        // Fallback to UTC
      }
    }
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const nameChanged = trimmedName !== (initialName ?? "").trim();
  const emailChanged = !isOAuthUser && trimmedEmail.toLowerCase() !== initialEmail.toLowerCase();
  const imageChanged = image !== committedImage;
  const isDirty = nameChanged || emailChanged || imageChanged;

  function handleCancel() {
    setName(initialName ?? "");
    setEmail(initialEmail);
    setImage(committedImage);
    setCurrentPassword("");
    setError("");
    setIsEditing(false);
  }

  async function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file (PNG, JPEG, WebP, or GIF).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Avatar image must be smaller than 5 MB.");
      return;
    }

    setAvatarBusy(true);
    setError("");
    try {
      const dataUrl = await downscaleAvatarToDataUrl(file);
      setImage(dataUrl);
      if (!isEditing) {
        // Save avatar immediately when uploaded from read-only view
        const res = await fetch("/api/user/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: dataUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setImage(committedImage);
          setError(data.error ?? "Failed to upload avatar.");
          return;
        }
        setCommittedImage(dataUrl);
        setSavedMessage("Profile photo updated");
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => setSavedMessage(null), 4000);
        router.refresh();
      }
    } catch {
      setError("Could not process image file. Please try another photo.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!image) return;
    setImage(null);
    if (!isEditing) {
      setAvatarBusy(true);
      setError("");
      try {
        const res = await fetch("/api/user/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: null }),
        });
        if (!res.ok) {
          setImage(committedImage);
          setError("Failed to remove profile photo.");
          return;
        }
        setCommittedImage(null);
        setSavedMessage("Profile photo removed");
        router.refresh();
      } catch {
        setImage(committedImage);
        setError("Network error removing photo.");
      } finally {
        setAvatarBusy(false);
      }
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isDirty || loading) return;
    if (emailChanged && !currentPassword) {
      setError("Please enter your current password to confirm your email change.");
      return;
    }

    setError("");
    setSavedMessage(null);
    setLoading(true);

    try {
      const payload: Record<string, string | null | undefined> = {};
      if (nameChanged) {
        payload.name = trimmedName || undefined;
      }
      if (emailChanged) {
        payload.email = trimmedEmail || undefined;
        payload.currentPassword = currentPassword;
      }
      if (imageChanged) {
        payload.image = image;
      }
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Failed to update profile.");
        return;
      }
      setCommittedImage(image);
      setCurrentPassword("");
      setIsEditing(false);
      setSavedMessage(
        data.emailVerificationSent
          ? "Profile saved. Check your new email inbox to verify your address."
          : "Saved successfully"
      );
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setSavedMessage(null), 5000);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSaveRegionalPrefs(nextFormat: DateFormatPreference, nextTz: string) {
    setDateFormat(nextFormat);
    setTimezone(nextTz);
    document.cookie = `vb_date_format=${encodeURIComponent(nextFormat)}; path=/; max-age=31536000; SameSite=Lax`;
    document.cookie = `vb_timezone=${encodeURIComponent(nextTz)}; path=/; max-age=31536000; SameSite=Lax`;
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2500);
    router.refresh();
  }

  const timezoneOptions = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  return (
    <section className="bg-white rounded-2xl border border-border p-6 space-y-6">
      {/* ── Section Header with Edit Toggle Button ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <User size={18} className="text-blue" aria-hidden="true" />
          <h2 className="font-semibold text-ink">Profile</h2>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue bg-blue-faint hover:bg-blue/10 border border-blue-light rounded-xl transition-colors cursor-pointer"
          >
            <Pencil size={13} aria-hidden="true" />
            Edit Profile
          </button>
        )}
      </div>

      {/* ── Avatar Row ── */}
      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          {image ? (
            <Image
              src={image}
              alt={name || email}
              width={64}
              height={64}
              unoptimized
              className="w-16 h-16 rounded-2xl object-cover border border-border"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-blue-faint text-blue flex items-center justify-center text-xl font-bold uppercase border border-blue-light">
              {(name || email || "U")[0]}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              aria-label="Upload profile photo"
              onChange={handleAvatarFile}
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-white hover:bg-offwhite text-xs font-semibold text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              {avatarBusy ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Camera size={13} className="text-blue" aria-hidden="true" />
              )}
              {image ? "Change photo" : "Upload photo"}
            </button>
            {image && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => void handleRemoveAvatar()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-muted hover:text-danger hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={12} aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted">
            PNG, JPG, WebP, or GIF up to 5 MB (automatically cropped to 256×256).
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 max-w-md">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Display name */}
        <div>
          <label htmlFor="profile-name" className="block text-xs font-semibold text-ink mb-1.5">
            Display name
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            disabled={!isEditing}
            maxLength={100}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-colors ${
              isEditing
                ? "border-border text-ink bg-white focus:outline-none focus:border-blue focus:ring-2 focus:ring-blue/30"
                : "border-transparent bg-offwhite/80 text-slate cursor-not-allowed"
            }`}
          />
        </div>

        {/* Email */}
        <div>
          <label htmlFor="profile-email" className="block text-xs font-semibold text-ink mb-1.5">
            Email address
          </label>
          <input
            id="profile-email"
            type="email"
            value={email}
            disabled={!isEditing || isOAuthUser}
            maxLength={255}
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-colors ${
              isEditing && !isOAuthUser
                ? "border-border text-ink bg-white focus:outline-none focus:border-blue focus:ring-2 focus:ring-blue/30"
                : "border-transparent bg-offwhite/80 text-slate cursor-not-allowed"
            }`}
          />
          {isEditing && isOAuthUser ? (
            <div className="flex items-start gap-2 mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200">
              <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
              <p className="text-[11px] text-amber-800 leading-snug">
                Your email address is linked to your OAuth provider. Set a password in the Security
                section below if you also want direct password sign-in.
              </p>
            </div>
          ) : isEditing ? (
            <p className="text-[11px] text-muted mt-1 leading-relaxed">
              Changing your email requires your current password. We&apos;ll send a verification link
              to your new address and a security alert to your previous address.
            </p>
          ) : null}
        </div>

        {/* Current password confirmation — required only when changing email */}
        {isEditing && emailChanged && (
          <div>
            <label
              htmlFor="profile-current-password"
              className="block text-xs font-semibold text-ink mb-1.5"
            >
              Current password <span className="text-danger">*</span>
            </label>
            <div className="relative">
              <input
                id="profile-current-password"
                type={showCurrentPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your current password to confirm"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-border text-sm text-ink bg-white focus:outline-none focus:border-blue focus:ring-2 focus:ring-blue/30 transition-colors"
              />
              <button
                type="button"
                aria-pressed={showCurrentPassword}
                aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                onClick={() => setShowCurrentPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-6 min-h-6 flex items-center justify-center text-muted hover:text-ink transition-colors cursor-pointer"
              >
                {showCurrentPassword ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* ── Form Actions ── */}
        {isEditing ? (
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={!isDirty || loading || (emailChanged && !currentPassword)}
              className="flex items-center gap-2 px-5 py-2.5 bg-blue text-white rounded-xl text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              {loading ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-offwhite border border-border text-slate hover:text-ink rounded-xl text-sm font-semibold transition-colors cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
              Cancel
            </button>
          </div>
        ) : (
          savedMessage && (
            <div role="status" className="pt-1">
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-medium bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                <Check size={14} aria-hidden="true" /> {savedMessage}
              </span>
            </div>
          )
        )}
      </form>

      {/* ── Regional & Date Format Preferences ── */}
      <div className="pt-5 border-t border-border space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe size={15} className="text-blue" aria-hidden="true" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate">
              Regional &amp; Date Preferences
            </h3>
          </div>
          {prefsSaved && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600"
            >
              <Check size={12} aria-hidden="true" /> Saved
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
          <div>
            <label htmlFor="pref-timezone" className="block text-xs font-semibold text-ink mb-1">
              Timezone
            </label>
            <select
              id="pref-timezone"
              value={timezone}
              onChange={(e) => handleSaveRegionalPrefs(dateFormat, e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border text-xs text-ink bg-white focus:outline-none focus:border-blue cursor-pointer"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pref-date-format" className="block text-xs font-semibold text-ink mb-1">
              Date format
            </label>
            <select
              id="pref-date-format"
              value={dateFormat}
              onChange={(e) =>
                handleSaveRegionalPrefs(e.target.value as DateFormatPreference, timezone)
              }
              className="w-full px-3 py-2 rounded-xl border border-border text-xs text-ink bg-white focus:outline-none focus:border-blue cursor-pointer"
            >
              <option value="MMM D, YYYY">Aug 30, 2026 (MMM D, YYYY)</option>
              <option value="DD MMM YYYY">30 Aug 2026 (DD MMM YYYY)</option>
              <option value="YYYY-MM-DD">2026-08-30 (ISO)</option>
            </select>
          </div>
        </div>
      </div>
    </section>
  );
}
