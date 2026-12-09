import { EntryActionFormShell } from "@/app/components/AdminActionFormShell";
import { actionSign } from "@/app/entries/actionSign";
import OeffnenForm from "../../OeffnenForm";
import type { LockPeriodState } from "@/app/entries/types";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getLatestKgEntry, getActiveLockPeriod, cleaningBlockReason } from "@/lib/queries";
import { bildersafeEnabled } from "@/lib/constants";
import { entryFormBase } from "@/lib/entryFormRoute";
import { nowDatetimeLocal, APP_TZ } from "@/lib/utils";
import { effectiveOeffnenGruende, resolveReasonList } from "@/lib/reasonsService";
import { cleaningUsedToday, nextCleaningWindow, parseCleaningWindows, CLEANING_USER_SELECT } from "@/lib/cleaningService";
import { boxHoldOutlook } from "@/lib/boxOpenOutlook";
import { boxForbidsBreakingOpen } from "@/lib/lockCommit";
import { getTasksBlocking } from "@/lib/taskIntervals";
import { structuredLog } from "@/lib/serverLog";

export default async function NewOeffnenPage() {
  // Diagnose, befristet: diese Seite braucht auf einer Instanz gelegentlich länger als die vier
  // Sekunden, nach denen das (+)-Blatt „Verbindung stockt" meldet — und das Zugriffslog hält nur
  // Anfragen fest, keine Antwortzeiten. Die Zahl existierte also nirgends. Sobald bekannt ist, WAS
  // hier dauert, gehört diese Messung wieder raus (oder in ein Werkzeug, das alle Seiten misst).
  const startedAt = Date.now();
  const session = await auth();
  const userId = session!.user.id;
  const tz = session!.user.timezone ?? APP_TZ;

  const latest = await getLatestKgEntry(userId);
  if (latest?.type !== "VERSCHLUSS") redirect("/dashboard");

  const now = new Date();
  // Tages-Zählung über `cleaningUsedToday` — dieselbe Kalendertag-Regel wie die
  // Strafbuch-Ableitung (buildStrafbuch), statt sie hier ein zweites Mal auszuformulieren.
  const [activeLockPeriod, user, cleaningToday, boxes, tasks] = await Promise.all([
    getActiveLockPeriod(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { ...CLEANING_USER_SELECT, oeffnenGruendeConfig: true } }),
    cleaningUsedToday(userId, now, tz),
    // Die Selbstauskunft der Box: ihre eigene Frist; `kind` für die Sperrbruch-Schranke unten.
    prisma.boxStatus.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { lockUntil: true, kind: true, reportedLocked: true } }),
    // Öffnen bricht jede Aufgabe ab, die den KG verschlossen verlangt — vorher warnen und
    // rückfragen. Steht MIT im Rundgang, nicht dahinter: die Abfrage braucht nur `userId` und `now`,
    // hing aber als fünfte Wartezeit hinten dran. Auf genau dieser Seite zählt das — sie ist die,
    // die dem (+)-Blatt zu langsam wurde.
    //
    // Eigene Zeit, weil das der einzige Schritt mit einem bekannten Mengen-Risiko ist: nennt auch
    // nur eine Aufgabe den KG, paart `evaluateTasks` dafür die ganze Trage-Historie. Gemessen wird
    // der ABSCHLUSS relativ zum Seitenanfang, nicht die Dauer allein — nebenläufig sagt „fertig nach
    // 6,2 s von 6,4 s" mehr über den Engpass als eine Einzeldauer.
    getTasksBlocking(userId, now, { kg: true }).then((warnings) => ({ warnings, doneMs: Date.now() - startedAt })),
  ]);
  const box = boxes[0] ?? null;
  // Dieselbe Regel wie die Ablehnung in `/api/entries`.
  const breakForbidden = await boxForbidsBreakingOpen(prisma, userId, latest.keyInBox, boxes);

  // Das Urteil fällt hier, nicht im Client: der Server kennt die Sub-Zeitzone und hat EINE Uhr.
  // Rechnete der Client mit `new Date()` nach, flackerte die Karte an der Fristgrenze zwischen
  // Server-Render und Hydration. `box.lockUntil` ist die Selbstauskunft der Box — nicht das
  // Sperrzeit-Ende, das sie erst beim nächsten Sync einfaltet.
  // EINE Quelle für beide Verbraucher: dieselben zwei Felder standen hier zweimal wörtlich, einmal
  // für die Box-Vorschau und einmal fürs Formular. Nullbar ist nur die Übergabe, nicht der Wert.
  const lockPeriodState: LockPeriodState = {
    endsAt: activeLockPeriod?.endsAt?.toISOString() ?? null,
    indefinite: !!activeLockPeriod && activeLockPeriod.endsAt === null,
  };

  const boxHold = boxHoldOutlook({
    lockPeriod: activeLockPeriod ? lockPeriodState : null,
    box: box ? { lockUntil: box.lockUntil?.toISOString() ?? null } : null,
    now,
  });
  const tf = await getTranslations("openForm");
  const grundOptions = resolveReasonList(effectiveOeffnenGruende(user?.oeffnenGruendeConfig), "opening", tf);

  // Nach dem letzten `await` und vor dem JSX — mehr als die Datenbeschaffung deckt die Zahl nicht ab,
  // und genau darum geht es. Ohne Kennung: welcher Träger geöffnet hat, steht ohnehin daneben.
  structuredLog("perf", "opening_render", { totalMs: Date.now() - startedAt, tasksDoneMs: tasks.doneMs });

  return (
    <EntryActionFormShell {...actionSign("OEFFNEN")} title={tf("title")}>
      <OeffnenForm
        codeRevealHref={bildersafeEnabled() && latest.codeImageUrl ? `${entryFormBase()}/bildersafe/anzeigen` : undefined}
        grundOptions={grundOptions}
        taskWarnings={tasks.warnings}
        tz={tz}
        nowDefault={nowDatetimeLocal(tz)}
        lockPeriod={lockPeriodState}
        cleaning={{
          maxMinutes: user?.cleaningMaxMinutes ?? 15,
          maxPerDay: user?.cleaningMaxPerDay ?? 0,
          usedToday: cleaningToday,
          // Das Urteil fällt der Server, aus derselben Regel wie die Durchsetzung. Der Client
          // bekommt den Grund, damit er ihn nennen kann — nicht die Zutaten, um ihn nachzurechnen.
          //
          // Ohne aktive Sperrzeit gibt es nichts zu brechen: Fenster und Sperr-Flag sind dann
          // bedeutungslos, und ein „ausserhalb des Reinigungsfensters" wäre eine Mahnung ohne
          // Gegenstand. Nur `userNotAllowed` gilt immer — dem Sub fehlt die Erlaubnis so oder so.
          cleaningBlock: activeLockPeriod
            ? cleaningBlockReason(
                { cleaningAllowed: user?.cleaningAllowed ?? false, cleaningWindows: user?.cleaningWindows, timezone: tz },
                [activeLockPeriod],
                now,
              )
            : (user?.cleaningAllowed ? null : "userNotAllowed"),
          nextWindow: nextCleaningWindow(user?.cleaningWindows, now, tz),
          windowsInactive: !activeLockPeriod && !!user?.cleaningAllowed && parseCleaningWindows(user?.cleaningWindows).length > 0,
        }}
        boxHold={boxHold}
        hasBox={!!box}
        breakForbidden={breakForbidden}
      />
    </EntryActionFormShell>
  );
}
