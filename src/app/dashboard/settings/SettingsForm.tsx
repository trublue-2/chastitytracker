"use client";

import { useCallback, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useSignOut } from "@/app/hooks/useSignOut";
import { useTranslations } from "next-intl";
import { User } from "lucide-react";
import Section from "@/app/components/Section";
import Input from "@/app/components/Input";
import Select from "@/app/components/Select";
import Button from "@/app/components/Button";
import FormError from "@/app/components/FormError";
import FormSuccess from "@/app/components/FormSuccess";
import ExpandRow from "@/app/components/ExpandRow";
import Toggle from "@/app/components/Toggle";
import SettingLabel from "@/app/components/SettingLabel";
import PasskeyManager from "@/app/components/PasskeyManager";
import FeedbackButton from "@/app/components/FeedbackButton";
import { useLocaleSwitcher } from "@/app/hooks/useLocaleSwitcher";
import { LOCALES_LONG, levelCarries, type NotifyChannel, type NotifyLevel } from "@/lib/constants";
import { TIMEZONE_OPTIONS } from "@/lib/timezones";
import { useApiError } from "@/app/hooks/useApiError";
import { useNotifyLevel } from "@/app/hooks/useNotifyLevel";
import { usePushDevice } from "@/app/hooks/usePushDevice";
import PasswordChangeConfirm from "@/app/components/PasswordChangeConfirm";
import JournalSettings from "./JournalSettings";
import WeightSettings from "./WeightSettings";
import LockmeboxConnect from "@/app/components/LockmeboxConnect";
import BoxRemoveButton from "./BoxRemoveButton";
import BoxFirmwareSwap from "./BoxFirmwareSwap";
import TelegramSettings from "./TelegramSettings";
import WebhookSettings from "./WebhookSettings";
import PushAllowRow from "./PushAllowRow";
import AndroidAppRow from "./AndroidAppRow";
import AppLockRow from "./AppLockRow";
import ConfirmDialog from "@/app/components/ConfirmDialog";
import type { SettingsFormProps } from "./getSettingsProps";
import { formColCls } from "@/app/components/inputStyles";

export default function SettingsForm({ username, email, locale, timezone, startPage, showStartPage, controlledSubs, isAdmin, hideOwnTracker, notifyMail, notifyPush, notifyTelegram, telegramConfigured, telegramLinked, mailReachable, mailBlocked, pushReachable, mailConfigured, webhook, version, buildDate, feedback, census, androidAppUrl, weight, journal, box, instanceSections }: SettingsFormProps & {
  /** Abschnitte, die der INSTANZ gehören statt der Person — heute die Foto-Prüfung. Nur die
   *  Admin-Seite reicht sie herein; im Träger-Bereich bleibt die Maske rein persönlich. Innerhalb
   *  des `<main>`, damit sie in derselben Spalte und Landmarke stehen wie der Rest. */
  instanceSections?: React.ReactNode;
}) {
  const t = useTranslations("settings");
  const tj = useTranslations("journal");
  const tBox = useTranslations("lockmebox");
  const tBoxStatus = useTranslations("boxStatus");
  const tc = useTranslations("common");
  const ta = useTranslations("admin");
  const tm = useTranslations("messages");
  // Wer Subs führt, bekommt auch Meldungen über sie — davon spricht der Hinweis nur dann.
  const hasSubs = controlledSubs.length > 0;
  const { requestSignOut, signOutDialog } = useSignOut();
  const apiError = useApiError();
  const switchLocale = useLocaleSwitcher();
  const router = useRouter();

  // Kennungs-Stamm für die Verknüpfung „gesperrtes Feld → sein Grund" (`aria-describedby`).
  const reasonId = useId();

  const [expanded, setExpanded] = useState<string | null>(null);
  function toggle(section: string) {
    setExpanded((prev) => (prev === section ? null : section));
  }

  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  /**
   * Der ZWEITE Weg zu demselben Strafbuch-Eintrag.
   *
   * `/api/settings/password` ruft dieselbe `recordAdminPasswordChange` wie der Admin-Bereich, und
   * die schreibt, wenn das ZIEL ein Admin-Konto ist — hier also, sobald die Keyholderin ihr eigenes
   * Passwort ändert. Die Zeilen landen in fremden Akten, nicht in ihrer eigenen. Ohne Hinweis und
   * Rückfrage passierte das an dieser Stelle still, während der Admin-Bereich für exakt denselben
   * Vorgang beides zeigt. Text und Vorbehalt kommen aus dem `admin`-Namensraum — es ist dieselbe
   * Aussage, und eine zweite Fassung liefe irgendwann auseinander.
   */
  const passwordMayBeRecorded = isAdmin;
  const [pwConfirm, setPwConfirm] = useState(false);

  function handlePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    if (next !== confirm) { setPwError(t("passwordMismatch")); return; }
    if (passwordMayBeRecorded) { setPwConfirm(true); return; }
    void submitPassword();
  }

  async function submitPassword() {
    setPwError(null);
    setPwSaving(true);
    const res = await fetch("/api/settings/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: next }),
    });
    setPwSaving(false);
    if (res.ok) {
      setPwSuccess(true);
      setNext(""); setConfirm("");
    } else {
      const data = await res.json();
      setPwError(apiError(data.error));
    }
  }

  const [emailValue, setEmailValue] = useState(email ?? "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailError(null);
    setEmailSaving(true);
    const res = await fetch("/api/settings/email", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailValue }),
    });
    setEmailSaving(false);
    if (res.ok) {
      setEmailSuccess(true);
      // Die Warnung „kein Kanal trägt" hängt an der Adresse — frisch vom Server lesen.
      router.refresh();
    } else {
      const data = await res.json();
      setEmailError(apiError(data.error));
    }
  }

  const [tzValue, setTzValue] = useState(timezone);
  const [tzSuccess, setTzSuccess] = useState(false);
  const [tzError, setTzError] = useState<string | null>(null);
  const [tzSaving, setTzSaving] = useState(false);

  async function handleTimezone(value: string) {
    setTzValue(value);
    setTzSuccess(false);
    setTzError(null);
    setTzSaving(true);
    try {
      const res = await fetch("/api/settings/timezone", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: value }),
      });
      if (res.ok) {
        setTzSuccess(true);
      } else {
        const data = await res.json();
        setTzError(apiError(data.error));
      }
    } catch {
      setTzError(tc("error"));
    } finally {
      setTzSaving(false);
    }
  }

  const [startPageValue, setStartPageValue] = useState(startPage);
  const [startPageSuccess, setStartPageSuccess] = useState(false);
  const [startPageError, setStartPageError] = useState<string | null>(null);
  const [startPageSaving, setStartPageSaving] = useState(false);

  async function handleStartPage(value: string) {
    setStartPageValue(value);
    setStartPageSuccess(false);
    setStartPageError(null);
    setStartPageSaving(true);
    try {
      const res = await fetch("/api/settings/start-page", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startPage: value }),
      });
      if (res.ok) {
        setStartPageSuccess(true);
      } else {
        const data = await res.json();
        setStartPageError(apiError(data.error));
      }
    } catch {
      setStartPageError(tc("error"));
    } finally {
      setStartPageSaving(false);
    }
  }

  const [hideOwnValue, setHideOwnValue] = useState(hideOwnTracker);
  // Einschalten fragt nach: ein Tipp auf die breite Zeile genügte, und die Folge (Meine Sicht weg)
  // zeigt sich erst später im Keyholder-Bereich — zu spät, um sie dem Tipp zuzuordnen. Ausschalten nicht.
  const [confirmingHideOwn, setConfirmingHideOwn] = useState(false);
  const [hideOwnError, setHideOwnError] = useState<string | null>(null);

  // Eine STUFE je Kanal statt eines Schalters je Ereignis: „Alles", „Nur Wichtiges", „Aus". Die
  // Verbindung des Telegram-Chats lebt zwar im Telegram-Abschnitt, wird aber HIER gehalten — nur so
  // kennt die Seite alle drei Kanäle live und kann warnen, wenn keiner mehr trägt.
  const [levels, setLevels] = useState<Record<NotifyChannel, NotifyLevel>>({
    mail: notifyMail,
    push: notifyPush,
    telegram: notifyTelegram,
  });
  const [telegramLinkedValue, setTelegramLinkedValue] = useState(telegramLinked);
  // Die gespeicherte Webhook-Adresse — hier gehalten wie die Telegram-Verbindung, weil die Kopfzeile
  // der Zeile sie braucht; das Eingabefeld und die Stufe hält `WebhookSettings` selbst.
  const [webhookUrl, setWebhookUrl] = useState(webhook?.url ?? null);
  const [messageNotifyError, setMessageNotifyError] = useState<string | null>(null);

  // Optimistik, selektives Schreiben und Fehler-Behandlung stecken im geteilten Hook.
  const applyLevel = useCallback(
    (channel: NotifyChannel, level: NotifyLevel) => setLevels((prev) => ({ ...prev, [channel]: level })),
    [],
  );
  const setLevel = useNotifyLevel(applyLevel, setMessageNotifyError);

  // Die Push-Anmeldung DIESES Geräts. Gehalten HIER und nicht in der Zeile, weil die Push-Stufe
  // denselben Zustand braucht (siehe `pushCanSend`).
  const pushDevice = usePushDevice();

  const levelOptions = [
    { value: "all", label: t("notifyLevelAll") },
    { value: "important", label: t("notifyLevelImportant") },
    { value: "off", label: t("notifyLevelOff") },
  ];

  // Kann dieser Kanal überhaupt zustellen? Mail nach derselben Regel wie der Frist-Rückfall
  // (`mailReaches`: Adresse UND SMTP der Instanz), Telegram mit Bot und verbundenem Chat, Push mit
  // irgendeinem angemeldeten Gerät. `pushDevice.enabled` steht VOR dem Urteil des Servers: wer
  // eben erlaubt hat, soll seine Stufe sofort stellen können statt erst nach dem `router.refresh()`.
  const pushCanSend = pushReachable || pushDevice.enabled;
  const telegramCanSend = telegramConfigured && telegramLinkedValue;

  // Die Stufen-Zeilen, in DERSELBEN Reihenfolge wie die Verbindungen darüber — sonst muss der Leser
  // zwischen zwei Listen suchen, die dasselbe Trio anders sortieren.
  //
  // NUR `reason`, kein zweites `canSend`: der Grund IST die Aussage „trägt nicht", und zwei Felder,
  // die einander nie widersprechen dürfen, widersprechen sich irgendwann. Ein tragender Kanal bleibt
  // dabei still — die Adresse stünde sonst zweimal auf derselben Seite (oben an „E-Mail ändern") —,
  // und ein ausgegrautes Feld hat damit zwingend seine Begründung, statt eine Sackgasse zu sein.
  // Telegram fehlt ganz, wenn die Instanz keinen Bot führt.
  const channelRows: { channel: NotifyChannel; label: string; reason: string | null }[] = [
    {
      channel: "mail",
      label: t("channelMail"),
      // Reihenfolge der Gründe ist nicht beliebig: versendet die INSTANZ nicht, hilft auch eine
      // Adresse nicht weiter — dann wäre „keine Adresse hinterlegt" eine Aufforderung ins Leere.
      // Erst wenn Mail grundsätzlich geht, ist die fehlende Adresse der Grund und behebbar.
      reason: mailReachable ? null : mailBlocked ? t("notifyStatusMailBlocked") : mailConfigured ? t("notifyStatusMailNone") : t("notifyStatusMailNoSmtp"),
    },
    ...(telegramConfigured
      ? [{
          channel: "telegram" as const,
          label: t("channelTelegram"),
          reason: telegramCanSend ? null : t("notifyStatusTelegramOff"),
        }]
      : []),
    {
      channel: "push",
      label: t("channelPush"),
      reason: pushCanSend ? null : t("notifyStatusPushNoDevice"),
    },
  ];

  // „Kein Kanal trägt": ein Kanal zählt nur, wenn seine Stufe nicht „Aus" ist UND er zustellen kann.
  // Über dieselbe Liste gerechnet, aus der die Zeilen entstehen — ein Kanal, den die Instanz nicht
  // führt, steht dort gar nicht und kann so auch nicht versehentlich mitzählen.
  const noExternalChannel = !channelRows.some((r) => !r.reason && levelCarries(levels[r.channel]));

  const startPageOptions = [
    { value: "auto", label: t("startPageAuto") },
    { value: "overview", label: t("startPageOverview") },
    // Benutzerverwaltung als Startseite nur für globale Admins — die Seite ist admin-only.
    ...(isAdmin ? [{ value: "users", label: t("startPageUsers") }] : []),
    // Direkt auf die Detailseite eines bestimmten Subs landen.
    ...controlledSubs.map((s) => ({ value: s.id, label: t("startPageSub", { name: s.username }) })),
    // "Eigener Tracker" entfällt bei "kein eigener Tracker" — dieser Nutzer hat keinen grünen Bereich.
    ...(hideOwnValue ? [] : [{ value: "dashboard", label: t("startPageDashboard") }]),
  ];

  async function handleHideOwn(checked: boolean) {
    setHideOwnValue(checked);
    setHideOwnError(null);
    try {
      const res = await fetch("/api/settings/hide-own-tracker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hideOwnTracker: checked }),
      });
      if (!res.ok) {
        setHideOwnValue(!checked); // Rollback bei Fehler
        const data = await res.json();
        setHideOwnError(apiError(data.error));
      } else {
        // "Eigener Tracker" als Startseite ergibt ohne grünen Bereich keinen Sinn und verschwindet aus
        // dem Select → gespeicherte Präferenz auf "auto" zurücksetzen, damit kein optionsloser Wert bleibt.
        if (checked && startPageValue === "dashboard") await handleStartPage("auto");
        // Nav (Meine Sicht) + Routing lesen hideOwnTracker frisch server-seitig → sofort wirksam machen.
        router.refresh();
      }
    } catch {
      setHideOwnValue(!checked);
      setHideOwnError(tc("error"));
    }
  }

  // `formColCls`: dieselbe Maske trägt `/dashboard/settings` UND `/admin/settings`. Im
  // Träger-Bereich ist die Verengung wirkungslos (die Spalte hat schon das Lesemass), im
  // Keyholder-Bereich, der auf `wideColCls` steht, greift sie. Eine geteilte Komponente kann sich
  // nicht darauf verlassen, in welcher Spalte sie landet.
  return (
    <main className={`${formColCls} flex-1 py-6 flex flex-col gap-4`}>
      {/* Ebene 1 dieser Seite, bewusst UNSICHTBAR: die Maske hatte bisher gar keine Überschrift,
          ihre Abschnitte begannen also auf Ebene 2 und die Gliederung hatte keine Wurzel — wer per
          Überschriften springt, erfuhr nicht, auf welchem Bildschirm er gelandet ist. Sichtbar
          gehört sie nicht her: der Entwurf lässt die Maske mit dem Konto beginnen, nicht mit einem
          Etikett. Die Maske trägt `/dashboard/settings` UND `/admin/settings` — deshalb ein
          neutraler Titel, der für beide stimmt. */}
      <h1 className="sr-only">{t("title")}</h1>

      {/* Avatar / User Info */}
      <div className="flex flex-col items-center gap-2 pt-4 pb-2">
        <div className="w-16 h-16 rounded-full bg-surface-raised border border-border flex items-center justify-center">
          <User size={28} className="text-foreground-faint" />
        </div>
        <p className="text-sm font-semibold text-foreground">{username}</p>
        {email && <p className="text-xs text-foreground-faint">{email}</p>}
      </div>

      {/* Account section — ohne Kasten: die Rubrik und die Haarlinien zwischen den Zeilen
          gliedern schon. Der Rahmen darum trennte die Liste von nichts. */}
      <Section title={t("account")}>
        <div className="divide-y divide-border-subtle">

          {/* Password change */}
          <ExpandRow
            label={t("changePassword")}
            open={expanded === "password"}
            onToggle={() => toggle("password")}
          >
            {pwSuccess ? (
              <p className="text-sm text-ok-text bg-ok-bg border border-ok-border rounded-xl px-4 py-3">{t("passwordChanged")}</p>
            ) : (
              <form onSubmit={handlePassword} className="flex flex-col gap-4">
                <Input
                  label={t("newPassword")}
                  type="password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <Input
                  label={t("confirmPassword")}
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  autoComplete="new-password"
                  hint={passwordMayBeRecorded ? ta("passwordChangeOffenseHint") : undefined}
                />
                <FormError message={pwError} />
                <Button type="submit" variant="primary" fullWidth loading={pwSaving}>
                  {t("saveBtn")}
                </Button>
              </form>
            )}
          </ExpandRow>

          {/* Email change */}
          <ExpandRow
            label={t("changeEmail")}
            subtitle={mailBlocked ? t("notifyStatusMailBlocked") : email ?? t("notifyStatusMailNone")}
            open={expanded === "email"}
            onToggle={() => toggle("email")}
          >
            {mailBlocked && !emailSuccess && (
              <p className="text-sm text-warn-text bg-warn-bg border border-warn-border rounded-xl px-4 py-3 mb-4">{t("emailBlockedNotice")}</p>
            )}
            {emailSuccess ? (
              <p className="text-sm text-ok-text bg-ok-bg border border-ok-border rounded-xl px-4 py-3">{t("emailSaved")}</p>
            ) : (
              <form onSubmit={handleEmail} className="flex flex-col gap-4">
                <Input
                  label={t("emailLabel")}
                  type="email"
                  value={emailValue}
                  onChange={(e) => setEmailValue(e.target.value)}
                  placeholder="name@example.com"
                />
                <FormError message={emailError} />
                <Button type="submit" variant="primary" fullWidth loading={emailSaving}>
                  {tc("save")}
                </Button>
              </form>
            )}
          </ExpandRow>

          {/* Der Telegram-Chat — die VERBINDUNG des Kanals, nicht seine Lautstärke. Steht bei den
              beiden anderen Verbindungen (Adresse, Gerät) und nur, wenn die Instanz einen Bot
              führt. Verbinden/Entkoppeln ist Selbstbedienung des Nutzers (kein Keyholder-Feld). */}
          {telegramConfigured && (
            <ExpandRow
              label={t("telegramConnectRow")}
              subtitle={telegramLinkedValue ? t("notifyStatusTelegramOn") : t("notifyStatusTelegramOff")}
              open={expanded === "telegram"}
              onToggle={() => toggle("telegram")}
            >
              <TelegramSettings
                linked={telegramLinkedValue}
                onLinkedChange={setTelegramLinkedValue}
              />
            </ExpandRow>
          )}

          {/* Die Push-Anmeldung DIESES Geräts — dritte und letzte Verbindung. Stand bis v6.2.3 unten
              im APP-Abschnitt und hiess „Push-Benachrichtigungen": zwei Bildschirme entfernt von der
              Push-Stufe und von ihr nicht zu unterscheiden. */}
          <PushAllowRow device={pushDevice} />

          {androidAppUrl && <AndroidAppRow url={androidAppUrl} />}

          {/* Wie laut jeder Kanal sein darf. Die Meldung selbst wird immer in den Posteingang
              geschrieben — die Stufe bestimmt nur, was zusätzlich zugestellt wird, und eine Frist
              erreicht den Nutzer notfalls über jeden eingerichteten Kanal. */}
          <div className="px-5 py-3 flex flex-col gap-3">
            {/* Zwei Fassungen: die Meldungen über Subs betreffen nur, wer welche hat. Was die Stufen
                auseinanderhält, steht hinter dem ⓘ — die Einteilung lebt in `messageCategories.ts`
                und war in der Oberfläche nirgends nachzulesen. */}
            <SettingLabel
              label={tm("notifyLabel")}
              description={tm(hasSubs ? "notifyHintKeyholder" : "notifyHint")}
              infoLabel={tm("notifyLevelsInfoLabel")}
              info={
                <span className="flex flex-col gap-1">
                  <span>{tm("notifyLevelsAll")}</span>
                  <span>{tm(hasSubs ? "notifyLevelsImportantKeyholder" : "notifyLevelsImportant")}</span>
                  <span>{tm("notifyLevelsOff")}</span>
                </span>
              }
            />
            <div className="flex flex-col gap-3">
              {channelRows.map((row) => (
                <div key={row.channel} className="flex items-center justify-between gap-3">
                  <div className="flex flex-col">
                    {/* Auch die Beschriftung wird leiser, wenn der Kanal nicht kann — sonst liest die
                        Zeile sich als „bedienbar, nur gerade grau". Bewusst OHNE `SettingLabel`: dessen
                        Label ist `font-medium` und stünde damit so schwer da wie die Rubrik
                        „Benachrichtigungen" eine Zeile höher, unter der diese drei hängen. */}
                    <span className={`text-sm ${row.reason ? "text-foreground-faint" : "text-foreground"}`}>
                      {row.label}
                    </span>
                    {row.reason && (
                      <span id={`${reasonId}-${row.channel}`} className="text-xs text-foreground-faint">
                        {row.reason}
                      </span>
                    )}
                  </div>
                  <Select
                    className="w-44"
                    // Die Beschriftung steht als eigene Zeile daneben, nicht als `label` am Feld —
                    // ohne diesen Namen kündigt der Screenreader drei Auswahlfelder an, die alle
                    // „Alles" heissen und keines sagt, für welchen Kanal es gilt.
                    aria-label={row.label}
                    // Echtes `disabled`, nicht `aria-disabled` (`busyDimCls`): jene Bauform gilt einem
                    // Element, das WÄHREND der Bedienung kurz sperrt und dabei den Fokus verlöre. Hier
                    // steht der Zustand schon beim Rendern fest, und ein Feld, das nichts bewirken
                    // kann, gehört auch aus der Tab-Reihenfolge heraus. Die gespeicherte Stufe bleibt
                    // liegen: wer den Kanal später einrichtet, hat seine Einstellung wieder.
                    disabled={!!row.reason}
                    // Die Begründung steht nur OPTISCH daneben — ohne diese Verknüpfung erfährt ein
                    // Screenreader beim gesperrten Feld nicht, warum es gesperrt ist.
                    aria-describedby={row.reason ? `${reasonId}-${row.channel}` : undefined}
                    value={levels[row.channel]}
                    onChange={(e) => setLevel(row.channel, e.target.value as NotifyLevel, levels[row.channel])}
                    options={levelOptions}
                  />
                </div>
              ))}
            </div>
            <FormError message={messageNotifyError} />
            {/* Warnung, wenn KEIN Kanal mehr aktiv ist — dieselbe Warn-Card wie eine Fehlerzeile
                (FormError blendet sich bei leerer Meldung selbst aus). */}
            <FormError message={noExternalChannel ? tm("allChannelsOffWarning") : null} />
          </div>

          {/* Die eigene Webhook-Adresse — nach den Stufen und nicht bei den drei Verbindungen oben:
              sie erreicht keinen Menschen, sondern eine Automation, und zählt deshalb weder für die
              Warnung „kein Kanal trägt" noch für den Frist-Rückfall. Nur, wenn die Instanz
              Nutzer-Adressen erlaubt. */}
          {webhook && (
            <ExpandRow
              label={t("webhookRow")}
              subtitle={webhookUrl ? t("webhookStatusOn") : t("webhookStatusOff")}
              open={expanded === "webhook"}
              onToggle={() => toggle("webhook")}
            >
              <WebhookSettings
                savedUrl={webhookUrl}
                onSavedChange={setWebhookUrl}
                initialLevel={webhook.level}
                levelOptions={levelOptions}
              />
            </ExpandRow>
          )}

          {/* HIER stand die Design-Einstellung: hell/dunkel je Bereich und der Farbton der App.
              Beides ist entfallen, nicht verschoben. Die Farbwelt ist ab v6 keine Vorliebe mehr,
              sondern eine Ansage — dunkel, und der Ton sagt, ob verschlossen ist. Eine Einstellung
              daneben hiesse, man könne die Aussage abschalten. */}

          {/* Language */}
          <ExpandRow
            label={t("language")}
            open={expanded === "language"}
            onToggle={() => toggle("language")}
          >
            <Select
              value={locale}
              onChange={(e) => switchLocale(e.target.value)}
              options={LOCALES_LONG}
            />
          </ExpandRow>

          {/* Timezone */}
          <ExpandRow
            label={t("timezone")}
            open={expanded === "timezone"}
            onToggle={() => toggle("timezone")}
          >
            <Select
              value={tzValue}
              onChange={(e) => handleTimezone(e.target.value)}
              options={TIMEZONE_OPTIONS}
              disabled={tzSaving}
              hint={t("timezoneHint")}
            />
            <FormSuccess message={tzSuccess ? t("saved") : null} variant="inline" />
            <FormError message={tzError} />
          </ExpandRow>

          {/* Gewicht — nur wenn die Keyholderin es freigeschaltet hat */}
          {weight && (
            <ExpandRow
              label={t("weightSection")}
              open={expanded === "weight"}
              onToggle={() => toggle("weight")}
            >
              <WeightSettings {...weight} />
            </ExpandRow>
          )}

          {/* Tagebuch — nur mit eigenem Tracker (getSettingsProps setzt es sonst auf null) */}
          {journal && (
            <ExpandRow
              label={tj("settingsSection")}
              open={expanded === "journal"}
              onToggle={() => toggle("journal")}
            >
              <JournalSettings {...journal} />
            </ExpandRow>
          )}

          {/* Die Schlüsselbox — genau eine je Träger (boxPairing.ts). Gekoppelt: welche es ist, samt
              „Box entfernen" für den Wechsel. Sonst das einmalige Koppeln einer LockMeBox; verbunden
              wird im Alltag über die Box-Karte. Nicht für Konten ohne eigenen Tracker: eine Box
              verschliesst den eigenen Schlüssel. */}
          {box && !hideOwnValue && (
            <ExpandRow
              label={tBoxStatus("settingsRow")}
              open={expanded === "box"}
              onToggle={() => toggle("box")}
            >
              {box.paired ? (
                <>
                  <p className="text-sm font-medium text-foreground">{tBoxStatus("paired", { name: box.paired.name })}</p>
                  <p className="text-sm text-foreground-muted">
                    {box.paired.kind === "lockmebox" ? tBox("pairedHint") : tBoxStatus("pairedHintHeimdall")}
                  </p>
                  {/* Die Box jetzt fragen: Riegel, Akku, Firmware — und der Tracker lernt den Stand gleich mit. */}
                  {box.paired.kind === "lockmebox" && <LockmeboxConnect query />}
                  <BoxRemoveButton boxId={box.paired.boxId} />
                </>
              ) : (
                <>
                  <p className="text-sm text-foreground-muted">{tBox("settingsHint")}</p>
                  <LockmeboxConnect unsupportedHint />
                </>
              )}
              {/* Ausserhalb der Weiche oben: der Wechsel löst die Kopplung, und das nächste
                  Auffrischen der Seite (AutoRefresh) zeigt dann „keine Box". Hier bleibt der Ablauf
                  samt Setup-Link stehen, bis sich die Box als Heimdall-Box meldet. */}
              {box.firmwareSwap && <BoxFirmwareSwap boxId={box.paired?.kind === "lockmebox" ? box.paired.boxId : null} />}
            </ExpandRow>
          )}

          {/* Startseite nach Login — nur für Keyholder/Admins sinnvoll */}
          {showStartPage && (
            <ExpandRow
              label={t("startPage")}
              open={expanded === "startPage"}
              onToggle={() => toggle("startPage")}
            >
              <Select
                value={startPageValue}
                onChange={(e) => handleStartPage(e.target.value)}
                options={startPageOptions}
                disabled={startPageSaving}
                hint={hideOwnValue ? t("startPageHintNoTracker") : t("startPageHint")}
              />
              <FormSuccess message={startPageSuccess ? t("saved") : null} variant="inline" />
              <FormError message={startPageError} />
            </ExpandRow>
          )}

          {/* "Kein eigener Tracker" — für alle mit blauem Portal (Admins + reine Keyholder). Blendet die
              eigene Karte, "Meine Sicht" und den grünen Tracker aus (rein UI/Routing, keine Datenänderung). */}
          {showStartPage && (
            <div className="px-5 py-2">
              <Toggle
                label={t("hideOwnTracker")}
                description={t("hideOwnTrackerHint")}
                checked={hideOwnValue}
                onChange={(checked) => (checked ? setConfirmingHideOwn(true) : void handleHideOwn(false))}
              />
              <FormError message={hideOwnError} />
              <ConfirmDialog
                open={confirmingHideOwn}
                title={t("hideOwnTracker")}
                message={t("hideOwnTrackerConfirm")}
                confirmLabel={t("hideOwnTrackerConfirmButton")}
                onConfirm={() => { setConfirmingHideOwn(false); void handleHideOwn(true); }}
                onCancel={() => setConfirmingHideOwn(false)}
              />
            </div>
          )}

          {/* Feedback */}
          <FeedbackButton variant="menu" feedback={feedback} />

          {/* Sign out */}
          <button
            className="w-full flex items-center px-5 py-4 hover:bg-surface-raised transition text-left"
            onClick={requestSignOut}
          >
            <span className="text-sm text-warn font-medium">{t("signOut")}</span>
          </button>

        </div>
      </Section>

      {/* App section */}
      <Section title={t("app")}>
        <div className="divide-y divide-border-subtle">
          <AppLockRow />
          <PasskeyManager timezone={timezone} />
          <InfoRow label={t("version")} value={version} mono />
          <InfoRow label={t("buildDate")} value={buildDate ?? t("buildDateLocal")} />
          {census && <InfoRow label={t("imageOrigin")} value={census.image} mono />}
          {census?.publicId && <InfoRow label={t("censusId")} value={census.publicId} mono />}
        </div>
      </Section>

      {/* KEIN `danger` und vor dem Abruf schliessen — dieselbe Begründung wie im Admin-Bereich:
          das Passwort zu setzen ist erlaubt, gewarnt wird vor der Nebenwirkung, und die Fehlerzeile
          steht unmittelbar unter dem Feld. */}
      {instanceSections}

      <PasswordChangeConfirm
        open={pwConfirm}
        confirmLabel={t("saveBtn")}
        onConfirm={() => { setPwConfirm(false); void submitPassword(); }}
        onCancel={() => setPwConfirm(false)}
      />
      {signOutDialog}
    </main>
  );
}

/** Eine Auskunfts-Zeile der App-Sektion: Beschriftung links, Wert rechts. */
function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-4">
      <span className="text-sm text-foreground">{label}</span>
      <span className={`text-sm text-foreground-faint select-all ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}
