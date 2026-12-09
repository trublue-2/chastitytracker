import crypto from "crypto";
import { appBaseUrl } from "@/lib/mail";
import { pinnedFetch } from "@/lib/vision/pinnedFetch";
import { resolveTarget } from "@/lib/vision/urlGuard";
import { isPortalInstance } from "@/lib/portalInstance";
import { messageCategory } from "@/lib/messageCategories";
import { levelDelivers, toNotifyLevel, type MessagePriority, type NotifyLevel, type VALID_TYPES } from "@/lib/constants";
import type { TransientMessageKey } from "@/lib/notify";
import type { MessageBodyKey } from "@/lib/messageService";
import type { ServiceErrorCode } from "@/lib/serviceErrorCodes";

/**
 * Webhooks (Issue #121) — ein vierter Weg neben Mail, Push und Telegram, gedacht für Home Assistant
 * und ähnliche Automationen. Kein Kanal im Sinn der Stufen-Logik (`deliveryChannels.ts`): ein
 * Webhook erreicht keinen Menschen, er zählt deshalb nie als „zugestellt" für den Frist-Rückfall.
 *
 * Zwei Quellen, beide nur, wo der BETREIBER sie freischaltet (Dokumentation: `docs/webhook.md`):
 *
 * - **Instanz-Adresse** (`WEBHOOK_URL`, `WEBHOOK_LEVEL`): jede Meldung an jeden Nutzer der Instanz.
 *   Steht in der `.env`, also darf sie ins eigene Netz zeigen.
 * - **Adresse je Nutzer** (`User.webhookUrl`, `User.notifyWebhook`): nur mit
 *   `WEBHOOK_ALLOW_USER_URLS=true`. Diese Adresse trägt ein NUTZER ein — auf einer Portal-Instanz
 *   ein fremder Mensch in einem Container, der im selben Docker-Netz wie Portal und andere Instanzen
 *   hängt. Deshalb ist sie dort aus (das Portal setzt den Schalter nie), und interne Ziele bleiben
 *   auch bei eingeschaltetem Schalter gesperrt, bis `WEBHOOK_ALLOW_PRIVATE_URLS=true` sie freigibt
 *   (`urlGuard.ts`, beim Speichern UND bei jedem Versand, DNS-gepinnt).
 *
 * `WEBHOOK_SECRET` signiert jede Anfrage beider Quellen (HMAC-SHA256 über `<Zeitstempel>.<Body>`).
 */

/** Darf ein Nutzer eine eigene Adresse eintragen? Auf einer Portal-Instanz NIE, auch wenn der
 *  Schalter dort je gesetzt würde: die Absage hängt nicht daran, dass das Portal ihn weglässt. */
export function userWebhooksEnabled(): boolean {
  return process.env.WEBHOOK_ALLOW_USER_URLS === "true" && !isPortalInstance();
}

function userWebhookPrivateAllowed(): boolean {
  return process.env.WEBHOOK_ALLOW_PRIVATE_URLS === "true";
}

/** Vorgabe-Stufe einer Webhook-Adresse — die Instanz-Adresse ohne `WEBHOOK_LEVEL` und jede neue
 *  Adresse eines Nutzers. „Nur Wichtiges", weil eine Automation selten jede Gewichtsmeldung braucht. */
const WEBHOOK_DEFAULT_LEVEL: NotifyLevel = "important";

export function toWebhookLevel(v: unknown): NotifyLevel {
  return toNotifyLevel(v, WEBHOOK_DEFAULT_LEVEL);
}

/** Obergrenze einer gespeicherten Adresse — eine URL, kein Dokument. */
const WEBHOOK_URL_MAX_LENGTH = 2048;

/** Wie lange ein Empfänger antworten darf. Kurz, weil der Versand auf jeden Kanal wartet
 *  (`deliverToChannels`) und die Poller ihre Fälle nacheinander abarbeiten: ein toter Empfänger im
 *  LAN hielte sonst jede Meldung auf. Ein Webhook zählt nie als zugestellt, er braucht das volle
 *  Fenster der anderen Kanäle nicht. */
const WEBHOOK_TIMEOUT_MS = 5_000;

/** Was ein Empfänger an Feldern braucht — Teil der geladenen Empfänger-Zeile (`NOTIFY_RECIPIENT_SELECT`). */
export interface WebhookRecipient {
  username: string;
  webhookUrl: string | null;
  notifyWebhook: string;
}

/**
 * Was eine Meldung über sich selbst sagt, damit eine Automation sie filtern kann.
 *
 * `event` ist der STABILE Teil: Empfänger lösen darauf aus. Er steht in {@link MESSAGE_EVENT} von
 * Hand, nicht aus dem Schlüssel abgeleitet — die Schlüssel benennen TEXTVARIANTEN (mit/ohne Code,
 * mit/ohne Begründung), und eine Automation will „Kontroll-Erinnerung", nicht deren Wortlaut.
 */
export interface WebhookEvent {
  event: string;
  category: string;
  priority: MessagePriority;
}

/**
 * Meldungstext → Ereignisname. Als `Record` über ALLE Schlüssel getypt: ein neuer Meldungstext
 * kompiliert erst, wenn hier entschieden ist, unter welchem Ereignis er läuft. Ein bestehender Name
 * wird nie umbenannt — er steht in fremden Automationen (`docs/webhook.md` führt die Liste).
 *
 * `null` = die Meldung geht NUR in den Posteingang (`recordSystemMessage`), nie über Mail, Push oder
 * Telegram — dann auch nicht an einen Webhook. Wer eine davon später verschickt, gibt ihr hier
 * einen Namen.
 */
export const MESSAGE_EVENT: Record<MessageBodyKey | TransientMessageKey, string | null> = {
  penaltyMessage: "penalty_assigned",
  penaltyMessageNoReason: "penalty_assigned",
  penaltyTaskMessage: "penalty_task_assigned",
  penaltyTaskDurationMessage: "penalty_task_assigned",
  penaltyReportedDoneMessage: "penalty_reported_done",

  offenseDetectedMessage: null,
  offenseDetectedMessageTitled: null,
  offenseDismissedMessage: null,
  wrongDeviceMessage: null,
  offenseStatementMessage: "offense_statement",

  inspectionRequestedMessage: "inspection_requested",
  inspectionConfirmedMessage: "inspection_confirmed",
  inspectionRejectedMessage: "inspection_rejected",
  inspectionResolvedWithdrawnMessage: "inspection_withdrawn",
  inspectionExtendedMessage: "inspection_extended",
  inspectionJokerUsedMessageKeyholder: "inspection_joker_used",
  inspectionJokerUsedReasonMessageKeyholder: "inspection_joker_used",
  inspectionReminderMessage: "inspection_reminder",
  inspectionReminderMessageNoCode: "inspection_reminder",
  inspectionAutoRemovedMessageSub: "inspection_auto_removed",
  inspectionAutoRemovedMessageSubNoCode: "inspection_auto_removed",
  inspectionAutoRemovedMessageSubWear: "inspection_auto_removed",
  inspectionAutoRemovedMessageSubWearNoCode: "inspection_auto_removed",
  inspectionAutoRemovedMessageKeyholder: "inspection_auto_removed",
  inspectionAutoRemovedMessageKeyholderNoCode: "inspection_auto_removed",
  inspectionAutoRemovedMessageKeyholderWear: "inspection_auto_removed",
  inspectionAutoRemovedMessageKeyholderWearNoCode: "inspection_auto_removed",

  releasedNowMessage: "lock_released",
  lockRequestBody: "lock_requested",
  lockPeriodSetBody: "lock_period_set",
  lockRequestChangedMessage: "lock_request_changed",
  lockPeriodChangedMessage: "lock_period_changed",
  lockPeriodChangedMessageIndefinite: "lock_period_changed",
  lockRequestWithdrawnMessage: "lock_request_withdrawn",
  lockPeriodWithdrawnMessage: "lock_period_withdrawn",
  lockboxCodeSameMessageKeyholder: "lockbox_code_same",
  lockboxCodeUncertainMessageKeyholder: "lockbox_code_uncertain",
  healthHoldStartedMessage: "health_hold_started",
  healthHoldEndedMessage: "health_hold_ended",

  orgasmAnweisungIntro: "orgasm_instruction",
  orgasmGelegenheitIntro: "orgasm_opportunity",
  orgasmWithdrawnMessage: "orgasm_withdrawn",

  taskAssignedMessage: "task_assigned",
  taskAssignedDurationMessage: "task_assigned",
  taskChangedMessage: "task_changed",
  taskChangedDurationMessage: "task_changed",
  taskWithdrawnMessage: "task_withdrawn",
  taskAwaitingMessage: "task_awaiting_proof",
  taskProofReminderMessage: "task_proof_reminder",
  taskDoneMessage: "task_done",
  taskDoneMessageKeyholder: "task_done",
  taskFailedMessage: "task_failed",
  taskFailedMessageKeyholder: "task_failed",
  taskReviewMessageKeyholder: "task_review",
  taskProofLateMessageKeyholder: "task_proof_late",
  taskProofAcceptedMessage: "task_proof_accepted",
  taskProofRejectedMessage: "task_proof_rejected",

  weightTargetReachedMessageKeyholder: "weight_target_reached",
  weightTargetLostMessageKeyholder: "weight_target_lost",
  weightReleaseSetMessage: "weight_release_set",
  weightReleaseWithdrawnMessage: "weight_release_withdrawn",
  weightReleaseOpenedMessageKeyholder: "weight_release_opened",
  weightReminderMessage: "weight_reminder",
};

/** Kategorie der Meldungen OHNE Posteingangs-Zeile — die Kategorien-Tabelle kennt sie nicht. Als
 *  `Record` getypt, damit ein neuer flüchtiger Schlüssel hier eine Entscheidung erzwingt. */
const TRANSIENT_CATEGORY: Record<TransientMessageKey, string> = {
  weightReminderMessage: "weight",
};

/** Das Ereignis einer Meldung, die über einen Meldungstext läuft (`notifyUser` und die Dienste);
 *  `undefined` für eine reine Posteingangs-Meldung. */
export function messageWebhookEvent(key: MessageBodyKey | TransientMessageKey, priority: MessagePriority): WebhookEvent | undefined {
  const event = MESSAGE_EVENT[key];
  if (!event) return undefined;
  const category = Object.hasOwn(TRANSIENT_CATEGORY, key)
    ? TRANSIENT_CATEGORY[key as TransientMessageKey]
    : messageCategory(key);
  return { event, category, priority };
}

/** Ereignisname je Eintragsart — englisch, weil die Arten im Bestand deutsch heissen und ein
 *  Ereignisname eine Schnittstelle ist. */
const ENTRY_EVENT: Record<(typeof VALID_TYPES)[number], string> = {
  VERSCHLUSS: "entry_lock",
  OEFFNEN: "entry_unlock",
  PRUEFUNG: "entry_inspection",
  ORGASMUS: "entry_orgasm",
  WEAR_BEGIN: "entry_wear_begin",
  WEAR_END: "entry_wear_end",
};

/** Das Ereignis der Meldung über einen neuen Eintrag (an die Keyholder, `entryNotify.ts`). */
export function entryWebhookEvent(type: string, priority: MessagePriority): WebhookEvent {
  const event = Object.hasOwn(ENTRY_EVENT, type) ? ENTRY_EVENT[type as keyof typeof ENTRY_EVENT] : "entry";
  return { event, category: "entry", priority };
}

interface WebhookTarget {
  url: string;
  /** Darf die Adresse intern sein? Die Instanz-Adresse stammt vom Betreiber, die eines Nutzers nicht. */
  allowPrivate: boolean;
}

/** Die eigene Adresse eines Nutzers als Ziel — eine Stelle für die Netz-Regel, geteilt von Versand und Test. */
function userTarget(url: string): WebhookTarget {
  return { url, allowPrivate: userWebhookPrivateAllowed() };
}

/** An welche Adressen geht eine Meldung dieser Dringlichkeit an diesen Empfänger? Ohne Netz, ohne Wurf. */
export function webhookTargets(recipient: WebhookRecipient, priority: MessagePriority): WebhookTarget[] {
  const targets: WebhookTarget[] = [];
  const instanceUrl = process.env.WEBHOOK_URL?.trim();
  if (instanceUrl && levelDelivers(toWebhookLevel(process.env.WEBHOOK_LEVEL), priority)) {
    targets.push({ url: instanceUrl, allowPrivate: true });
  }
  if (recipient.webhookUrl && userWebhooksEnabled() && levelDelivers(toWebhookLevel(recipient.notifyWebhook), priority)) {
    targets.push(userTarget(recipient.webhookUrl));
  }
  return targets;
}

/** Der Inhalt, den der Versand mitgibt — Titel und Text wie auf den anderen Kanälen. */
interface WebhookContent {
  title: string;
  body: string;
  /** Relativ wie überall im Versand; die Basis kommt hier davor. */
  url?: string;
}

/** Der JSON-Body einer Anfrage. Exportiert für den Test und die Doku-Beispiele. */
export function webhookPayload(recipient: Pick<WebhookRecipient, "username">, ev: WebhookEvent, content: WebhookContent, now = new Date()) {
  return {
    event: ev.event,
    category: ev.category,
    priority: ev.priority,
    user: recipient.username,
    title: content.title,
    body: content.body,
    url: content.url ? `${appBaseUrl()}${content.url}` : null,
    sentAt: now.toISOString(),
  };
}

/** Die Signatur-Header, falls `WEBHOOK_SECRET` gesetzt ist. Exportiert für den Test. */
export function webhookSignatureHeaders(body: string, secret: string | undefined, now = new Date()): Record<string, string> {
  if (!secret) return {};
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const signature = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return { "X-Webhook-Timestamp": timestamp, "X-Webhook-Signature": `sha256=${signature}` };
}

/**
 * Schickt EINEN Body an EINE Adresse. Wirft bei Fehler und bei einer Antwort ausserhalb 2xx — der
 * Aufrufer (`guarded` in `notify.ts`) fängt und loggt. Die Adresse selbst kommt nie ins Log: bei
 * Home Assistant IST sie das Geheimnis.
 */
export async function postWebhook(target: WebhookTarget, body: string): Promise<void> {
  const res = await pinnedFetch(target.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...webhookSignatureHeaders(body, process.env.WEBHOOK_SECRET) },
    body,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  }, target.allowPrivate);
  if (!res.ok) throw new Error(`webhook answered ${res.status}`);
}

/** Ein Testaufruf an die eigene Adresse eines Nutzers — Ereignis `test`. Liefert nur Erfolg oder
 *  Misserfolg zurück, nie den Status oder die Antwort des Empfängers: sonst wäre der Knopf ein
 *  Werkzeug, fremde Dienste abzutasten. */
export async function testUserWebhook(recipient: WebhookRecipient, content: WebhookContent): Promise<boolean> {
  if (!recipient.webhookUrl || !userWebhooksEnabled()) return false;
  const body = JSON.stringify(webhookPayload(recipient, { event: "test", category: "system", priority: "info" }, content));
  try {
    await postWebhook(userTarget(recipient.webhookUrl), body);
    return true;
  } catch {
    return false;
  }
}

/**
 * Prüft eine Adresse, die ein Nutzer speichern will: null = in Ordnung, sonst der Fehler-Code.
 * Löst den Namen auf — dieselbe Regel, die der Versand bei JEDER Anfrage erneut anwendet.
 */
export async function checkUserWebhookUrl(raw: string): Promise<ServiceErrorCode | null> {
  if (!userWebhooksEnabled()) return "WEBHOOK_DISABLED";
  if (raw.length > WEBHOOK_URL_MAX_LENGTH) return "WEBHOOK_URL_INVALID";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "WEBHOOK_URL_INVALID";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "WEBHOOK_URL_INVALID";
  return (await resolveTarget(raw, userWebhookPrivateAllowed())) ? null : "WEBHOOK_URL_NOT_ALLOWED";
}
