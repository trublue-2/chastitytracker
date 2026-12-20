import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/authGuards";
import { isNotifyLevel } from "@/lib/constants";
import { errorResponse } from "@/lib/serviceResult";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { emailT } from "@/lib/emailI18n";
import { checkUserWebhookUrl, testUserWebhook, userWebhooksEnabled } from "@/lib/webhook";

/**
 * PATCH /api/settings/webhook — die eigene Webhook-Adresse (`url`, leer oder null = entfernen)
 * und/oder ihre Stufe (`level`) setzen. Selbstbedienung wie die Kanal-Stufen: Scope ist die Session.
 *
 * Nur, wenn der Betreiber Nutzer-Adressen freischaltet (`WEBHOOK_ALLOW_USER_URLS`). Die Adresse wird
 * hier aufgelöst und gegen die Netz-Regel geprüft; der Versand prüft sie bei jeder Anfrage erneut.
 */
export async function PATCH(req: NextRequest) {
  const session = await requireApi();
  if (session instanceof NextResponse) return session;
  if (!userWebhooksEnabled()) return errorResponse(400, "WEBHOOK_DISABLED");

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return errorResponse(400, "INVALID_REQUEST_BODY");
  const data: { webhookUrl?: string | null; notifyWebhook?: string } = {};

  if ("url" in body) {
    if (body.url !== null && typeof body.url !== "string") return errorResponse(400, "WEBHOOK_URL_INVALID");
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (url) {
      const error = await checkUserWebhookUrl(url);
      if (error) return errorResponse(400, error);
    }
    data.webhookUrl = url || null;
  }
  if ("level" in body) {
    if (!isNotifyLevel(body.level)) return errorResponse(400, "UNKNOWN_ACTION");
    data.notifyWebhook = body.level;
  }
  if (Object.keys(data).length === 0) return errorResponse(400, "INVALID_REQUEST_BODY");

  await prisma.user.update({ where: { id: session.user.id }, data });
  return NextResponse.json({ ok: true });
}

/**
 * POST /api/settings/webhook — Testaufruf an die gespeicherte Adresse. Antwortet nur mit Erfolg oder
 * `WEBHOOK_TEST_FAILED`, nie mit dem Status des Empfängers (Begründung an `testUserWebhook`), und
 * ist begrenzt: ein Knopf, der beliebig oft eine Anfrage auslöst, wäre sonst ein Verstärker.
 */
export async function POST() {
  const session = await requireApi();
  if (session instanceof NextResponse) return session;
  if (!userWebhooksEnabled()) return errorResponse(400, "WEBHOOK_DISABLED");

  const rl = await checkRateLimit(`webhook-test:${session.user.id}`, 5, 10 * 60_000);
  if (rl.limited) return rateLimitResponse(rl);

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { username: true, locale: true, webhookUrl: true, notifyWebhook: true },
  });
  if (!user?.webhookUrl) return errorResponse(400, "WEBHOOK_URL_INVALID");

  const t = await emailT(user.locale);
  const ok = await testUserWebhook(user, { title: t("webhookTestTitle"), body: t("webhookTestBody"), url: "/dashboard/settings" });
  return ok ? NextResponse.json({ ok: true }) : errorResponse(502, "WEBHOOK_TEST_FAILED");
}
