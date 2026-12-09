import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { boxCouplingEnabled, heimdallEnabled, lockmeboxEnabled } from "@/lib/constants";
import { boxIsLive, boxReportsFreshlyLocked, hasLockmebox, toBoxKind } from "@/lib/boxStatus";
import { clampBoltTime, PENDING_LOCK_FILTER, PENDING_OPEN_FILTER } from "@/lib/lockPending";
import type { BoxKind } from "@/lib/boxStatus";
import { getLatestKgEntry } from "@/lib/queries";
import { applyEntryFulfilment, applyEntryAftermath } from "@/lib/entryFulfilment";
import { structuredLog } from "@/lib/serverLog";
import { markBoxPhotoDue } from "@/lib/boxPhotoDueService";
import { isHealthHoldActive } from "@/lib/healthHold";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * **Der Riegel entscheidet, nicht der Eintrag** (docs/riegel-konzept.md).
 *
 * Bei einem Träger mit `User.lockRequiresBolt` ist ein VERSCHLUSS-Eintrag erst der AUFRUF, die Box
 * zu schliessen. Er steht sofort in der Tabelle, gilt aber nicht (`boltConfirmedAt: null`, siehe
 * `lockPending.ts`); erst die Meldung „Riegel zu" VOLLZIEHT ihn — und zwar hier, an einer Stelle
 * für alle fünf Auslöser (Box-Ereignis, Box-Status, Sofort-Fälle beim Anlegen, das Abschalten des
 * Schalters durch die Keyholderin).
 *
 * Der Vollzug ist genau das, was auf dem gewöhnlichen Pfad beim Anlegen passiert — nur später:
 * Startzeit setzen, Anforderungen abhaken, Reinigungs-Kontrolle planen, Keyholder melden.
 */

/**
 * Wartet ein neuer Verschluss dieses Trägers auf den Riegel?
 *
 * Vier Gründe, aus denen er es NICHT tut — und jeder ist einer, in dem nie eine Meldung käme:
 *
 * 1. **Kein Heimdall / keine Box** — es gibt nichts, was den Riegel melden könnte. Der Eintrag
 *    hinge für immer.
 * 2. **Der Schalter ist aus** (Vorgabe) — Bestandsverhalten.
 * 3. **`keyInBox: false`** (Reise) — der Träger behält den Schlüssel, die Box bekommt bewusst gar
 *    kein Kommando (`boxCommandForEntry`). Auf einen Riegel zu warten, der nie zufährt, hiesse den
 *    Verschluss zu verweigern.
 * 4. **Die Box meldet den Riegel JETZT SCHON zu** — und meldet sich frisch. Dann ist der Übergang
 *    bereits vollzogen; ohne diesen Ausstieg käme nie ein neues Ereignis und der Aufruf bliebe
 *    hängen, obwohl alles stimmt.
 *
 * Der `tx`-Client wird durchgereicht, weil die Entscheidung in derselben Transaktion fällt wie das
 * Anlegen des Eintrags (TOCTOU — dieselbe Regel wie bei den Entry-Guards).
 */
export async function lockAwaitsBolt(
  tx: Db,
  userId: string,
  keyInBox: boolean | null,
  now: Date,
): Promise<boolean> {
  if (!boxCouplingEnabled()) return false;
  if (keyInBox === false) return false;
  const boxes = await tx.boxStatus.findMany({ where: { userId }, select: { kind: true, reportedLocked: true, lastSyncAt: true } });
  if (boxes.length === 0) return false;
  // Bei der LockMeBox immer, ohne Schalter (Entscheid 25.09.2026): sie tut ohnehin nur etwas, wenn
  // sich jemand an ihr verbindet — der Tracker soll erst umschalten, wenn sie „Riegel zu" gemeldet hat.
  if (!hasLockmebox(boxes)) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { lockRequiresBolt: true } });
    if (!user?.lockRequiresBolt) return false;
  }
  // Frische zählt: eine Box, die seit Stunden schweigt, meldet ihren Riegel „zu" aus einer Zeit vor
  // dem Öffnen — das wäre keine Bestätigung, sondern ein alter Stand.
  //
  // **Und bewusst NICHT über `boxIsPhysicallyLocked`**, obwohl das sonst überall die eine Fassung
  // der Riegel-Frage ist: es fällt bei einer Zeile ohne IST-Meldung auf das SOLL zurück, und das
  // SOLL ist die ABSICHT — genau das, was diese Regel gerade nicht mehr glauben will. Der Spiegel
  // hinkt ausserdem hinter dem Öffnen her (siehe `boxSollLocked`), eine Box könnte also unmittelbar
  // nach einer Reinigungsöffnung noch „soll zu" tragen; der Aufruf gälte dann sofort als vollzogen,
  // ohne dass je ein Riegel zufiel. Hier zählt allein eine ausdrückliche IST-Meldung.
  if (boxReportsFreshlyLocked(boxes, now.getTime())) return false;
  return true;
}

/**
 * Wartet eine neue Öffnung dieses Trägers auf den Riegel? Das Spiegelbild von {@link lockAwaitsBolt},
 * aber NUR bei der LockMeBox (Entscheid 25.09.2026): bei Heimdall gilt die Öffnung weiter sofort.
 *
 * Kein Warten, wenn
 * - die Öffnung eine Sperrzeit bricht (`brokeLockPeriod`): dann bekommt die Box gar kein Kommando
 *   (`boxCommandForEntry`), es käme nie eine Meldung — der Eintrag dokumentiert den Bruch sofort;
 * - der Schlüssel laut laufendem Verschluss nicht in der Box liegt (Reise, `keyInBox: false`);
 * - die Box sich gerade frisch als offen gemeldet hat: dann ist die Öffnung schon vollzogen.
 */
export async function openAwaitsBolt(
  tx: Db,
  userId: string,
  keyInBox: boolean | null,
  brokeLockPeriod: boolean,
  now: Date,
): Promise<boolean> {
  if (!lockmeboxEnabled() || brokeLockPeriod || keyInBox === false) return false;
  const boxes = await tx.boxStatus.findMany({
    where: { userId, kind: "lockmebox" satisfies BoxKind },
    select: { reportedLocked: true, lastSyncAt: true },
  });
  if (boxes.length === 0) return false;
  return !boxes.some((b) => b.reportedLocked === false && boxIsLive(b.lastSyncAt, now.getTime()));
}

/**
 * Darf der Träger eine laufende Sperrzeit NICHT durch eine eigene Öffnung brechen? So ist es, wenn
 * der Schlüssel in einer gekoppelten Box liegt (`keyInBox !== false`), LockMeBox wie Heimdall — auch
 * mit Grund „Notfall"; nur ein Gesundheits-Halt deckt die Öffnung. Hintergrund und Ausnahmen:
 * docs/lockmebox.md, „Ablauf" Punkt 2 (Heimdall: docs/heimdall-box.md). `boxes` darf vorab geladen
 * übergeben werden.
 *
 * Meldet die Box den Riegel OFFEN, ist sie wirklich aufgegangen (Heimdall-Failsafe, Notfall-Passwort
 * der LockMeBox), und der Träger hat den Schlüssel: dann bleibt die Öffnung eintragbar und wird als
 * Bruch gebucht — eine Sperre hier liesse den Tracker „verschlossen" zeigen, was nicht stimmt.
 */
export async function boxForbidsBreakingOpen(
  db: Db, userId: string, keyInBox: boolean | null, boxes?: BreakGuardBox[],
): Promise<boolean> {
  if (!boxCouplingEnabled() || keyInBox === false) return false;
  const rows = boxes ?? await db.boxStatus.findMany({ where: { userId }, select: { kind: true, reportedLocked: true } });
  // Eine Zeile zählt nur, wenn ihre Kopplung auf dieser Instanz an ist — sonst erreicht sie kein Befehl.
  const coupled = rows.filter((b) => (toBoxKind(b.kind) === "lockmebox" ? lockmeboxEnabled() : heimdallEnabled()));
  if (coupled.length === 0 || coupled.some((b) => b.reportedLocked === false)) return false;
  return !(await isHealthHoldActive(userId, db));
}

/** Was {@link boxForbidsBreakingOpen} von einer Box wissen muss. */
export type BreakGuardBox = { kind: string; reportedLocked: boolean | null };

/**
 * Der Schalter der Keyholderin — und der Grund, warum er durch einen Dienst geht statt durch ein
 * rohes `update`: **das Abschalten vollzieht einen wartenden Aufruf sofort.**
 *
 * Ohne das bliebe der Verschluss für immer schwebend, denn den Riegel erwartet danach niemand mehr.
 * Und genau darin liegt der zweite Zweck des Schalters: er ist der NOTAUSGANG bei defekter Box —
 * der einzige bedienbare Weg, einen Aufruf zu vollziehen, wenn die Meldung nie kommt.
 *
 * **Bei einer LockMeBox ohne Wirkung** (`false` zurück, nichts geschrieben, nichts vollzogen): der Riegel
 * gilt dort immer (`lockAwaitsBolt`), und ein Abschalten, das einen wartenden Aufruf OHNE Riegel
 * vollzöge, widerspräche genau dieser Regel. Ein Wert, den niemand liest, bliebe ausserdem als Falle
 * stehen, falls der Träger später nur noch eine Heimdall-Box führt. Den Ausweg bei toter LockMeBox hat
 * der Träger: er nimmt den Aufruf zurück. `true` = der Schalter wurde gesetzt.
 */
export async function setLockRequiresBolt(userId: string, enabled: boolean): Promise<boolean> {
  const boxes = await prisma.boxStatus.findMany({ where: { userId }, select: { kind: true } });
  if (hasLockmebox(boxes)) return false;
  await prisma.user.update({ where: { id: userId }, data: { lockRequiresBolt: enabled } });
  if (!enabled) await commitPendingLock(userId, new Date());
  return true;
}

type PendingFilter = typeof PENDING_LOCK_FILTER | typeof PENDING_OPEN_FILTER;

/** Der wartende Aufruf — in der Transaktion für Guards, die ihn im selben Lesefenster brauchen, und
 *  ausserhalb als Vorab-Absage des Vollzugs. Die Sichten fragen `pendingLockCallAt`/`pendingOpenCallAt`. */
const findPendingCall = (tx: Db, userId: string, filter: PendingFilter) =>
  tx.entry.findFirst({ where: { userId, ...filter }, select: { id: true } });
export const findPendingLockTx = (tx: Db, userId: string) => findPendingCall(tx, userId, PENDING_LOCK_FILTER);
export const findPendingOpenTx = (tx: Db, userId: string) => findPendingCall(tx, userId, PENDING_OPEN_FILTER);

/**
 * Das Gerüst BEIDER Vollzüge (Verschluss und Öffnung): den jüngsten wartenden Aufruf finden, die
 * gemeldete Zeit klemmen und `apply` die Arbeit der jeweiligen Richtung in derselben Transaktion tun
 * lassen. `null` = es gab keinen Aufruf (oder `apply` hat ihn verworfen).
 *
 * `at` ist der gemeldete Riegel-Zeitpunkt, wird aber auf `[createdAt, jetzt]` GEKLEMMT: eine
 * falsch gestellte Box-Uhr darf weder in die Zukunft datieren noch hinter den Aufruf zurück —
 * sonst rettete sie eine verpasste Frist oder erzeugte eine, die es nicht gab.
 *
 * Die Vorab-Prüfung läuft AUSSERHALB der Transaktion, und das ist keine Mikro-Optimierung: der
 * häufigste Aufrufer ist der Box-Status-Sync, und „Riegel zu" ist dessen DAUERZUSTAND — ohne diesen
 * Ausstieg öffnete jede Box bei jedem Sync eine Schreib-Transaktion, um nichts zu finden, und
 * serialisierte dabei (`connection_limit=1`) alles andere. Die Abfrage in der Transaktion bleibt
 * als die massgebliche stehen; der Vorablauf ist nur die Absage.
 */
async function commitPendingCall<R>(
  userId: string,
  at: Date,
  filter: PendingFilter,
  apply: (tx: Prisma.TransactionClient, pending: { id: string }, effectiveAt: Date) => Promise<R | null>,
): Promise<R | null> {
  const now = new Date();
  if (!(await findPendingCall(prisma, userId, filter))) return null;
  return prisma.$transaction(async (tx) => {
    const pending = await tx.entry.findFirst({
      where: { userId, ...filter },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true },
    });
    if (!pending) return null;
    return apply(tx, pending, clampBoltTime(at, pending.createdAt, now));
  });
}

/**
 * Vollzieht den offenen Verschluss-Aufruf eines Trägers. `false` = es gab keinen.
 *
 * Die Nacharbeiten laufen NACH dem Commit und fire-and-forget, genau wie auf dem Anlege-Pfad: eine
 * gescheiterte Meldung darf den vollzogenen Verschluss nicht mitreissen.
 */
export async function commitPendingLock(userId: string, at: Date): Promise<boolean> {
  const result = await commitPendingCall(userId, at, PENDING_LOCK_FILTER, async (tx, pending, effectiveAt) => {
    // VOR dem Update lesen: danach wäre dieser Eintrag selbst der jüngste KG-Eintrag. Dieselbe
    // Frage wie beim Anlegen — schliesst der Verschluss eine Reinigungspause ab?
    const previous = await getLatestKgEntry(userId, tx);
    const endsCleaningPause = previous?.type === "OEFFNEN" && previous.oeffnenGrund === "REINIGUNG";

    const entry = await tx.entry.update({
      where: { id: pending.id },
      data: { startTime: effectiveAt, boltConfirmedAt: effectiveAt },
    });

    // Was dieser Verschluss abhakt — Verschluss-Anforderung, Sperrzeit, Orgasmus-Fenster. Erst
    // JETZT, das ist der Kern der Regel: eine Anforderung ist mit dem Riegel erfüllt, nicht mit dem
    // Aufruf. `at = effectiveAt` ist Stichtag der Auswahl UND Erfüllungs-Zeitstempel, wie auf dem
    // Sub-Pfad (siehe `entryFulfilment.ts`).
    const requiredDeviceIds = await applyEntryFulfilment(
      tx, entry, { verification: null, targetWhere: null }, effectiveAt,
    );

    return { entry, requiredDeviceIds, endsCleaningPause, effectiveAt };
  });

  if (!result) return false;
  const { entry, requiredDeviceIds, endsCleaningPause, effectiveAt } = result;

  // Die Meldung an die Keyholder geht ERST JETZT raus — beim Aufruf wäre sie eine Behauptung
  // gewesen, die der Träger noch gar nicht eingelöst hat.
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
  await applyEntryAftermath(entry, {
    requiredDeviceIds,
    endsCleaningPause,
    notify: {
      actorUserId: userId,
      userId,
      username: user?.username ?? "User",
      type: "VERSCHLUSS",
      startTime: effectiveAt,
      note: entry.note,
      imageUrl: entry.imageUrl,
      keyInBoxDeclared: entry.keyInBox,
      deviceId: entry.deviceId,
      // VERSCHLUSS liest keine Auswahlliste (die gibt es für Öffnungsgründe und Orgasmus-Arten).
      reasonConfig: null,
    },
  });

  structuredLog("lockCommit", "bolt confirmed", { entryId: entry.id, at: effectiveAt.toISOString() });
  return true;
}

/**
 * Vollzieht die offene Öffnung eines Trägers (LockMeBox) — das Gegenstück zu
 * {@link commitPendingLock}, mit denselben Nacharbeiten, die der Anlege-Pfad sonst sofort erledigt.
 * `false` = es gab keine.
 */
export async function commitPendingOpen(userId: string, at: Date): Promise<boolean> {
  const result = await commitPendingCall(userId, at, PENDING_OPEN_FILTER, async (tx, pending, effectiveAt) => {
    // VOR dem Update lesen: danach wäre die Öffnung selbst der jüngste KG-Eintrag.
    const lock = await getLatestKgEntry(userId, tx);
    // Überholt: inzwischen ist der Träger schon offen (die Keyholderin hat geöffnet). Vollzöge man
    // die wartende Öffnung jetzt, stünden zwei Öffnungen hintereinander — sie hat sich erledigt.
    if (lock?.type !== "VERSCHLUSS") {
      await tx.entry.delete({ where: { id: pending.id } });
      return null;
    }
    const entry = await tx.entry.update({
      where: { id: pending.id },
      data: { startTime: effectiveAt, openAwaitsBolt: false },
    });
    const requiredDeviceIds = await applyEntryFulfilment(
      tx, entry, { verification: null, targetWhere: null }, effectiveAt,
    );
    return { entry, requiredDeviceIds, effectiveAt, lockStartTime: lock.startTime };
  });

  if (!result) return false;
  const { entry, requiredDeviceIds, effectiveAt, lockStartTime } = result;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, oeffnenGruendeConfig: true, orgasmusArtenConfig: true },
  });
  await applyEntryAftermath(entry, {
    requiredDeviceIds,
    endsCleaningPause: false,
    notify: {
      actorUserId: userId,
      userId,
      username: user?.username ?? "User",
      type: "OEFFNEN",
      startTime: effectiveAt,
      // Eine Öffnung, die eine Sperrzeit bricht, schwebt nie (`openAwaitsBolt`).
      withdrawnLockPeriod: false,
      oeffnenGrund: entry.oeffnenGrund,
      note: entry.note,
      imageUrl: entry.imageUrl,
      lockStartTime,
      deviceId: entry.deviceId,
      reasonConfig: user,
    },
  });

  structuredLog("lockCommit", "open confirmed", { entryId: entry.id, at: effectiveAt.toISOString() });
  return true;
}

/**
 * Die Vollzüge für die BOX-Eingänge: der Vollzug ist dort eine Nacharbeit, und die Box muss ihre
 * Antwort in JEDEM Fall bekommen — scheitert der Sync, zieht sie ihr Kommando nie ab. Der Fehler wird
 * deshalb geschluckt und protokolliert.
 *
 * Als eigene Funktionen, weil sonst jede Ingest-Route denselben try/catch samt Begründung trägt —
 * und die nächste ihn abschriebe.
 */
async function commitSafely(commit: (userId: string, at: Date) => Promise<boolean>, userId: string, at: Date, source: string): Promise<void> {
  try {
    await commit(userId, at);
  } catch (e) {
    console.error(`[${source}] ${commit.name} failed`, (e as Error).message);
  }
}
export const commitPendingLockSafe = (userId: string, at: Date, source: string) => commitSafely(commitPendingLock, userId, at, source);
export const commitPendingOpenSafe = (userId: string, at: Date, source: string) => commitSafely(commitPendingOpen, userId, at, source);

/**
 * Die Box hat „Riegel zu" gemeldet — der EINE Einstieg der drei Box-Eingänge (Heimdall-Ereignis,
 * Heimdall-Status, LockMeBox-BLE): erst einen wartenden Verschluss vollziehen, dann das Box-Foto des
 * laufenden Verschlusses fällig stellen. Die Reihenfolge ist Absicht: ein eben vollzogener
 * Verschluss ist erst danach der laufende. Beide Schritte schlucken ihre Fehler, weil die Box ihre
 * Antwort in JEDEM Fall bekommen muss.
 */
export async function boxReportedLockedSafe(userId: string, at: Date, source: string): Promise<void> {
  await commitPendingLockSafe(userId, at, source);
  await markBoxPhotoDue(userId);
}
