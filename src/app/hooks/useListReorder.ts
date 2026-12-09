"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import useToast from "@/app/hooks/useToast";
import { useApiError } from "@/app/hooks/useApiError";
import { fetchWithTimeout, parseApiErrorCode } from "@/lib/apiClient";
import { swapAt } from "@/lib/utils";

/**
 * Speichert eine verschobene Zeile einer serverseitig geordneten Liste — Kategorien und Geräte
 * (#119, #120). Der Server bekommt die GANZE neue Reihenfolge, nicht zwei Werte zum Tauschen:
 * das Tauschen gleicher Werte war genau der Fehler, an dem die Kategorien-Pfeile nichts bewegten.
 *
 * `saving` sperrt die Pfeile, bis die Antwort da ist UND die neu geladene Liste steht — ein zweiter
 * Tipp rechnete sonst auf der alten Liste und schickte eine Reihenfolge, die der Server als veraltet
 * ablehnt. Deshalb läuft das Neuladen in einer Transition, deren `isPending` mitzählt.
 */
/** Was eine Zeile an `ReorderButtons` weiterreicht — von beiden Listen geteilt und dort per Spread
 *  übergeben, damit Kategorien und Geräte dieselben Pfeile mit denselben Sperren zeigen. */
export type ListOrder = { index: number; count: number; disabled: boolean; onMove: (dir: -1 | 1) => void };

/** Die `ListOrder` der Zeile `id` in `ids` — `undefined`, wenn es nichts zu ordnen gibt (weniger als
 *  zwei Zeilen, oder die Zeile gehört nicht dazu). */
export function listOrderAt(
  reorder: { move: (ids: string[], index: number, dir: -1 | 1, extra?: Record<string, unknown>) => void; saving: boolean },
  ids: string[],
  id: string,
  extra?: Record<string, unknown>,
): ListOrder | undefined {
  const index = ids.indexOf(id);
  if (ids.length < 2 || index < 0) return undefined;
  return { index, count: ids.length, disabled: reorder.saving, onMove: (dir) => reorder.move(ids, index, dir, extra) };
}

export function useListReorder(url: string, extraBody: Record<string, unknown> = {}) {
  const router = useRouter();
  const toast = useToast();
  const apiError = useApiError();
  const tCommon = useTranslations("common");
  const [posting, setPosting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const saving = posting || refreshing;

  /** `extra` ergänzt den Body um das, was nur die einzelne Liste kennt (die Kategorie der Geräte). */
  async function move(ids: string[], index: number, dir: -1 | 1, extra: Record<string, unknown> = {}) {
    const next = swapAt(ids, index, index + dir);
    if (next === ids || saving) return;
    setPosting(true);
    try {
      const res = await fetchWithTimeout(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...extraBody, ...extra, ids: next }),
      });
      if (!res.ok) toast.error(apiError(await parseApiErrorCode(res)));
      startRefresh(() => router.refresh());
    } catch {
      toast.error(tCommon("networkError"));
    } finally {
      setPosting(false);
    }
  }

  return { move, saving };
}
