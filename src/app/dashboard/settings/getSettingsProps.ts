import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getControllableSubs } from "@/lib/keyholder";
import { getRecipientChannels } from "@/lib/notificationPrefs";
import { telegramLinkAvailable } from "@/lib/telegram";
import { hasPushTarget } from "@/lib/push";
import { mailReaches, mailConfigured } from "@/lib/mail";
import { androidAppPageUrl, boxCouplingEnabled, firmwareSwapEnabled, isValidStartPage, lockmeboxEnabled, toNotifyLevel, type NotifyLevel } from "@/lib/constants";
import { toBoxKind, type BoxKind } from "@/lib/boxStatus";
import type { WeightSettingsProps } from "./WeightSettings";
import type { UnitSystem } from "@/lib/weight";
import { journalSettingsOf } from "@/lib/journalService";
import type { JournalSettingsProps } from "./JournalSettings";
import pkg from "@/../package.json";
import type { FeedbackSetup } from "@/lib/feedback";
import { feedbackSetup } from "@/lib/feedbackSetup";
import { publicIdentity } from "@/lib/census";
import { isPortalInstance } from "@/lib/portalInstance";
import { toWebhookLevel, userWebhooksEnabled } from "@/lib/webhook";
import type { WebhookSettingsProps } from "./WebhookSettings";

export interface SettingsFormProps {
  username: string;
  email: string | null;
  /** The account's stored language (User.locale) — the single source of truth the language control
   *  displays and writes, so /dashboard/settings and /admin/settings always show the same value. */
  locale: string;
  timezone: string;
  startPage: string;
  /** Nur Keyholder/Admins (= haben das blaue Portal): steuert die Startseiten-Wahl. */
  showStartPage: boolean;
  /** Subs, die als konkrete Startseite (Detailseite) wählbar sind — leer für normale Subs. */
  controlledSubs: { id: string; username: string }[];
  /** Globaler Admin — steuert die "Benutzerverwaltung"-Startseiten-Option (admin-only Seite). */
  isAdmin: boolean;
  hideOwnTracker: boolean;
  /** Wie laut Mail sein darf. Gilt für ALLE Meldungen an diese Person, auch die über ihre Träger;
   *  die Zeile im Posteingang entsteht unabhängig davon. Ein unbekannter Spaltenwert ist hier schon
   *  auf `all` normalisiert (`toNotifyLevel`) — die Anzeige muss nicht damit rechnen. */
  notifyMail: NotifyLevel;
  /** Dieselbe Stufe für Push. */
  notifyPush: NotifyLevel;
  /** Dieselbe Stufe für Telegram — wirkt nur mit verknüpftem Chat. */
  notifyTelegram: NotifyLevel;
  /** Ist auf dieser Instanz überhaupt ein Telegram-Bot eingerichtet (Token + Bot-Name)? */
  telegramConfigured: boolean;
  /** Hat dieser Nutzer seinen Telegram-Chat verknüpft? */
  telegramLinked: boolean;
  /** Erreicht Mail diesen Nutzer — Adresse hinterlegt UND Instanz versendet (`mailReaches`, dieselbe
   *  Regel wie der Frist-Rückfall)? Für die Warnung „kein Kanal trägt". */
  mailReachable: boolean;
  /** Die Adresse ist wegen wiederholter Rückläufer für den Versand gesperrt (`emailBounce`). */
  mailBlocked: boolean;
  /** Ist irgendein Push-Ziel registriert (App oder Browser, auf irgendeinem Gerät)? Ohne Ziel liefert
   *  der Push-Schalter nichts. Für dieselbe Warnung. */
  pushReachable: boolean;
  /** Versendet DIESE INSTANZ überhaupt Mails (SMTP hinterlegt)? Nur zur Begründung: `mailReachable`
   *  entscheidet, dieser Wert sagt WARUM nicht — eine fehlende Adresse behebt der Nutzer selbst, ein
   *  fehlendes SMTP nicht. */
  mailConfigured: boolean;
  /** Die eigene Webhook-Adresse samt Stufe — null, wenn die Instanz keine Nutzer-Adressen erlaubt
   *  (`WEBHOOK_ALLOW_USER_URLS`); dann fehlt die Zeile ganz. */
  webhook: WebhookSettingsProps | null;
  version: string;
  buildDate?: string;
  feedback: FeedbackSetup;
  /** Öffentliche Instanz-Kennung und Image-Herkunft (Issue #15) — nur für Admins, zum Abschreiben in
   *  ein GitHub-Issue. */
  census: Awaited<ReturnType<typeof publicIdentity>> | null;
  /** Download-Seite der Android-App — nur auf Portal-Instanzen: die App nimmt nur deren Domains an. */
  androidAppUrl: string | null;
  /** Gewichtstracking — `null`, wenn die Keyholderin es für diesen Sub nicht freigeschaltet hat.
   *  Der Abschnitt erscheint dann gar nicht. */
  weight: WeightSettingsProps | null;
  /** Tagebuch-Einstellungen — `null` ohne eigenen Tracker: dann gibt es kein Tagebuch. */
  journal: JournalSettingsProps | null;
  /** Die Schlüsselbox: `null` = der Abschnitt erscheint nicht (keine Box-Kopplung, oder weder eine
   *  Box noch die LockMeBox zum Koppeln). Sonst die EINE Box des Trägers (`boxPairing.ts`) — dann
   *  bietet er „Box entfernen" an —, oder `paired: null`: dann das Koppeln einer LockMeBox. Ob DIESES
   *  Gerät Bluetooth kann, entscheidet erst der Browser. */
  box: {
    paired: { boxId: string; name: string; kind: BoxKind } | null;
    /** Lässt sich eine LockMeBox hier auf Heimdall umstellen (`firmwareSwapEnabled`)? Unabhängig von
     *  `paired`: der Wechsel löst die Kopplung, sein Ablauf muss danach weiter sichtbar bleiben. */
    firmwareSwap: boolean;
  } | null;
}

/**
 * Lädt die persönlichen Einstellungen des eingeloggten Users für das SettingsForm — single source,
 * damit die grüne (/dashboard/settings) und die blaue (/admin/settings) Ansicht IDENTISCH sind.
 * Die Startseiten-Wahl ist nur für Keyholder/Admins relevant (nur sie haben eine Übersicht).
 */
export async function getSettingsProps(): Promise<SettingsFormProps> {
  const session = await auth();
  const userId = session?.user?.id;

  let username = session?.user?.name ?? "";
  let email: string | null = null;
  let locale = "de";
  let timezone = "Europe/Zurich";
  let startPage = "auto";
  let hideOwnTracker = false;
  let weight: WeightSettingsProps | null = null;
  let journal: JournalSettingsProps | null = null;
  // Vorgabe wie in der Spalte: alles zustellen, bis der Nutzer es leiser stellt.
  let notifyMail: NotifyLevel = "all";
  let notifyPush: NotifyLevel = "all";
  let notifyTelegram: NotifyLevel = "all";
  let telegramLinked = false;
  let mailReachable = false;
  let mailBlocked = false;
  let pushReachable = false;
  let webhook: WebhookSettingsProps | null = null;

  if (userId) {
    const [dbUser, reminderPref, pushTarget, journalSettings] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          username: true, email: true, emailBlockedAt: true, locale: true, timezone: true, startPage: true, hideOwnTracker: true,
          telegramChatId: true, notifyMail: true, notifyPush: true, notifyTelegram: true,
          webhookUrl: true, notifyWebhook: true,
          weightTrackingEnabled: true, unitSystem: true, heightCm: true,
          targetWeightKg: true, targetWeightKeyholderKg: true,
        },
      }),
      getRecipientChannels(userId, "WEIGHT_REMINDER"),
      hasPushTarget(userId),
      // Parallel statt danach; ohne eigenen Tracker wird es unten verworfen.
      journalSettingsOf(userId),
    ]);
    pushReachable = pushTarget;
    if (dbUser) {
      // Drei unabhängige Stufen: Mail, Push und Telegram je einzeln laut/leise/aus. Normalisiert
      // beim LESEN aus der Datenbank — ein Alt-/Fremdwert gilt als „alles", wie beim Versand.
      notifyMail = toNotifyLevel(dbUser.notifyMail);
      notifyPush = toNotifyLevel(dbUser.notifyPush);
      notifyTelegram = toNotifyLevel(dbUser.notifyTelegram);
      username = dbUser.username;
      email = dbUser.email ?? null;
      mailBlocked = dbUser.emailBlockedAt != null;
      mailReachable = mailReaches(email, mailBlocked);
      locale = dbUser.locale;
      timezone = dbUser.timezone;
      startPage = dbUser.startPage;
      hideOwnTracker = dbUser.hideOwnTracker;
      if (!hideOwnTracker) journal = journalSettings;
      telegramLinked = !!dbUser.telegramChatId;
      if (userWebhooksEnabled()) {
        webhook = { url: dbUser.webhookUrl, level: toWebhookLevel(dbUser.notifyWebhook) };
      }
      if (dbUser.weightTrackingEnabled) {
        weight = {
          unitSystem: dbUser.unitSystem as UnitSystem,
          heightCm: dbUser.heightCm,
          targetWeightKg: dbUser.targetWeightKg,
          keyholderTargetKg: dbUser.targetWeightKeyholderKg,
          // Drei unabhängige Kanal-Schalter, wie beim Posteingang. Telegram nur bei verknüpftem Chat.
          reminderMail: reminderPref.mail,
          reminderPush: reminderPref.push,
          reminderTelegram: reminderPref.telegram,
          telegramLinked,
        };
      }
    }
  }

  const isAdmin = session?.user?.role === "admin";
  const showStartPage =
    isAdmin || !!(session?.user as { controlsSubs?: boolean } | undefined)?.controlsSubs;
  // Nur wenn die Startseiten-Wahl sichtbar ist: die als Startseite wählbaren Subs laden.
  const controlledSubs =
    showStartPage && userId ? await getControllableSubs(userId, session?.user?.role) : [];
  // Eine gespeicherte Sub-ID, die nicht (mehr) wählbar ist (Sub entfernt/entzogen), würde im Select als
  // leerer Wert erscheinen → für die Anzeige auf "auto" zurückfallen (Landing tut das zur Laufzeit ohnehin).
  const startPageDisplay =
    isValidStartPage(startPage) || controlledSubs.some((s) => s.id === startPage) ? startPage : "auto";

  const identity = await publicIdentity();
  return {
    username,
    email,
    locale,
    timezone,
    startPage: startPageDisplay,
    showStartPage,
    controlledSubs,
    isAdmin,
    hideOwnTracker,
    notifyMail,
    notifyPush,
    notifyTelegram,
    telegramConfigured: telegramLinkAvailable(),
    telegramLinked,
    mailReachable,
    mailBlocked,
    pushReachable,
    mailConfigured: mailConfigured(),
    webhook,
    version: pkg.version,
    buildDate: process.env.BUILD_DATE ?? undefined,
    feedback: await feedbackSetup(),
    census: isAdmin ? identity : null,
    androidAppUrl: isPortalInstance() ? androidAppPageUrl(locale, identity.publicId) : null,
    weight,
    journal,
    box: boxCouplingEnabled() && userId ? await boxSettings(userId) : null,
  };
}

async function boxSettings(userId: string): Promise<SettingsFormProps["box"]> {
  const box = await prisma.boxStatus.findFirst({ where: { userId }, select: { boxId: true, name: true, kind: true } });
  const firmwareSwap = firmwareSwapEnabled();
  if (box) return { paired: { boxId: box.boxId, name: box.name, kind: toBoxKind(box.kind) }, firmwareSwap };
  return lockmeboxEnabled() ? { paired: null, firmwareSwap } : null;
}
