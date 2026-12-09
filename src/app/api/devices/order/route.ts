import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/authGuards";
import { resolveManagedUser } from "@/lib/keyholder";
import { errorResponse } from "@/lib/serviceResult";
import { planReorder } from "@/lib/listOrder";

/** PUT /api/devices/order — `{ categoryId, ids, userId? }`: die AKTIVEN Geräte einer Kategorie
 *  (`categoryId: null` = ohne Kategorie) in der neuen Reihenfolge. Das oberste ist die Vorauswahl
 *  der Erfassungs-Formulare (#120). Archivierte bleiben, wo sie sind — sie stehen ohnehin am Ende
 *  und tauchen in keiner Auswahl auf. */
export async function PUT(req: NextRequest) {
  const session = await requireApi();
  if (session instanceof NextResponse) return session;

  const body = await req.json().catch(() => null);
  const target = await resolveManagedUser(session, body?.userId);
  if (!target) return errorResponse(403, "FORBIDDEN");
  const categoryId = typeof body?.categoryId === "string" ? body.categoryId : null;

  const rows = await prisma.device.findMany({
    where: { userId: target.userId, categoryId, archivedAt: null },
    select: { id: true, sortOrder: true },
  });
  const changes = planReorder(body?.ids, rows);
  if (!changes) return errorResponse(409, "LIST_ORDER_STALE");

  // version: OCC-Token der MCP-Edits — jeder Device-Write bumpt es (siehe api/devices/[id]); ein
  // Gerät, dessen Platz gleich bleibt, wird gar nicht geschrieben.
  await prisma.$transaction(
    changes.map(({ id, sortOrder }) =>
      prisma.device.update({ where: { id }, data: { sortOrder, version: { increment: 1 } } }),
    ),
  );
  return NextResponse.json({ ok: true });
}
