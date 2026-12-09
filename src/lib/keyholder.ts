import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { NOTIFY_RECIPIENT_SELECT, type NotifyRecipient } from "@/lib/notify";

/**
 * Keyholder relationships. A keyholder is any user with an AdminUserRelationship row
 * (adminId = keyholder, userId = sub) — the keyholder need NOT be a global admin.
 * This is read independently of USE_ADMIN_RELATIONSHIPS (that flag only scopes which users a
 * global admin sees). Self-control is impossible: actorId === subId is always rejected.
 */

/** True if `actorId` keyholds `subId` (relationship exists and it is not the same person). */
export async function isKeyholderOf(actorId: string, subId: string): Promise<boolean> {
  if (actorId === subId) return false;
  const rel = await prisma.adminUserRelationship.findUnique({
    where: { adminId_userId: { adminId: actorId, userId: subId } },
    select: { id: true },
  });
  return rel !== null;
}

/**
 * Darf `actorId` das geteilte Tagebuch von `subId` lesen (Issue #114)? DIE eine Regel dafür — API-
 * und Seiten-Guard, Reiter, Stimmungs-Block und MCP fragen alle hier.
 *
 * Nur die ZUGEORDNETE Keyholderin, bewusst OHNE Admin-Bypass: was ein Sub mit seiner Keyholderin
 * teilt, teilt er mit IHR, nicht mit dem Betreiber der Instanz. Pro Request memoisiert, weil Layout,
 * Seite und Statistik-Block dieselbe Frage im selben Render stellen.
 */
export const canReadJournal = cache((actorId: string, subId: string): Promise<boolean> => isKeyholderOf(actorId, subId));

/** May `actorId` (with `role`) view/edit/delete an entry owned by `ownerId`?
 *  Allowed for the owner, a global admin, or a keyholder of the owner (scoped admin).
 *  `elevated` = acting as a controller (admin/keyholder, NOT the owner) — callers use it to waive the
 *  sub-only anti-cheat time-direction limit, which must still bind the owner editing their own entry.
 *  Shared by the edit page (notFound) and the PATCH/DELETE routes (403) so the three never drift. */
export async function entryManageAccess(
  actorId: string | undefined,
  role: string | undefined,
  ownerId: string,
): Promise<{ allowed: boolean; elevated: boolean }> {
  if (!actorId) return { allowed: false, elevated: false };
  // Admin zuerst: ein globaler Admin bleibt auch beim EIGENEN Eintrag erhaben (bisheriges `!isAdmin`-
  // Verhalten). Erst danach der Eigentümer — ein Sub, der seinen eigenen Eintrag bearbeitet, unterliegt
  // weiterhin der Anti-Cheat-Zeitrichtung (elevated=false).
  if (role === "admin") return { allowed: true, elevated: true };
  if (actorId === ownerId) return { allowed: true, elevated: false };
  const keyholder = await isKeyholderOf(actorId, ownerId);
  return { allowed: keyholder, elevated: keyholder };
}

/** Wessen Daten bearbeitet der Aufrufer? `requested` (meist `body.userId`) fehlt oder ist leer = die
 *  eigenen. Eine fremde Kennung nur mit {@link entryManageAccess}; `elevated` sagt, ob er dabei als
 *  Keyholder/Admin handelt (beim eigenen Konto nur ein globaler Admin). `null` = verboten. */
export async function resolveManagedUser(
  session: { user: { id: string; role: string } },
  requested: unknown,
): Promise<{ userId: string; elevated: boolean } | null> {
  const ownerId = typeof requested === "string" && requested ? requested : session.user.id;
  const access = await entryManageAccess(session.user.id, session.user.role, ownerId);
  return access.allowed ? { userId: ownerId, elevated: access.elevated } : null;
}

/** Cheap existence check — does this user keyhold anyone? For the header nav (runs on every page). */
export async function controlsAnySub(keyholderId: string): Promise<boolean> {
  const rel = await prisma.adminUserRelationship.findFirst({
    where: { adminId: keyholderId, userId: { not: keyholderId } },
    select: { id: true },
  });
  return rel !== null;
}

/** The subs a user keyholds (never includes self). For the keyholder's own control area. */
export async function getControlledSubs(keyholderId: string): Promise<{ id: string; username: string }[]> {
  const rels = await prisma.adminUserRelationship.findMany({
    where: { adminId: keyholderId, userId: { not: keyholderId } },
    include: { user: { select: { id: true, username: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rels.map((r) => r.user);
}

/** Alle Subs, auf deren Detailseite ein Nutzer als Startseite landen darf: globaler Admin → jeder
 *  Nicht-Admin-Nutzer; Keyholder → seine zugewiesenen Subs. Niemals man selbst. Alphabetisch. */
export async function getControllableSubs(
  userId: string,
  role: string | undefined,
): Promise<{ id: string; username: string }[]> {
  if (role === "admin") {
    return prisma.user.findMany({
      where: { role: { not: "admin" }, id: { not: userId } },
      select: { id: true, username: true },
      orderBy: { username: "asc" },
    });
  }
  return getControlledSubs(userId);
}

/**
 * `getControllableSubs`, pro Request memoisiert — für das RENDERN.
 *
 * Seiten-Guard (`assertController`) und Kopfzeile (`unreadCountForKeyholderCached`) fragen im selben
 * Request dieselbe Zuordnung; ohne die Memoisierung liefe sie auf jeder Seite des Admin-Bereichs
 * zweimal. Die Argumente sind bewusst primitiv: `cache()` schlägt über ihre Identität nach.
 *
 * Nicht für Schreibpfade — dort ist ein Stand von vorher genau falsch (siehe `unreadCountCached`).
 */
export const getControllableSubsCached = cache(getControllableSubs);

/** Darf `userId` (mit `role`) den Sub `subId` kontrollieren / auf dessen Seite landen? Globaler Admin
 *  kontrolliert jeden Nicht-Admin-Nutzer; Keyholder nur seine zugewiesenen Subs. Nie sich selbst. */
export async function canControlSub(
  userId: string,
  role: string | undefined,
  subId: string,
): Promise<boolean> {
  if (!subId || subId === userId) return false;
  if (role === "admin") {
    const u = await prisma.user.findUnique({ where: { id: subId }, select: { role: true } });
    return !!u && u.role !== "admin";
  }
  return isKeyholderOf(userId, subId);
}

/** The keyholders assigned to a sub (for the admin provisioning UI). */
export async function getKeyholdersOfUser(subId: string): Promise<{ id: string; username: string; role: string }[]> {
  const rels = await prisma.adminUserRelationship.findMany({
    where: { userId: subId },
    include: { admin: { select: { id: true, username: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rels.map((r) => r.admin);
}

/**
 * Who should be notified about a sub's activity: all global admins PLUS the sub's keyholders
 * (controllers assigned via AdminUserRelationship — keyholders are role "user", so the global-admin
 * query alone would miss them). Deduped by id; returns id + email. Keyholders are inherently
 * scoped to their sub; global admins stay global so an instance owner keeps full visibility.
 */
/** Ein Keyholder als Empfänger einer Meldung — und zwar GENAU das, was der Versand entgegennimmt
 *  ({@link NotifyRecipient}), nicht eine zweite Fassung derselben vier Felder. `locale` gehört dazu,
 *  weil jede Meldung in SEINER Sprache gerendert wird, `email` ebenso — ohne beides bräuchte der
 *  Versand eine zweite Abfrage über dieselben ids. */
export type Controller = NotifyRecipient;

export async function getControllersOfUser(subId: string): Promise<Controller[]> {
  const [admins, rels] = await Promise.all([
    prisma.user.findMany({ where: { role: "admin" }, select: NOTIFY_RECIPIENT_SELECT }),
    prisma.adminUserRelationship.findMany({
      where: { userId: subId },
      select: { admin: { select: NOTIFY_RECIPIENT_SELECT } },
    }),
  ]);
  const byId = new Map<string, Controller>();
  for (const a of admins) byId.set(a.id, a);
  for (const r of rels) byId.set(r.admin.id, r.admin);
  return [...byId.values()];
}

/**
 * Wer eine Meldung ÜBER diesen Träger bekommt, und wie er darin heisst.
 *
 * Die beiden gehören zusammen, weil jede Keyholder-Meldung beides braucht: die Empfängerliste für
 * den Versand und den Namen für den Text („{username} hat …"). Drei Stellen bauten dafür dasselbe
 * `Promise.all` samt demselben Fallback `?? ""` — die Nebenläufigkeit, das `select` und die Frage,
 * was ein gelöschter Träger heisst, standen dreimal nebeneinander.
 *
 * Der leere Name ist kein Fehler, sondern die bewusste Antwort auf „Zeile weg": die Meldung soll
 * trotzdem rausgehen, denn der Grund für sie ist eingetreten.
 */
export async function getControllerAudience(userId: string): Promise<{ controllers: Controller[]; username: string }> {
  const [controllers, user] = await Promise.all([
    getControllersOfUser(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { username: true } }),
  ]);
  return { controllers, username: user?.username ?? "" };
}

/**
 * Der Benutzername des EINEN Keyholders eines Subs — `null`, wenn es keinen oder mehrere gibt.
 *
 * Für Beschriftungen, die eine PERSON benennen sollen (Absender-Filter im Posteingang): bei mehreren
 * wäre ein Name falsch, bei keinem leer — dann bleibt es bei der allgemeinen Bezeichnung.
 *
 * Der Sub selbst fällt heraus: auf einer Ein-Personen-Instanz trägt der Träger die Admin-Rolle und
 * steht damit in seiner eigenen Kontrolleur-Liste (dieselbe Eigenheit, die `entryNotify.ts` bei den
 * Empfängern kommentiert) — sein eigener Name als „Keyholder" wäre die falscheste aller Antworten.
 */
export async function soleControllerName(subId: string): Promise<string | null> {
  const others = (await getControllersOfUser(subId)).filter((c) => c.id !== subId);
  return others.length === 1 ? others[0].username : null;
}
