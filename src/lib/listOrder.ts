import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Die gespeicherte Reihenfolge von Kategorien und Geräten (Issues #119, #120).
 *
 * Umsortiert wird immer die GANZE Liste auf einmal: der Client schickt die ids in der neuen
 * Reihenfolge, der Server schreibt `sortOrder` lückenlos ab 0. Früher tauschte die Oberfläche die
 * Werte zweier Nachbarn — bei gleichen Werten (alle neuen Kategorien standen auf 0) änderte das
 * nichts, und genau das war #119.
 */

type Db = PrismaClient | Prisma.TransactionClient;

/** Die Position hinter dem letzten Eintrag — ein neues Element kommt ans Ende, ohne die bestehende
 *  Reihenfolge zu verschieben. */
function after(max: number | null | undefined): number {
  return max == null ? 0 : max + 1;
}

/** Nächste freie Position unter den eigenen (nicht eingebauten) Kategorien eines Nutzers. */
export async function nextCategorySortOrder(db: Db, userId: string): Promise<number> {
  const agg = await db.deviceCategory.aggregate({ where: { userId, isBuiltIn: false }, _max: { sortOrder: true } });
  return after(agg._max.sortOrder);
}

/** Nächste freie Position in einer Kategorie (`null` = Geräte ohne Kategorie). */
export async function nextDeviceSortOrder(db: Db, userId: string, categoryId: string | null): Promise<number> {
  const agg = await db.device.aggregate({ where: { userId, categoryId }, _max: { sortOrder: true } });
  return after(agg._max.sortOrder);
}

/** Ist `ids` genau eine Umordnung von `current` — jede id einmal, keine fehlt, keine fremd? Sonst
 *  arbeitete der Client auf einer veralteten Liste (ein zweites Fenster hat inzwischen angelegt
 *  oder gelöscht), und eine Teil-Nummerierung erzeugte wieder Gleichstände. */
export function isPermutationOf(ids: unknown, current: readonly string[]): ids is string[] {
  if (!Array.isArray(ids) || ids.length !== current.length) return false;
  if (!ids.every((id) => typeof id === "string")) return false;
  const seen = new Set(ids as string[]);
  return seen.size === current.length && current.every((id) => seen.has(id));
}

/** Die Positionen, die sich tatsächlich ändern — nur die werden geschrieben. Beim Gerät heisst ein
 *  Schreiben zugleich Versions-Bump (OCC des MCP), und den soll ein unbewegtes Gerät nicht bekommen. */
export function changedPositions(
  ids: readonly string[],
  current: ReadonlyMap<string, number>,
): { id: string; sortOrder: number }[] {
  return ids.flatMap((id, sortOrder) => (current.get(id) === sortOrder ? [] : [{ id, sortOrder }]));
}

/** Prüft eine neue Reihenfolge gegen den Bestand und liefert die zu schreibenden Positionen —
 *  `null`, wenn die Liste veraltet ist. Der gemeinsame Kern beider Order-Routen; schreiben tun sie
 *  selbst, weil das Gerät dabei zusätzlich seine Version bumpt. */
export function planReorder(
  ids: unknown,
  rows: readonly { id: string; sortOrder: number }[],
): { id: string; sortOrder: number }[] | null {
  if (!isPermutationOf(ids, rows.map((r) => r.id))) return null;
  return changedPositions(ids, new Map(rows.map((r) => [r.id, r.sortOrder])));
}
