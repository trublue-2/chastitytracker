import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApi, deviceCategoriesGate } from "@/lib/authGuards";
import { resolveManagedUser } from "@/lib/keyholder";
import { errorResponse } from "@/lib/serviceResult";
import { planReorder } from "@/lib/listOrder";

/** PUT /api/categories/order — `{ ids, userId? }`: die eigenen Kategorien in der neuen
 *  Reihenfolge. Die eingebaute steht immer oben und gehört nicht dazu. Wer die Kategorien
 *  bearbeiten darf, darf sie auch ordnen (Eigentümer, Keyholder, Admin). */
export async function PUT(req: NextRequest) {
  const gate = deviceCategoriesGate();
  if (gate) return gate;
  const session = await requireApi();
  if (session instanceof NextResponse) return session;

  const body = await req.json().catch(() => null);
  const target = await resolveManagedUser(session, body?.userId);
  if (!target) return errorResponse(403, "FORBIDDEN");

  const rows = await prisma.deviceCategory.findMany({
    where: { userId: target.userId, isBuiltIn: false },
    select: { id: true, sortOrder: true },
  });
  const changes = planReorder(body?.ids, rows);
  if (!changes) return errorResponse(409, "LIST_ORDER_STALE");

  await prisma.$transaction(
    changes.map(({ id, sortOrder }) => prisma.deviceCategory.update({ where: { id }, data: { sortOrder } })),
  );
  return NextResponse.json({ ok: true });
}
