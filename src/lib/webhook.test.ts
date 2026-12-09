import { describe, it, expect, afterEach, vi } from "vitest";
import crypto from "crypto";
import {
  MESSAGE_EVENT, checkUserWebhookUrl, entryWebhookEvent, messageWebhookEvent,
  webhookPayload, webhookSignatureHeaders, webhookTargets,
} from "./webhook";
import { appBaseUrl } from "@/lib/mail";

afterEach(() => vi.unstubAllEnvs());

const R = { username: "sub", webhookUrl: "https://ha.example.org/api/webhook/abc", notifyWebhook: "important" };

describe("Ereignisnamen", () => {
  it("bleiben stabil — ein umbenannter Name bricht fremde Automationen", () => {
    // Die Liste ist die Schnittstelle (docs/webhook.md). Ein NEUER Name darf dazukommen; ein
    // bestehender darf hier nur verschwinden, wenn kein Meldungstext mehr unter ihm läuft.
    expect([...new Set(Object.values(MESSAGE_EVENT).filter(Boolean))].sort()).toEqual([
      "health_hold_ended", "health_hold_started",
      "inspection_auto_removed", "inspection_confirmed", "inspection_extended", "inspection_joker_used",
      "inspection_rejected", "inspection_reminder", "inspection_requested", "inspection_withdrawn",
      "lock_period_changed", "lock_period_set", "lock_period_withdrawn", "lock_released",
      "lock_request_changed", "lock_request_withdrawn", "lock_requested",
      "lockbox_code_same", "lockbox_code_uncertain",
      "offense_statement",
      "orgasm_instruction", "orgasm_opportunity", "orgasm_withdrawn",
      "penalty_assigned", "penalty_reported_done", "penalty_task_assigned",
      "task_assigned", "task_awaiting_proof", "task_changed", "task_done", "task_failed",
      "task_proof_accepted", "task_proof_late", "task_proof_rejected", "task_proof_reminder",
      "task_review", "task_withdrawn",
      "weight_release_opened", "weight_release_set", "weight_release_withdrawn", "weight_reminder",
      "weight_target_lost", "weight_target_reached",
    ]);
  });

  it("sind snake_case und englisch", () => {
    for (const name of Object.values(MESSAGE_EVENT).filter(Boolean)) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it("tragen die Kategorie des Posteingangs, auch für Meldungen ohne Zeile", () => {
    expect(messageWebhookEvent("inspectionReminderMessageNoCode", "deadline"))
      .toEqual({ event: "inspection_reminder", category: "inspection", priority: "deadline" });
    expect(messageWebhookEvent("weightReminderMessage", "info")?.category).toBe("weight");
    // Reine Posteingangs-Meldungen gehen auch an keinen Webhook.
    expect(messageWebhookEvent("offenseDetectedMessage", "important")).toBeUndefined();
  });

  it("benennen Einträge englisch und fallen bei unbekannter Art auf `entry` zurück", () => {
    expect(entryWebhookEvent("OEFFNEN", "important")).toEqual({ event: "entry_unlock", category: "entry", priority: "important" });
    expect(entryWebhookEvent("constructor", "info").event).toBe("entry");
  });
});

describe("webhookTargets", () => {
  it("ohne Freischaltung zählt die Adresse des Nutzers nicht", () => {
    expect(webhookTargets(R, "deadline")).toEqual([]);
  });

  it("die Nutzer-Adresse folgt ihrer Stufe und bleibt ohne Zusatzschalter öffentlich", () => {
    vi.stubEnv("WEBHOOK_ALLOW_USER_URLS", "true");
    expect(webhookTargets(R, "important")).toEqual([{ url: R.webhookUrl, allowPrivate: false }]);
    expect(webhookTargets(R, "info")).toEqual([]);
    expect(webhookTargets({ ...R, notifyWebhook: "all" }, "info")).toHaveLength(1);
    expect(webhookTargets({ ...R, notifyWebhook: "off" }, "deadline")).toEqual([]);
    vi.stubEnv("WEBHOOK_ALLOW_PRIVATE_URLS", "true");
    expect(webhookTargets(R, "deadline")[0].allowPrivate).toBe(true);
  });

  it("die Instanz-Adresse gilt für jeden Empfänger, darf intern sein und hat „wichtig“ als Vorgabe", () => {
    vi.stubEnv("WEBHOOK_URL", "http://homeassistant.local:8123/api/webhook/x");
    const none = { ...R, webhookUrl: null };
    expect(webhookTargets(none, "important")).toEqual([{ url: "http://homeassistant.local:8123/api/webhook/x", allowPrivate: true }]);
    expect(webhookTargets(none, "info")).toEqual([]);
    vi.stubEnv("WEBHOOK_LEVEL", "all");
    expect(webhookTargets(none, "info")).toHaveLength(1);
  });
});

describe("Body und Signatur", () => {
  it("macht die Adresse absolut und nennt den Empfänger", () => {
    const now = new Date("2026-12-09T10:00:00Z");
    expect(webhookPayload(R, { event: "inspection_requested", category: "inspection", priority: "deadline" }, { title: "T", body: "B", url: "/x" }, now))
      .toEqual({
        event: "inspection_requested", category: "inspection", priority: "deadline", user: "sub",
        title: "T", body: "B", url: `${appBaseUrl()}/x`, sentAt: "2026-12-09T10:00:00.000Z",
      });
  });

  it("signiert `<Zeitstempel>.<Body>` nur mit Geheimnis", () => {
    const now = new Date("2026-12-09T10:00:00Z");
    expect(webhookSignatureHeaders("{}", undefined, now)).toEqual({});
    const h = webhookSignatureHeaders("{}", "s3cret", now);
    expect(h["X-Webhook-Timestamp"]).toBe("1796810400");
    const expected = crypto.createHmac("sha256", "s3cret").update("1796810400.{}").digest("hex");
    expect(h["X-Webhook-Signature"]).toBe(`sha256=${expected}`);
  });
});

describe("checkUserWebhookUrl", () => {
  it("lehnt ab, solange der Betreiber nicht freischaltet — und auf einer Portal-Instanz immer", async () => {
    expect(await checkUserWebhookUrl("https://93.184.216.34/x")).toBe("WEBHOOK_DISABLED");
    vi.stubEnv("WEBHOOK_ALLOW_USER_URLS", "true");
    vi.stubEnv("PORTAL_SHARED_SECRET", "x");
    expect(await checkUserWebhookUrl("https://93.184.216.34/x")).toBe("WEBHOOK_DISABLED");
    expect(webhookTargets(R, "deadline")).toEqual([]);
  });

  it("prüft Form und Ziel", async () => {
    vi.stubEnv("WEBHOOK_ALLOW_USER_URLS", "true");
    expect(await checkUserWebhookUrl("kein link")).toBe("WEBHOOK_URL_INVALID");
    expect(await checkUserWebhookUrl("ftp://93.184.216.34/x")).toBe("WEBHOOK_URL_INVALID");
    expect(await checkUserWebhookUrl(`https://93.184.216.34/${"a".repeat(2100)}`)).toBe("WEBHOOK_URL_INVALID");
    expect(await checkUserWebhookUrl("http://192.168.1.10:8123/api/webhook/x")).toBe("WEBHOOK_URL_NOT_ALLOWED");
    expect(await checkUserWebhookUrl("http://homeassistant:8123/x")).toBe("WEBHOOK_URL_NOT_ALLOWED");
    expect(await checkUserWebhookUrl("https://93.184.216.34/x")).toBeNull();
    vi.stubEnv("WEBHOOK_ALLOW_PRIVATE_URLS", "true");
    expect(await checkUserWebhookUrl("http://192.168.1.10:8123/api/webhook/x")).toBeNull();
  });
});
