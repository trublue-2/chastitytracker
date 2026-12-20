"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Input from "@/app/components/Input";
import Select from "@/app/components/Select";
import Button from "@/app/components/Button";
import FormError from "@/app/components/FormError";
import FormSuccess from "@/app/components/FormSuccess";
import { useApiError } from "@/app/hooks/useApiError";
import { useOptimisticSave } from "@/app/hooks/useOptimisticSave";
import { fetchWithTimeout, parseApiErrorCode } from "@/lib/apiClient";
import type { NotifyLevel } from "@/lib/constants";

export interface WebhookSettingsProps {
  /** Gespeicherte Adresse, null = keine. */
  url: string | null;
  level: NotifyLevel;
}

/** Ein Aufruf der eigenen Webhook-Route; `null` bei Erfolg, sonst der stabile Fehler-Code. */
async function callWebhookRoute(method: "PATCH" | "POST", body?: object): Promise<string | null> {
  const res = await fetchWithTimeout("/api/settings/webhook", {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.ok ? null : parseApiErrorCode(res);
}

/**
 * Die eigene Webhook-Adresse (Issue #121, `webhook.ts`): eintragen, Stufe wählen, testen, entfernen.
 * Erscheint nur, wenn der Betreiber Nutzer-Adressen freischaltet. Selbstbedienung wie Telegram —
 * kein Keyholder-Feld, deshalb kein MCP-Weg.
 *
 * Die GESPEICHERTE Adresse hält der Elter (`SettingsForm`, für die Kopfzeile) — dasselbe Muster wie
 * `TelegramSettings`. Die Stufe speichert sofort, wie die drei Kanal-Stufen darüber; die Adresse
 * erst mit „Speichern", weil sie beim Tippen unfertig ist.
 */
export default function WebhookSettings({
  savedUrl, onSavedChange, initialLevel, levelOptions,
}: {
  savedUrl: string | null;
  onSavedChange: (url: string | null) => void;
  initialLevel: NotifyLevel;
  levelOptions: { value: string; label: string }[];
}) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const apiError = useApiError();

  const [draft, setDraft] = useState(savedUrl ?? "");
  const [level, setLevel] = useState<NotifyLevel>(initialLevel);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const saveOptimistic = useOptimisticSave(setError);

  async function run(call: () => Promise<string | null>, onOk: () => void) {
    // Die Schranke steht hier und nicht als `disabled` an den Knöpfen: ein abgeschalteter Knopf
    // verlöre den Fokus, den er beim Klick gerade hat (`busyDimCls` in inputStyles.ts).
    if (saving) return;
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const code = await call();
      if (code) setError(apiError(code));
      else onOk();
    } catch {
      setError(tc("error"));
    } finally {
      setSaving(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const url = draft.trim() || null;
    if (!url && !savedUrl) return; // nichts gespeichert, nichts eingetragen — nichts zu tun
    void run(() => callWebhookRoute("PATCH", { url }), () => {
      onSavedChange(url);
      setSuccess(url ? t("webhookSaved") : t("webhookRemoved"));
    });
  }

  function handleRemove() {
    void run(() => callWebhookRoute("PATCH", { url: null }), () => {
      setDraft("");
      onSavedChange(null);
      setSuccess(t("webhookRemoved"));
    });
  }

  function handleLevel(next: NotifyLevel) {
    const previous = level;
    setSuccess(null);
    void saveOptimistic(() => setLevel(next), () => setLevel(previous), () => callWebhookRoute("PATCH", { level: next }));
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <p className="text-sm text-foreground-muted">{t("webhookDesc")}</p>
      <Input
        label={t("webhookUrlLabel")}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="https://homeassistant.local:8123/api/webhook/…"
      />
      <Select
        label={t("webhookLevelLabel")}
        value={level}
        onChange={(e) => handleLevel(e.target.value as NotifyLevel)}
        options={levelOptions}
      />
      <FormError message={error} />
      <FormSuccess message={success} />
      <Button type="submit" variant="primary" fullWidth loading={saving}>
        {tc("save")}
      </Button>
      {savedUrl && (
        <div className="flex gap-3">
          <Button
            type="button"
            variant="secondary"
            fullWidth
            onClick={() => void run(() => callWebhookRoute("POST"), () => setSuccess(t("webhookTestSent")))}
          >
            {t("webhookTest")}
          </Button>
          <Button type="button" variant="secondary" fullWidth onClick={handleRemove}>
            {t("webhookRemove")}
          </Button>
        </div>
      )}
    </form>
  );
}
