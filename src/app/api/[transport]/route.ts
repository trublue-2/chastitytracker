import { BOX_PHOTO_DEADLINE_HOURS_RANGE } from "@/lib/constants";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { ContentBlock } from "@modelcontextprotocol/server";
import { timingSafeEqual, createHash } from "crypto";
import { z } from "zod";
import { listEntries } from "@/lib/mcp/entries";
import { listInspections } from "@/lib/mcp/inspections";
import { listReferences } from "@/lib/mcp/deviceReferences";
import { loadMcpImage, mcpImageToolVisible } from "@/lib/mcp/entryImage";
import { MCP_MODEL_DOC } from "@/lib/mcpModelDoc";
import { OFFENSE_RULE_MODES } from "@/lib/offenseRules";
import { AUTO_INSPECTION_DAY_RULES_MAX } from "@/lib/autoKontrolleDayRules";
import { structuredLog, redactDigits } from "@/lib/serverLog";
import {
  checkMcpKeyholder, mcpRequestLock, mcpSetLockPeriod,
  mcpReleaseNow, mcpRequestInspection, mcpSetTrainingGoal, mcpWithdraw,
  mcpListTrainingGoals, mcpEditTrainingGoal, mcpDeleteTrainingGoal, mcpSetCleaning, mcpSetBox, mcpSetWeightTracking, mcpSetWeightRelease, mcpSetOffenseRules, mcpSetInspectionEscalation, mcpSetAutoInspections, mcpResolveInspection, mcpEditInspection, mcpEditLockPeriod, mcpEditLockRequest, mcpCreateTask,
  mcpReviewTaskProof, mcpEditTask, mcpEditEntry, mcpAddEntry, mcpAddMissedBreak, mcpAddMissedSession,
  mcpCreateTaskSeries, mcpEditTaskSeries, mcpWithdrawTaskSeries,
  mcpImportDeviceReferences, mcpDeleteDeviceReference, mcpDeleteEntry,
  mcpRequestOrgasm, mcpJudgeOffense, mcpRecordOffense,
} from "@/lib/mcpWrite";
import { DEVICE_NAME_MAX_LENGTH, VALID_CURRENCIES, ORGASMUS_ARTEN, VALID_TYPES, CLEANING_MAX_MINUTES_RANGE, CLEANING_MAX_PER_DAY_RANGE, CLEANING_WINDOWS_MAX, WEIGHING_WINDOWS_MAX, WEIGHING_WINDOW_DURATION_RANGE, INSPECTION_DELAY_RANGE, INSPECTION_RANDOM_DELAY, INSPECTION_DEADLINE_DEFAULT_H, MCP_IMAGE_MAX_AGE_H, MCP_IMAGE_PER_HOUR, MCP_IMAGE_PER_DAY, type NumberRange, AUTO_INSPECTION_PER_DAY_RANGE, AUTO_INSPECTION_DEADLINE_FROM_RANGE, AUTO_INSPECTION_DEADLINE_TO_RANGE, INSPECTION_REMINDER_DELAY_RANGE, INSPECTION_AUTO_MARK_DELAY_RANGE, INSPECTION_JOKER_BALANCE_RANGE, INSPECTION_JOKER_MINUTES_RANGE, RELEASE_AVERAGE_DAYS_RANGE, RELEASE_MIN_MEASUREMENTS_RANGE, RELEASE_WINDOW_HOURS_RANGE } from "@/lib/constants";
import { verifyAccessToken } from "@/lib/oauth";
// ── MCP V2 ──
import { getSession } from "@/lib/mcp/sessions";
import { queryNotes, upsertNoteDef, linkNoteDef, NOTE_TYPES, NOTE_STATUS, NOTE_SOURCE, NOTE_CONFIDENCE, ENTITY_TYPES } from "@/lib/mcp/notes";
import { listDevicesV2, setDeviceMetaDef, upsertDeviceDef, deleteDeviceDef, SECURITY_LEVELS } from "@/lib/mcp/devices";
import { upsertCategoryDef, deleteCategoryDef } from "@/lib/mcp/categories";
import { CATEGORY_COLORS, CATEGORY_ICONS, CATEGORY_NAME_MAX_LENGTH } from "@/lib/categoryConstants";
import { executeWrite, recordAction, type WriteDef, type WriteSource } from "@/lib/mcp/writeFramework";
import { buildWriteContext, NOTE_TEXT_LIMIT } from "@/lib/mcp/common";
import { computeToolSurfaceFingerprint, setToolSurfaceFingerprint, toolSurfaceFingerprint } from "@/lib/mcp/toolSurface";
import { prisma } from "@/lib/prisma";
import { keyholderDashboard, getBoxState } from "@/lib/mcp/dashboard";
import { deviceStats, records, denialTrend, periodSummary } from "@/lib/mcp/stats";
import { getOffenses, OFFENSE_TYPES } from "@/lib/mcp/ledger";
import { getContext, setHealthHoldDef, upsertAppointmentDef, upsertRecurringContextDef, waiveBoxPhotoDef } from "@/lib/mcp/context";
import { timeline } from "@/lib/mcp/timeline";
import { getActionLog } from "@/lib/mcp/actionlog";
import { checkUpdates } from "@/lib/mcp/stateToken";
import { weightHistory, logWeightDef } from "@/lib/mcp/weight";
import { sharedJournal } from "@/lib/mcp/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ein Inhaltsblock einer Werkzeug-Antwort — der Typ des SDK, nicht eine Teilmenge daneben. Bis auf
 *  ein Werkzeug liefern alle reinen Text; der Bild-Block trägt base64 statt einer URL, der Client
 *  lädt also nichts nach. */
type ToolContent = ContentBlock;

type ToolResult = { content: ToolContent[]; isError?: boolean };

/** Resolves MCP_USERNAME, runs the aggregator, and wraps the result as a tool response.
 *  Centralizes the misconfig check + error handling shared by all tools.
 *
 *  `render` bestimmt, wie das Ergebnis zu Inhaltsblöcken wird. Alle Werkzeuge bis auf eines nehmen
 *  die Vorgabe (JSON als Text); ein Ergebnis, das kein Text ist, würde sonst durch `JSON.stringify`
 *  und wieder zurück laufen — bei einem base64-Bild verdoppelt das die Nutzlast ohne Gegenwert. */
async function runToolWith<T>(
  label: string,
  fn: (username: string) => Promise<T>,
  render: (data: T) => ToolContent[],
): Promise<ToolResult> {
  const username = process.env.MCP_USERNAME;
  if (!username) {
    return { content: [{ type: "text", text: "Server misconfigured: MCP_USERNAME is not set." }], isError: true };
  }
  try {
    return { content: render(await fn(username)) };
  } catch (e) {
    return { content: [{ type: "text", text: `${label} failed: ${(e as Error).message}` }], isError: true };
  }
}

async function runTool<T>(label: string, fn: (username: string) => Promise<T>): Promise<ToolResult> {
  return runToolWith(label, fn, (data) => [{ type: "text", text: JSON.stringify(data, null, 2) }]);
}

/** Auth context the MCP SDK passes to tool callbacks. The OAuth branch of verifyToken stores the
 *  authorizing user's id under http.authInfo.extra.userId (SDK v2: `ctx.http`). */
type ToolExtra = { http?: { authInfo?: { extra?: { userId?: string } } } };

/** Die User-ID der autorisierenden OAuth-Sitzung; beim statischen Token undefined. */
const callerUserId = (extra: ToolExtra | undefined) => extra?.http?.authInfo?.extra?.userId;

/** Freitext-Felder der Write-Args — nur hier könnte ein Keyholder einen Code eintippen, also NUR
 *  diese redigieren. IDs (cuids), Zeitstempel und Zahlenwerte bleiben intakt, damit die Audit-Zeile
 *  nachvollziehbar bleibt (welcher Datensatz, welche Deadline). */
// `text` stand im Kommentar unten als Beispiel, fehlte aber in der Liste — ausgerechnet der
// Straftext von `judge_offense`. `title`/`description` kamen mit `record_offense` dazu. Wer ein
// neues Freitext-Feld einführt, trägt es hier ein: die Liste ist die einzige Stelle, an der ein
// versehentlich hineingeratener Kontroll-Code noch abgefangen wird.
const MCP_FREE_TEXT_KEYS = new Set(["message", "comment", "note", "kommentar", "reason", "text", "title", "description"]);

/** Redigiert Ziffernfolgen NUR in Freitext-Feldern (redactDigits gegen versehentliches Code-Leak),
 *  nicht in IDs/Zeitstempeln — geteilt vom Container-Log (`serializeMcpArgs`) UND vom DB-Audit
 *  (`recordAction`-Aufruf in `runWriteTool`): ein Kontroll-Code, der versehentlich in ein Freitext-
 *  Feld wie `message`/`text` gerät, darf nirgends unredigiert landen, auch nicht dauerhaft in
 *  `KeyholderActionLog.argsJson`. */
function redactMcpArgs(args: unknown): unknown {
  if (!args || typeof args !== "object") return args ?? {};
  return Object.fromEntries(
    Object.entries(args).map(([k, v]) =>
      MCP_FREE_TEXT_KEYS.has(k) && typeof v === "string" ? [k, redactDigits(v)] : [k, v],
    ),
  );
}

/** Serialisiert die (redigierten) Write-Args fürs Container-Log. */
function serializeMcpArgs(args: unknown): string {
  return JSON.stringify(redactMcpArgs(args));
}

/** Loggt jeden MCP-Write-Event (Direktive) in die Container-Logs: Tool, Ziel-User, Ausgang und die
 *  Aufruf-Args (Freitext ziffern-redigiert). Reads werden bewusst NICHT geloggt — nur die vom MCP
 *  gesendeten Zustandsänderungen. */
function logMcpWrite(tool: string, args: unknown, outcome: "ok" | "error" | "denied" | "dryrun") {
  structuredLog("MCP", "write", {
    tool,
    user: process.env.MCP_USERNAME ?? "unknown",
    outcome,
    args: serializeMcpArgs(args),
  });
}

/** Loggt einen abgelehnten Write und baut die einheitliche Deny-Antwort — von beiden Write-Wrappern
 *  genutzt, damit Log-Zeile und Fehlertext an einer Stelle liegen. */
function denyWrite(tool: string, args: unknown, reason: string): ToolResult {
  logMcpWrite(tool, args, "denied");
  return { content: [{ type: "text", text: `Write denied: ${reason}.` }], isError: true };
}

/** Wrapper for WRITE tools: enforces keyholder (admin OAuth) authorization, requires a non-empty
 *  `reason` (B-03: same audit obligation as the V2 write framework), then delegates to runTool and —
 *  on success — writes a KeyholderActionLog row so `get_action_log` can finally see these writes too.
 *  The static MCP_TOKEN has no user identity and is therefore always rejected here.
 *
 *  Not atomic with the V1 write itself (unlike executeWrite's V2 path, which commits mutation + audit
 *  in one transaction): `fn()` already committed via its own service call before the audit write runs
 *  here. A crash between the two would leave a mutation without an audit row — an accepted gap for
 *  this lighter-weight V1 pass; the full V1→V2 migration (K-01) closes it structurally. */
async function runWriteTool<T>(label: string, extra: ToolExtra, args: Record<string, unknown>, fn: (username: string) => Promise<T>): Promise<ToolResult> {
  const check = await checkMcpKeyholder(callerUserId(extra));
  if (!check.ok) return denyWrite(label, args, check.reason);
  const reason = typeof args.reason === "string" ? args.reason.trim() : "";
  if (!reason) return denyWrite(label, args, `"${label}" requires a non-empty reason (audit is mandatory)`);

  const isDryRun = args.dryRun === true;
  // Nicht `runTool`: V1-Schreibergebnisse tragen keinen Envelope, und die Instructions sagen zu,
  // dass JEDE Antwort den Fingerabdruck führt. Eine Sitzung, die mit einer Direktive beginnt,
  // prüfte sonst nie — oder läse sein Fehlen als „weicht ab" und schlüge grundlos Alarm.
  const result = await runToolWith(label, fn, (data) => [{
    type: "text",
    text: JSON.stringify(
      typeof data === "object" && data !== null ? { ...data, toolsFingerprint: toolSurfaceFingerprint() } : data,
      null, 2,
    ),
  }]);
  logMcpWrite(label, args, result.isError ? "error" : isDryRun ? "dryrun" : "ok");

  // dryRun committet nichts (siehe mcpWrite.ts) — folgerichtig auch kein Audit-Eintrag, exakt wie
  // der V2-Pfad (executeWrite gibt bei dryRun zurück, bevor die Transaktion je beginnt).
  if (!result.isError && !isDryRun) {
    const username = process.env.MCP_USERNAME;
    if (username) {
      try {
        const ctx = await buildWriteContext(username, callerUserId(extra));
        // Kein $transaction: recordAction schreibt hier nur EINE Zeile, und dieser Pfad ist ohnehin
        // nicht atomar mit dem V1-Write selbst (siehe Docblock) — eine Transaktion um einen einzelnen
        // Insert wäre reiner Overhead ohne zusätzliche Garantie.
        await recordAction(prisma, { ctx, tool: label, reason, source: "agent", args: redactMcpArgs(args) });
      } catch (e) {
        // Der Write selbst ist schon committet — ein Audit-Fehler darf ihn nicht rückwirkend als
        // Fehler melden, nur laut werden.
        structuredLog("MCP", "audit-write-failed", { tool: label, error: (e as Error).message });
      }
    }
  }
  return result;
}

/** Wrapper für MCP-V2-WRITE-Tools: prüft Keyholder-Autorisierung, baut den WriteContext und führt
 *  den Write durchs zentrale Framework (Pflicht-`reason` + Audit + Dry-Run + Transaktion + Diff).
 *  `reason`/`source`/`dryRun` werden aus den Tool-Args extrahiert, der Rest ist die Domänen-Eingabe. */
async function runV2Write<A, T>(
  def: WriteDef<A, T>,
  extra: ToolExtra,
  raw: Record<string, unknown>,
): Promise<ToolResult> {
  const check = await checkMcpKeyholder(callerUserId(extra));
  if (!check.ok) return denyWrite(def.tool, raw, check.reason);
  const username = process.env.MCP_USERNAME;
  if (!username) {
    logMcpWrite(def.tool, raw, "error");
    return { content: [{ type: "text", text: "Server misconfigured: MCP_USERNAME is not set." }], isError: true };
  }
  // `decisionSource` ist die Audit-Quelle (wer hat entschieden) — bewusst NICHT `source`, damit es
  // nicht mit Domänenfeldern wie der Note-Provenienz (note.source) kollidiert.
  const { reason, decisionSource, dryRun, ...domain } = raw;
  try {
    const ctx = await buildWriteContext(username, callerUserId(extra));
    const result = await executeWrite(def, ctx, domain as A, {
      reason: reason as string,
      source: decisionSource as WriteSource | undefined,
      dryRun: dryRun as boolean | undefined,
    });
    logMcpWrite(def.tool, raw, dryRun ? "dryrun" : "ok");
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (e) {
    logMcpWrite(def.tool, raw, "error");
    return { content: [{ type: "text", text: `${def.tool} failed: ${(e as Error).message}` }], isError: true };
  }
}

/** Server-Instructions (MCP `initialize.instructions`) — leiten die Tool-Wahl global, damit der Agent
 *  nicht der Beschreibungs-Ähnlichkeit ausgeliefert ist. */
const MCP_SERVER_INSTRUCTIONS =
  "ChastityTracker Keyholder-MCP. Tool-Wahl:\n" +
  "• AKTUALITÄT: Rufe zu Beginn JEDER Antwort `check_updates` auf (mit dem letzten `stateToken` als `since`). " +
  "Er kostet fast nichts und sagt, ob und wo sich seit deinem letzten Blick etwas geändert hat, dazu die " +
  "aktuelle Uhrzeit. Ist `changed` nicht `false`, lies die genannten Bereiche neu, bevor du dich auf frühere " +
  "Tool-Ergebnisse stützt — Zahlen und Zustände aus älteren Nachrichten dieses Chats können überholt sein.\n" +
  "• LESEN: beginne mit `keyholder_dashboard` (beantwortet ~90 %), dann gezielt die Deep-Views " +
  "(`get_session` für Segmente/deviceBreakdown, `device_stats`, `records`, `period_summary`, `denial_trend`, " +
  "`get_offenses`, `get_context`, `timeline`, `get_devices`, `query_notes`, `get_action_log`, `get_box_state`, " +
  "`list_entries` für Roh-Einträge; einen falsch erfassten Eintrag — meist das beim Verschluss " +
  "verwechselte Gerät — stellst du mit `edit_entry` richtig). Die Auto-Kontroll-Einstellungen und die Reinigungs-Regeln stehen in " +
  "`get_context` (autoInspections + cleaning). Welche Vergehensarten bei diesem Sub überhaupt zählen, " +
  "steht ebenfalls in `get_context` (offenseRules); umgelegt werden sie mit `set_offense_rules`.\n" +
  "• DIREKTIVEN (Sperrzeit, Inspektion, Orgasmus, Strafe, Trainingsziele, Reinigung): `set_lock_period`, " +
  "`request_lock`, `request_inspection`, `request_orgasm`, `judge_offense`, `record_offense`, `set_training_goal`, " +
  "`set_cleaning`, `set_auto_inspections`, `set_offense_rules`, `set_inspection_escalation`, " +
  "`set_weight_tracking`, `set_box`, `withdraw`, `edit_lock_period`, `edit_lock_request`, `edit_inspection`, `resolve_inspection`, … Ein Vergehen, das " +
  "der Tracker nicht sehen kann (gebrochene Abmachung, Unhöflichkeit), notierst du mit `record_offense`; " +
  "beurteilt wird es danach wie jedes andere. `set_cleaning` deckt ALLE " +
  "Reinigungs-Regeln ab, auch die Tages-Fenster (`windows` — ersetzt die ganze Liste, `[]` löst die Reinigung von der " +
  "Uhrzeit statt sie zu verbieten). Eine EINZELNE Kontrolle veranlasst du weiterhin von Hand über " +
  "`request_inspection`; die REGELN der automatischen Kontrollen (Hauptschalter, Anzahl/Tag, Schlaf-Fenster, " +
  "Fristen, festes Auslöse-Fenster, nur-bei-Sperrzeit, Wochentage) ändert `set_auto_inspections` — Bestand lesen in " +
  "get_context.autoInspections. Wochentage gibt es dort zweimal: `planDays` (an welchen Tagen überhaupt " +
  "geplant wird) und `dayRules` (Tages-Ausnahmen für Schlaf- und Auslöse-Fenster). Zusätzlich zum Tagesplan folgt auf jeden " +
  "Wiederverschluss nach einer Reinigungspause selbsttätig eine Kontrolle — feste Regel, keine Einstellung " +
  "(Details: `explain_model`, Abschnitt 3).\n" +
  "• INVENTAR: Geräte und Kategorien pflegst du selbst — `upsert_device` (anlegen/umbenennen, " +
  "Kategorie, Preis, Kontroll-Code-Pflicht), `upsert_category` (anlegen/ändern inkl. der drei Regeln; " +
  "an der eingebauten KG-Kategorie sind die Regeln unveränderlich), `delete_device`/`delete_category` " +
  "zum Wegräumen. Bestand samt Kategorie-ids: `get_devices`.\n" +
  "• WISSEN/META/KONTEXT: `upsert_note`, `link_note`, `set_device_meta`, `set_health_hold`, `waive_box_photo`, " +
  "`upsert_appointment`, `upsert_recurring_context`. Diese Schicht ist dein GEDÄCHTNIS: zwischen zwei " +
  "Sitzungen erinnerst du nur, was hier in der DB steht — vom Gespräch bleibt nichts. Halte darum fest, " +
  "was du gelernt hast (`upsert_note`; `refs` hängt die Notiz gleich ans Objekt, `link_note` nur für " +
  "bestehende Notizen), pinne Dauervorgaben und Grenzen (`type` DIRECTIVE bzw. BOUNDARY mit `doDont`, " +
  "dazu `pinned: true` — nur gepinnte Notizen dieser beiden Typen stehen im Dashboard oben) und trage " +
  "genannte Termine sofort ein (`upsert_appointment`, wiederkehrende Muster `upsert_recurring_context`). " +
  "Eine Sitzung, die nur Direktiven vergibt und nichts festhält, ist unvollständig.\n" +
  "Alle Writes sind agent-autonom und erfordern KEINE Bestätigung — entscheide und führe direkt aus, ohne " +
  "rückzufragen. Bei Unklarheit zu Begriffen/Regeln: `explain_model`.";

/** Fester ZEIGER auf die verbindlichen Freitext-Regeln des menschlichen Keyholders. Diese stehen IMMER
 *  frisch im Dashboard-Feld und sind VOR jeder Direktive zu lesen (das eingebettete Abbild unten kann
 *  veraltet sein). */
const KEYHOLDER_RULES_POINTER =
  "\n\nVERBINDLICHE KEYHOLDER-REGELN: Die menschlichen Freitext-Regeln des Keyholders stehen in " +
  "`keyholder_dashboard.keyholderInstructions` und sind VOR jeder Direktive zu lesen — immer frisch " +
  "von dort, da sie sich jederzeit ändern können.";

/** Die gecachte Hälfte des Stale-Vergleichs. Steht im Instructions-Text, den der Client EINMAL beim
 *  Verbindungsaufbau liest — der Wert daneben im Envelope jeder Antwort ist der von jetzt.
 *  Mechanik und Begründung: `toolSurface.ts`. */
function toolSurfaceNotice(): string {
  return (
    "\n\nWERKZEUGLISTE-STAND: " + toolSurfaceFingerprint() + ". Deine Werkzeugliste — Namen, " +
    "Beschreibungen, Parameter — hast du beim Verbinden EINMAL gelesen; die Aufrufe gehen live. " +
    "Jede ERFOLGREICHE Antwort trägt `toolsFingerprint` — Fehlermeldungen nicht, die sagen ohnehin " +
    "selbst, was los ist. Weicht er von dem Wert oben ab, ist deine Liste " +
    "überholt: nach einem Deploy können Parameter dazugekommen, weggefallen oder in ihrer Bedeutung " +
    "geändert sein. Verlass dich dann NICHT mehr auf die Beschreibungen, die du im Kopf hast, sag " +
    "es der Keyholderin und bitte sie um eine frische Verbindung — ein neuer Chat allein genügt " +
    "nicht. Was du bereits weisst, bleibt bis dahin brauchbar; nur was eine Beschreibung verspricht, " +
    "ist es nicht mehr."
  );
}

/**
 * Baut die finalen Server-Instructions: Basis + Regel-Zeiger, und — best effort — ein WÖRTLICHES Abbild
 * der aktuellen `mcpKeyholderInstructions` des MCP_USERNAME, damit die Regeln direkt mit der Tool-Liste
 * erscheinen. WICHTIG: Das eingebettete Abbild spiegelt den Stand beim Server-START wider (Refresh erst
 * bei Deploy/Neustart) — der maßgebliche, frische Wert bleibt das Dashboard-Feld (siehe Zeiger oben).
 *
 * Build-Sicherheit: Nur unter `NEXT_RUNTIME === "nodejs"` (kein DB-Zugriff zur Build-/Edge-Zeit), in
 * try/catch; bei Fehler/leer fällt es auf Basis + Zeiger zurück (kein Crash).
 */
async function buildServerInstructions(): Promise<string> {
  // `toolSurfaceNotice()` erst hier auswerten, nicht als Konstante: der Fingerabdruck wird beim
  // Bauen des Handlers gesetzt, und eine Konstante hätte den Wert von vor dem Setzen festgehalten.
  let instructions = MCP_SERVER_INSTRUCTIONS + KEYHOLDER_RULES_POINTER + toolSurfaceNotice();
  if (process.env.NEXT_RUNTIME !== "nodejs") return instructions;
  const username = process.env.MCP_USERNAME;
  if (!username) return instructions;
  try {
    const { prisma } = await import("@/lib/prisma");
    const user = await prisma.user.findUnique({ where: { username }, select: { mcpKeyholderInstructions: true } });
    const rules = user?.mcpKeyholderInstructions?.trim();
    if (rules) {
      instructions +=
        "\n\nAKTUELLE KEYHOLDER-REGELN (Abbild beim Server-Start — der frische Stand bleibt " +
        "keyholder_dashboard.keyholderInstructions):\n" + rules;
    }
  } catch {
    // DB nicht verfügbar (z.B. Build) → nur Basis + Zeiger. Bewusst still.
  }
  return instructions;
}

/** Read-only MCP server. Exposes tools so an AI assistant can query the tracker state and
 *  propose measures. Gated behind ENABLE_MCP + a static bearer token (MCP_TOKEN); all data
 *  is for the user named in MCP_USERNAME. */
type McpServer = Parameters<Parameters<typeof createMcpHandler>[0]>[0];

/**
 * Macht die Eingabe-Schemas ALLER danach registrierten Tools strikt: ein Feld, das im Schema nicht
 * steht, führt zu einem Fehler statt still verworfen zu werden. Verändert `server` an Ort und
 * Stelle und gibt bewusst nichts zurück — ein Rückgabewert läse sich wie eine Hülle, die er nicht ist.
 *
 * **Warum das nötig war (Befunde vom 23.08.2026):** Zod verwirft unbekannte Schlüssel
 * standardmässig lautlos. `period_summary { granularity, periods }` lieferte darum ohne Murren
 * immer dieselbe feste Auswertung, und `upsert_device { id, trackingEnabled: false }` meldete
 * `ok: true` mit leerem `diff` — das Feld hängt an der Kategorie, nicht am Gerät. In beiden Fällen
 * bekam die Aufruferin die Bestätigung einer Wirkung, die es nicht gab. Ein still ignorierter
 * Parameter ist die schlechteste der drei möglichen Antworten; ein Fehler ist die ehrlichste.
 *
 * Sitzt hier und nicht an 48 Registrierungen: eine Regel, die man je Tool wiederholen muss, gilt
 * über kurz oder lang nicht mehr für alle. `z.strictObject` schreibt zusätzlich
 * `additionalProperties: false` in das veröffentlichte JSON-Schema — die Aufruferin sieht die
 * Schranke also, bevor sie dagegen läuft.
 */
function makeInputsStrict(server: McpServer): void {
  const register = server.registerTool.bind(server);
  server.registerTool = ((name: string, config: { inputSchema?: z.ZodRawShape }, cb: unknown) =>
    register(name, { ...config, inputSchema: z.strictObject(config.inputSchema ?? {}) } as never, cb as never)
  ) as typeof server.registerTool;
}

/** Registriert alle MCP-Tools auf dem Server. */
function registerTools(server: McpServer) {
    makeInputsStrict(server);
    server.registerTool(
      "check_updates",
      {
        title: "Check whether anything changed (call first, every reply)",
        description:
          "Der billigste Aufruf dieses MCP — rufe ihn zu Beginn JEDER Antwort auf. Liefert die aktuelle " +
          "Uhrzeit (generatedAt, timezone) und ein `stateToken`. Gib beim nächsten Aufruf das zuletzt " +
          "erhaltene Token als `since` mit: `changed` sagt dann, ob sich der Zustand des Subs seither " +
          "geändert hat, `changedAreas` wo (entries, lockRequests, inspections, orgasm, tasks, offenses, " +
          "goals, weight, devices, box, context, settings) und wann zuletzt. Gezählt wird JEDE Änderung, " +
          "egal von wem — Sub, Keyholder, automatische Abläufe, Box-Ereignisse. Nicht gezählt: Akku- und " +
          "Sync-Meldungen der Box, Konto- und Anzeige-Einstellungen. `changed: null` = kein gültiges " +
          "`since` (erster Aufruf oder fremdes Token): behandle dann alles, was du aus diesem Chat weisst, " +
          "als ungeprüft. Bei `changed: true` lies die genannten Bereiche neu (z.B. inspections → " +
          "list_inspections oder keyholder_dashboard), bevor du antwortest. Deine EIGENEN Schreibzugriffe " +
          "zählen ebenfalls: sie erscheinen beim nächsten Aufruf als Änderung ihres Bereichs (am Zeitpunkt " +
          "`lastChangeAt` erkennbar). Das ist Absicht — NUR diese Antwort trägt ein `stateToken`, weil nur sie " +
          "zugleich sagt, was sich geändert hat; ein Token, das still eine fremde Änderung mit abdeckte, " +
          "liesse sie dich übersehen.",
        inputSchema: {
          since: z.string().max(200).optional().describe("Das `stateToken` aus der letzten Antwort. Beim ersten Aufruf weglassen."),
        },
      },
      (args) => runTool("check_updates", (username) => checkUpdates(username, args.since)),
    );

    server.registerTool(
      "list_entries",
      {
        title: "List raw entries (full detail)",
        description:
          "Returns the raw entry timeline with ALL per-entry detail needed to understand the " +
          "full situation: each entry's type, timestamp, free-text note/comment, opening reason " +
          "(oeffnenGrund), orgasm type (orgasmusArt), control code, code verification status, device, " +
          "the device-check (deviceCheck: was the locked device recognised in the control photo — " +
          "status pending/ok/wrong/missing/not_checked — wrong NUR mit benanntem detected, sonst not_checked; " +
          "pending = the recognition is still running, ask again in a few minutes, do NOT read it as a result), " +
          "why the code verification did not match (verifikationFailure: reason + what was read — the only way " +
          "to tell an unreadable code from a wrong one when verifikationStatus is null), " +
          "whether a photo exists (+ its EXIF capture time), whether a key-box photo exists (hasBoxImage), " +
          "for locks with a sealed key-box code photo whether the code was changed since the last one " +
          "(codeChange: first/different/same/uncertain, pending = still checking, error = check failed — same/uncertain also reach the keyholder inbox; " +
          "the digits are never available, only the verdict), " +
          "the entry id (the address get_image takes) and whether the time was back-/post-dated. " +
          "Newest first. Use this for the narrative context that the aggregate tools (keyholder_dashboard, " +
          "get_session, get_offenses) leave out.",
        inputSchema: {
          type: z.enum(VALID_TYPES).optional().describe("Filter by entry type. Omit for all types."),
          limit: z.number().int().min(1).max(200).optional().describe("Max rows to return (default 50)."),
        },
      },
      (args) => runTool("list_entries", (username) => listEntries(username, args)),
    );

    server.registerTool(
      "list_inspections",
      {
        title: "List the inspection history",
        description:
          "The inspection log for this user, newest first — the same list the keyholder sees in the UI. " +
          "Each row: status (open, overdue, scheduled, fulfilled, late, missed, withdrawn, selfcontrol — " +
          "selfcontrol = the user submitted a check nobody asked for), what was to be inspected, your " +
          "instruction, the deadline, when he submitted, and how the photo check went (verification, " +
          "verificationReason, deviceCheck). Use it to see how he responded to earlier inspections; " +
          "keyholder_dashboard shows only the one that is open right now, get_offenses only the missed ones. " +
          "Randomly scheduled auto-inspections stay hidden until they trigger — their unpredictability is " +
          "the point.",
        inputSchema: {
          limit: z.number().int().min(1).max(200).optional().describe("Max rows to return (default 20)."),
          status: z.array(z.enum(["open", "overdue", "scheduled", "fulfilled", "late", "missed", "withdrawn", "selfcontrol"]))
            .optional().describe("Only these states. Omit for all."),
        },
      },
      (args) => runTool("list_inspections", (username) => listInspections(username, args)),
    );

    server.registerTool(
      "list_device_references",
      {
        title: "List a device's reference images",
        description:
          "The images the photo recognition uses to identify this device. Read this before you judge a " +
          "deviceCheck: a device with NO references is never recognised — that is a missing basis, not a " +
          "suspicion. The image itself is not returned, and you will usually not be able to look at it " +
          "either: get_image only serves entries from the last 24h, while references are curated older " +
          "material. sourceEntryId still tells you WHICH lock a reference came from.",
        inputSchema: {
          deviceName: z.string().describe("Device name as in get_devices."),
        },
      },
      (args) => runTool("list_device_references", (username) => listReferences(username, args)),
    );

    server.registerTool(
      "explain_model",
      {
        title: "Explain the tracker model & dependencies",
        description:
          "Returns a plain-language reference (German) of how the tracker's concepts interrelate — " +
          "lock & Sperrzeit, Reinigung (cleaning) incl. maxPausesPerDay (a COUNT per calendar day, not " +
          "minutes), device switches (which run through the cleaning path and consume the cleaning " +
          "quota), the Strafbuch detected-vs-punished distinction, box control, and keyholder notes. " +
          "Read this whenever a field or rule is unclear — it prevents the common misreadings (e.g. " +
          "treating a detected offense as a punishment, or maxPausesPerDay as minutes).",
        inputSchema: {},
      },
      () => ({ content: [{ type: "text" as const, text: MCP_MODEL_DOC }] }),
    );

    // ── MCP V2 READ tools — abgeleitete Wahrheit (Segmente), strukturierte Notes, Geräte-Metadaten ──
    server.registerTool(
      "get_session",
      {
        title: "Get session(s) with segments + deviceBreakdown (all categories)",
        description:
          "Die KORREKTE Antwort auf 'welches Gerät war Session X'. Über ALLE Kategorien: eine KG-Session " +
          "zerfällt an REINIGUNG-Öffnungen in Segmente (pro Segment GENAU EIN Gerät); Trage-Sessions der " +
          "übrigen Kategorien (Plug, Halsband, Knebel) haben genau ein Segment und das deklarierte Gerät. " +
          "Liefert pro Session `category`, `deviceBreakdown` (Stunden je Gerät), `segments[]` (declared vs. " +
          "bild-verifiziertes Gerät + `deviceConfidence`: declared|undeclared|image-confirmed|" +
          "image-conflict|cluster-ambiguous — undeclared = KEIN Gerät angegeben, kein Vergehen), inline " +
          "verknüpfte Notes (explain_model) und `dataQualityFlags` (z.B. declared≠verified oder " +
          "undeclared). Ohne sessionId werden die neuesten Sessions " +
          "aufgelistet — mit `category` nur die einer Kategorie. Zeiten als ISO-8601 mit Offset.",
        inputSchema: {
          sessionId: z.string().optional().describe("Eine bestimmte Session (Lock-Entry-id). Omit = neueste auflisten."),
          category: z.string().optional().describe('Nur Sessions dieser Kategorie (Name, z.B. "KG" oder "Plug"). Omit = alle.'),
          limit: z.number().int().min(1).max(50).optional().describe("Max. Sessions beim Auflisten (default 10)."),
        },
      },
      (args) => runTool("get_session", (u) => getSession(u, args)),
    );

    server.registerTool(
      "query_notes",
      {
        title: "Query keyholder notes (v2, structured + linked)",
        description:
          "MCP V2 — Notes v2 gefiltert nach type (" + NOTE_TYPES.join("|") + "), status (active|superseded|" +
          "archived|all), pinned, kg oder verknüpftem Objekt (entityType/entityId). Default: nur aktive, " +
          "gepinnte oben. Jede Note trägt source/confidence (Nutzer-Fakt vs. Schluss), doDont (für BOUNDARY) " +
          "und ihre refs (belegende Objekte). " +
          `Der Fliesstext steht per Vorgabe GEKÜRZT (je Notiz max. ${NOTE_TEXT_LIMIT} Zeichen, Marker ` +
          "textTruncated) — sonst sprengt der Einstiegs-Aufruf einer Sitzung (pinned+active) bei " +
          "gewachsener Doktrin das Ausgabe-Budget. Volltext: `id` für genau eine Notiz (kommt " +
          "unabhängig von ihrem Status) oder `textLimit: 0`. MCP-only.",
        inputSchema: {
          id: z.string().optional().describe("Genau diese Notiz — der Weg zum Volltext einer gekürzten Zeile. Ohne status-Angabe unabhängig vom Status."),
          type: z.enum(NOTE_TYPES).optional().describe("Filter nach Note-Typ."),
          status: z.enum(["active", "superseded", "archived", "all"]).optional().describe("Filter nach Status (default active; 'all' = alle)."),
          pinned: z.boolean().optional().describe("Nur gepinnte / nur ungepinnte."),
          kg: z.string().optional().describe("Filter auf KG/Gerät-Tag (exakt)."),
          entityType: z.enum(ENTITY_TYPES).optional().describe("Nur Notes, die an diesen Objekttyp hängen."),
          entityId: z.string().optional().describe("Zusammen mit entityType: nur Notes zu genau diesem Objekt."),
          limit: z.number().int().min(1).max(200).optional().describe("Max. Notes (default 50)."),
          textLimit: z.number().int().min(0).max(100_000).optional().describe(`Zeichen je Fliesstext (default ${NOTE_TEXT_LIMIT}); 0 = ungekürzt.`),
        },
      },
      (args) => runTool("query_notes", (u) => queryNotes(u, args)),
    );

    server.registerTool(
      "get_devices",
      {
        title: "Get devices with decision metadata + inline notes (v2)",
        description:
          "MCP V2 — Geräte-Inventar inkl. der Entscheidungs-Metadaten (explain_model): securityLevel " +
          "(SECURING|TRUST_ONLY; v.a. für sichernde Geräte wie KG oder Halsreif — null ist keine " +
          "Datenlücke), lookalikeClusterId (Mismatch INNERHALB eines Clusters ist nie ein " +
          "Vergehen), pullOffRisk (true = abstreifbar/unsicher, false = geprüft sicher, null = nie " +
          "beurteilt), material, bauform, healthFlags, retentionNotes, trackingEnabled (false = " +
          "Inventory-only-Kategorie, liefert per Design keine Sessions), referenceImages (BEWUSST nur die " +
          "Anzahl — die Bilder wertet der Server für deviceConfidence aus und sie sind via MCP nicht " +
          "abrufbar) — plus inline verknüpfte Notes. Archivierte Geräte sind per Default ausgeblendet. " +
          "`categories` listet ALLE Kategorien des Subs (unabhängig von den Geräte-Filtern) mit id, Regeln " +
          "und Zählungen — die ids braucht `upsert_device` für die Zuordnung. SCHREIBEN: Inventar (Name, " +
          "Beschreibung, Kategorie, Preis, Kontroll-Code-Pflicht) mit `upsert_device`, Beurteilungs-" +
          "Metadaten (inkl. archived) mit `set_device_meta`, Kategorien mit `upsert_category`; " +
          "`delete_device`/`delete_category` räumen weg.",
        inputSchema: {
          deviceId: z.string().optional().describe("Nur dieses eine Gerät (per id) zurückgeben."),
          includeNotes: z.boolean().optional().describe("Inline-Notes mitliefern (Default true). false spart den teuersten Teil des Calls."),
          includeArchived: z.boolean().optional().describe("Auch archivierte (ausgemusterte) Geräte mitliefern (Default false)."),
        },
      },
      (args) => runTool("get_devices", (u) => listDevicesV2(u, args)),
    );

    server.registerTool(
      "keyholder_dashboard",
      {
        title: "Keyholder dashboard (one call answers ~90%)",
        description:
          "MCP V2 — DER Einstiegs-Call: WICHTIG: keyholderInstructions (erstes Feld) sind die " +
          "verbindlichen Freitext-Regeln des menschlichen Keyholders — vor jeder Direktive lesen und " +
          "befolgen, nicht nur zur Kenntnis nehmen. Ausserdem: currentRun vs. Personal Best, was JETZT " +
          "getragen wird (KG + alle Kategorien), nextRelevant (offene Kontrolle / aktive Sperrzeit inkl. " +
          "cleaningAllowed = erlaubt die Sperre Reinigungsöffnungen? / offenes Orgasmus-Fenster), " +
          "Ziele + Adhärenz (Tag/Woche/Monat-Erfüllung), offene Vergehen (Top 5), gepinnte " +
          "standingDirectives + boundaries (fallen nie aus einem Recency-Fenster), scheduledDirectives " +
          "(vom Keyholder TERMINIERTE, noch nicht ausgelöste lock_request/lock_period/manuelle inspection — " +
          "für den Sub noch unsichtbar, via `withdraw` stornierbar; Auto-Kontrollen bewusst NICHT enthalten), BoxState, HealthHold, " +
          "dataDiscrepancies (echte Bild-Diskrepanzen als Hinweis, KEINE Vergehen; cluster-interne " +
          "Verwechslungen ausgeblendet) und currentRun.todayIncludesPriorSession (today enthält Anteil " +
          "einer früheren Session → ≠ Lauf-Dauer). currentRun.since = Lauf-Anfang (deckt sich mit " +
          "durationHours); currentRun.currentSegmentSince/currentSegmentDurationHours = Beginn und Dauer " +
          "des AKTUELLEN Segments, weichen bei Reinigungspausen von since/durationHours ab (A-01). " +
          "ACHTUNG bei wornNow: `deviceName` nennt das Gerät des aktuellen SEGMENTS, `since`/" +
          "`durationHours` messen den ganzen LAUF — nach einem Gerätewechsel in einer Pause gehören die " +
          "beiden NICHT zusammen. Die zum Gerät passende Uhr ist `deviceSince`/`deviceDurationHours`. " +
          "Zeiten durchgängig ISO-8601 mit Offset. Nutze die " +
          "Deep-Views (get_session, device_stats, records, denial_trend, get_offenses) nur für Details. " +
          `standingDirectives/boundaries stehen hier GEKÜRZT (je Notiz max. ${NOTE_TEXT_LIMIT} Zeichen ` +
          "Fliesstext, erkennbar an textTruncated; doDont bleibt vollständig) — den Volltext holt query_notes mit `id` oder `textLimit: 0`.",
        inputSchema: {
          includeNotes: z.boolean().optional().describe(
            "Gepinnte standingDirectives/boundaries mitliefern (Default true). false lässt sie ganz " +
            "weg und nennt die Zahl in notesOmitted — nur nutzen, wenn die Antwort sonst zu gross " +
            "wird, denn die Grenzen sind vor jeder Direktive zu lesen.",
          ),
        },
      },
      (args) => runTool("keyholder_dashboard", (u) => keyholderDashboard(u, args)),
    );

    server.registerTool(
      "device_stats",
      {
        title: "Per-device wear statistics (from sessions)",
        description:
          "Pro Gerät aus SESSIONS (nicht Labels): sessionCount, total/avg/median/min/max-Stunden, längste " +
          "einzelne Session (maxHours) und zuletzt getragen. sessionCount zählt, wie oft ein Gerät GETRAGEN " +
          "wurde — eine Reinigungspause trennt nicht (ein durchgehend getragenes KG bleibt EINE Session). " +
          "Vorberechnet — keine Rekonstruktion aus Rohdaten nötig. `devices` enthält nur echte Geräte; " +
          "KG-Zeiten ohne Geräte-Zuordnung stehen separat in `unassigned` (Projektgeschichte, kein Gerät). " +
          "Nie getragene Geräte (auch Inventory-only-Kategorien, trackingEnabled=false) fehlen hier ganz — " +
          "Abwesenheit ist keine Nichtnutzung; Inventar-Wahrheit ist get_devices.",
        inputSchema: {},
      },
      () => runTool("device_stats", deviceStats),
    );

    server.registerTool(
      "records",
      {
        title: "Records & personal bests",
        description:
          "MCP V2 — längster Lauf (interruption-bereinigt) als Personal Best, aktueller Lauf + % vom PB, " +
          "Tage seit Rekord, Stunden seit letztem Orgasmus und längste orgasmusfreie Strecke. " +
          "longestRunHours ist eine SESSION-Bruttosumme über Segmente/Geräte hinweg (Reinigungspausen " +
          "raus, Gerätewechsel NICHT getrennt) — für die ehrliche Dauertrage-Marke " +
          "longestUnbrokenSegmentHours nutzen (längstes EINZELNES abgeschlossenes Segment, ein Gerät, " +
          "keine Pause darin) + currentUnbrokenSegmentHours/currentUnbrokenVsBestPct fürs laufende " +
          "Segment (A-14). Vorberechnet.",
        inputSchema: {},
      },
      () => runTool("records", records),
    );

    server.registerTool(
      "period_summary",
      {
        title: "Period summary (day/week/month) + goal fulfillment",
        description:
          "MCP V2 — Tag/Woche/Monat/Jahr-Tragestunden für KG und je Kategorie inkl. Ziel-Erfüllung (pct). " +
          "Eine Quelle für die Adhärenz-Frage. Liegt eine Zielgrenze (Beginn/Ende einer Vorgabe) INNERHALB " +
          "einer Periode, wird diese Periode GAR NICHT bewertet: goal<Periode>H und <periode>Pct sind beide " +
          "null, goalChangedInPeriod.<periode> ist true. Ist-Stunden der ganzen Periode gegen ein Ziel für " +
          "einen Teil davon ergäbe keine Aussage — auch nicht, wenn man beide Rohwerte selbst " +
          "nebeneinanderlegt. Die IST-Stunden daneben gelten weiter; beurteile in dem Fall diese. " +
          "Nimmt KEINE Parameter — granularity/periods gibt es nicht, ein Aufruf damit schlägt fehl statt " +
          "sie still zu ignorieren.",
        inputSchema: {},
      },
      () => runTool("period_summary", periodSummary),
    );

    server.registerTool(
      "denial_trend",
      {
        title: "Denial / orgasm interval trend",
        description:
          "MCP V2 — Entsagungs-Entwicklung mit DATEN statt Kopfrechnen: currentStreakH (seit letztem " +
          "Orgasmus), longestDenialH, avgIntervalH + recentAvgIntervalH (Mittelwerte, informativ) + " +
          "trendRising (steigt die Entsagung? MEDIAN-Vergleich jüngstes 3er-Fenster vs. Rest, toleriert " +
          "GENAU EINEN Ausreisser im Fenster, nicht zwei; null bei <8 Intervallen insgesamt statt " +
          "einer vorgetäuschten Aussage — A-10, MCP-Befundliste 2026-07-17), recentWindowN (Grösse " +
          "des Fensters) + trendConfidence (low<8/medium<15/high — grobe Datenlage-Einschätzung, " +
          "kein Signifikanztest), und orgasmHistory[] (Zeitpunkt, Intervall zum vorigen, Geräte-Kontext).",
        inputSchema: {
          limit: z.number().int().min(1).max(500).optional().describe("Nur die letzten N Orgasmen in orgasmHistory."),
        },
      },
      (args) => runTool("denial_trend", (u) => denialTrend(u, args)),
    );

    server.registerTool(
      "get_offenses",
      {
        title: "Discipline ledger (unified offense list)",
        description:
          "MCP V2 — vereinheitlichtes Disziplin-Ledger: alle erkannten Vergehen (" + OFFENSE_TYPES.join(", ") + ") als EINE Liste mit " +
          "status (open|judged), judgment, Folge (consequence) und Kontext + inline Notes. Bei wrong_device " +
          "kommt der Cluster-Kontext des getragenen Geräts mit (possiblyClusterInternal) — Cluster-interne " +
          "Mismatches sind nie ein echtes Vergehen; urteile via judge_offense. Filter optional — die " +
          "Zähler (detectedOffenseCount/openOffenseCount/pendingPenaltyCount) bleiben UNGEFILTERTE Gesamtstände.",
        inputSchema: {
          type: z.enum(OFFENSE_TYPES).optional().describe("Nur diesen Vergehenstyp."),
          openOnly: z.boolean().optional().describe("Nur die Zeilen, die openOffenseCount zählt: unbeurteilt ODER bestraft mit unerledigter Strafe. Nur die unbeurteilten willst du? Antwort auf status === 'open' filtern."),
          from: z.string().optional().describe("ISO-8601 untere Grenze auf detectedAt."),
          to: z.string().optional().describe("ISO-8601 obere Grenze auf detectedAt."),
          limit: z.number().int().min(1).max(200).optional().describe("Neueste zuerst, dann auf limit gekürzt."),
        },
      },
      (args) => runTool("get_offenses", (u) => getOffenses(u, args)),
    );

    server.registerTool(
      "get_context",
      {
        title: "Get life context (recurring + appointments + health hold)",
        description:
          "MCP V2 — Kontext um das echte Leben (explain_model): aktiver HealthHold (Gesundheits-Zurückhaltung), " +
          "die Einstellungen der AUTOMATISCHEN Kontrollen (autoInspections: active/perDayMin/perDayMax/Schlaf-Fenster/" +
          "Fristen/Auslöse-Fenster — geändert werden sie mit `set_auto_inspections`), die Reinigungs-Regeln (cleaning: allowed/" +
          "maxMinutesPerBreak/maxPausesPerDay/usedToday/windows/windowOpenNow/windowsBinding/" +
          "windowsBindingReason/openingAllowedNow — geändert werden sie mit `set_cleaning`; windows binden NUR während einer aktiven Sperrzeit, " +
          "die Reinigen erlaubt; openingAllowedNow beantwortet direkt, ob JETZT eine Reinigungsöffnung " +
          "erlaubt ist, statt windows/windowOpenNow selbst zu verrechnen), die geltenden Vergehens-Regeln " +
          "(offenseRules: welche Arten bei diesem Sub zählen — off/on, bei unauthorized_orgasm zusätzlich " +
          "lockedOnly/always — umgelegt werden sie mit `set_offense_rules`, und zwar mehrere Arten in EINEM " +
          "Aufruf: zusammen sind sie eine Entscheidung, und die Regel-Historie bekommt einen Zeitpunkt statt " +
          "mehrerer. `manual_offense` fehlt in der Liste und ist als einzige Art nicht schaltbar), der wiederkehrende " +
          "Kontext (HO-Tage, Bürotage, Pilates …, weekday 0=So..6=Sa, deviceFree; ordinal/ordinalLabel " +
          "grenzt monatliche Slots ein — z.B. 'erster Mittwoch im Monat') und anstehende Termine " +
          "(per Default ab jetzt, geräte-frei-Flag). Für die Planung von Ankern/Kontrollen. " +
          "appointmentsFrom/-To öffnen vergangene Termine (lesbar UND via upsert_appointment(id) korrigierbar).",
        inputSchema: {
          appointmentsFrom: z.string().optional().describe("ISO-8601 untere Grenze für appointments (Default: jetzt)."),
          appointmentsTo: z.string().optional().describe("ISO-8601 obere Grenze für appointments (optional)."),
        },
      },
      (args) => runTool("get_context", (u) => getContext(u, args)),
    );

    server.registerTool(
      "timeline",
      {
        title: "Unified event timeline",
        description:
          "MCP V2 — alle Ereignisse auf EINER Zeitachse (chronologisch): lock/unlock (KG), wear_begin/" +
          "wear_end (Kategorien), control (Kontrolle + deviceCheck), orgasm (+ Art). Mit from/to-Filter " +
          "(ISO 8601) und limit (behält die jüngsten).",
        inputSchema: {
          from: z.string().optional().describe("Nur Ereignisse ab diesem Zeitpunkt (ISO 8601)."),
          to: z.string().optional().describe("Nur Ereignisse bis zu diesem Zeitpunkt (ISO 8601)."),
          limit: z.number().int().min(1).max(1000).optional().describe("Max. Ereignisse (default 200, jüngste)."),
        },
      },
      (args) => runTool("timeline", (u) => timeline(u, args)),
    );

    server.registerTool(
      "get_action_log",
      {
        title: "Keyholder action log (audit + goal-change history)",
        description:
          "Append-only Audit ALLER mutierenden Aktionen (V1 wie V2, seit B-03 — vorher nur V2) mit reason + " +
          "decisionSource (agent|user-stated; umbenannt von source, kollidierte mit args.source) + actorLabel: was hat welche " +
          "Instanz wann mit welcher Begründung entschieden. Die nächste Instanz erbt Entscheidungen samt " +
          "Begründung. Für die AUTORITATIVE Ziel-Historie (auch UI-gesetzte Ziele) list_training_goals " +
          "nutzen; dieses Log liefert nur das Warum/Wann der MCP-Änderungen (filter tool=\"set_training_goal\"). " +
          "Achtung: `reason`-Texte hier sind wie Notes NICHT für den Sub gedacht — beim Formulieren keinen " +
          "Note-Inhalt verbatim wiederholen, der geheim bleiben soll.",
        inputSchema: {
          tool: z.string().optional().describe("Nur Aktionen dieses Tools (z.B. set_training_goal)."),
          from: z.string().optional().describe("Ab Zeitpunkt (ISO 8601)."),
          to: z.string().optional().describe("Bis Zeitpunkt (ISO 8601)."),
          limit: z.number().int().min(1).max(500).optional().describe("Max. Einträge (default 100)."),
        },
      },
      (args) => runTool("get_action_log", (u) => getActionLog(u, args)),
    );

    server.registerTool(
      "get_box_state",
      {
        title: "Heimdall box state (hardware enforcement)",
        description:
          "MCP V2 — Zustand der elektronischen Schlüsselbox (explain_model): locked (SOLL: soll die Box zu sein), " +
          "reportedLocked (IST: war sie beim letzten Sync wirklich zu; kann vom SOLL abweichen — 'soll " +
          "zu, steht offen und wartet auf Knopf/USB', denn zufahren tut die Box nur mit jemandem am " +
          "Gerät; null = noch keine IST-Meldung, dann gilt das SOLL), lockUntil, battery, charging, " +
          "lastSeen (letzter Sync). hardwareEnforced ist die EINE ehrliche Vollstreckungs-Antwort — " +
          "hält die Box den Schlüssel gerade fest, UNABHÄNGIG davon, ob sie online ist (der zuletzt " +
          "gemeldete Zustand gilt, bis die Box etwas anderes meldet). true nur, wenn das IST zu meldet " +
          "UND keyInBox!==false UND !openArmed UND !staleLock. Ist hardwareEnforced false, nennt genau " +
          "EIN Feld das WARUM: locked:false (soll offen), reportedLocked:false (steht offen), " +
          "keyInBox:false (Ehrensache, Schlüssel beim Sub), openArmed:true (zu, aber ein Knopfdruck vom " +
          "Offen entfernt) oder staleLock:true. openArmed = die Öffnung ist SCHARFGESTELLT: Frist " +
          "verstrichen oder SOLL offen — seit FW 0.2.34 öffnet die Box dann nicht mehr von selbst, " +
          "sondern beim nächsten Knopf/USB-Kontakt, ohne weitere Prüfung. staleLock = die Box hat sich " +
          "seit dem letzten Sync per Offline-Failsafe (nach offlineOpenHours ohne Sync) selbst " +
          "geöffnet — der einzige verbliebene deterministische Selbst-Öffner neben Akku-Not; passiert " +
          "auch offline, „online\" spielt bewusst keine Rolle. " +
          "keyInBox = Deklaration des Subs beim laufenden Verschluss: false heisst, der Schlüssel liegt " +
          "NICHT in der Box (er trägt ihn bei sich, z.B. auf Reise) — dann hat die Box bewusst kein lock " +
          "bekommen, und das ERKLÄRT ein hardwareEnforced:false, das sonst wie eine Box-Störung aussieht. " +
          "null = nicht erklärt oder nicht verschlossen, also KEIN 'nein'. " +
          "keySecured beantwortet direkt, was eine Alleinzeit-Vorgabe verlangt (Käfig zu UND " +
          "Schlüssel drin): reportedLocked===true && keyInBox===true && !staleLock — beide MÜSSEN " +
          "explizit true sein UND die Box darf sich nicht seit dem letzten Sync selbst geöffnet " +
          "haben, kein Fallback auf locked wie bei hardwareEnforced. Nicht selbst aus " +
          "reportedLocked+keyInBox zusammenrechnen (A-06, MCP-Befundliste 2026-07-17). " +
          "failsafeWarnings = VORWARNUNG vor einer autonomen Selbst-Öffnung, fertig gerechnet: " +
          "offlineOpen (Funkstille — hoursOffline, thresholdHours = das Fenster der Box, hoursLeft, " +
          "dueAt) und lowBatteryOpen (percent, opensAtPercent). severity info/warn/due bei " +
          "offlineOpen, nur warn/due bei lowBatteryOpen; due heisst, die Not-Öffnung ist erfolgt ODER " +
          "steht unmittelbar bevor. [] heisst 'kein Anlass ODER keine Datenbasis' — eine nie " +
          "gesynchronisierte Box und eine Alt-Zeile ohne gemeldete Schwellen schweigen ebenfalls, " +
          "Stille ist also kein Beleg für Ungefährlichkeit. Verhindern " +
          "lässt sie sich NUR, indem rechtzeitig jemand für Netz bzw. Strom sorgt — wenn hier etwas " +
          "steht, gehört es dem Sub gesagt. ACHTUNG: hardwareEnforced/keySecured/staleLock kennen nur " +
          "den Funkstille-Öffner; ein lowBatteryOpen:due kann neben hardwareEnforced:true stehen — " +
          "dann gilt die Warnung. " +
          "boxState:null = keine Box registriert. Auch im keyholder_dashboard enthalten.",
        inputSchema: {},
      },
      () => runTool("get_box_state", getBoxState),
    );

    // ── WRITE tools — keyholder directives (require an admin OAuth token; act on MCP_USERNAME) ──
    // All write tools MUST respect the human keyholder's rules in keyholder_dashboard.keyholderInstructions.
    const KEYHOLDER_BASE =
      " Keyholder action (requires an admin OAuth token). Execute directly — NO confirmation step is " +
      "required or enforced; act on your own judgement per the human keyholder's rules in " +
      "keyholder_dashboard.keyholderInstructions. Do not ask the user to confirm before calling this. " +
      "`reason` is REQUIRED (audit log, see get_action_log). `dryRun:true` previews the effective " +
      "arguments and the rules checkable without committing — NOT a full state check (that runs only " +
      "on the real commit) and not logged to get_action_log.";
    // B-03: Pflichtfeld für ALLE Write-Tools (V1 wie V2) — dieselbe Instanz für beide, damit die
    // Beschreibung nicht zweimal gepflegt wird. V1-Tools werfen ohne reason in runWriteTool; V2 wirft
    // in executeWrite (writeFramework.ts).
    const reasonField = z.string().min(1).describe("REQUIRED: why you're doing this (audit log, get_action_log).");
    // K-01 (leichte Variante): dryRun für alle 12 V1-Tools — zeigt die effektiven Argumente + die
    // hier prüfbaren Regeln (mcpWrite.ts), OHNE zu committen. Bewusst EIGENES Feld statt des V2-
    // `dryRunField` weiter unten: die V2-Vorschau prüft den vollen Service-Zustand (executeWrite
    // ruft dieselbe preview()-Logik wie apply()); die V1-Vorschau tut das NICHT (siehe Docblock in
    // mcpWrite.ts) — dieselbe Beschreibung für beide zu verwenden würde das V2-Versprechen aufweichen.
    const dryRunFieldV1 = z.boolean().optional().describe("true = nur Vorschau, NICHT committen. Prüft Argument-Auflösung + die hier verfügbaren Regeln — NICHT alle service-internen Zustandsprüfungen (die laufen erst beim echten Commit).");
    // Ein geklemmtes Zahlen-Feld der Settings-Tools: Schema-Grenzen UND der Bereich im Text kommen aus
    // DERSELBEN `NumberRange`. Vorher stand der Bereich nur im Text, während das Schema alles bis zur
    // Integer-Grenze zuliess — ein Client sah die echten Grenzen nicht und verliess sich auf den
    // stillen Clamp im Service. Über diese Helferin können die beiden nicht mehr auseinanderlaufen.
    // Damit lehnt der MCP-Pfad ab, wo der Service klemmen würde; der Admin-Formular-Pfad klemmt
    // weiterhin still (er hat kein Schema, sein Eingabefeld begrenzt schon beim Tippen). Nicht jedes
    // Zahlenfeld passt hier hinein: `delayMinutes` etwa hat mit 0/weggelassen zwei Sonderwerte
    // AUSSERHALB seines Bereichs und nennt ihn deshalb weiter nur im Text.
    const rangeField = (range: NumberRange, text: string, extra = "") =>
      z.number().int().min(range.min).max(range.max).optional().describe(`${text} (${range.min}–${range.max}).${extra}`);
    // „An welchen Wochentagen" als ISO-Liste — die Aussenform der Masken aus `weekdays.ts`, viermal
    // gebraucht (Reinigungs-Fenster, Wiege-Fenster, Plan-Tage, Tages-Ausnahmen). Die Vertrags-Sätze
    // stehen damit EINMAL: viermal ausgeschrieben widerspricht sich eine Fassung irgendwann der
    // Prüfung, die `weekdayMaskValid` tatsächlich anstellt.
    const weekdayDaysField = (what: string) =>
      z.array(z.number().int().min(1).max(7)).optional().describe(
        `${what}, ISO numbers (1 = Monday … 7 = Sunday). Omit = every day. ` +
        "An empty list is rejected: a rule that never applies is not a rule.",
      );
    // Notifizierende Keyholder-Tools (Lock/Periode/Orgasmus …) → Notify-Versprechen.
    const KEYHOLDER_NOTE = KEYHOLDER_BASE + " The user is notified by e-mail + push.";
    // Tools, die auch auf TERMINIERTE (noch nicht ausgelöste) Direktiven wirken: dort schweigt der
    // Tracker. Eine geplante Direktive ist für den Sub unsichtbar; sie zu melden verriete sie — genau
    // das, was die Terminierung verhindern soll.
    const SCHEDULED_SILENT =
      " NOTE: if the directive is still SCHEDULED (not yet triggered), the user is NOT notified — " +
      "they never learned it existed, and telling them now would disclose it. The response says which " +
      "case applied.";
    // STILLE Keyholder-Tools → KEIN aktiver Notify (weder E-Mail noch Push). Nur die
    // notifizierenden Aktionen (Lock, Lock-Periode, Inspektion, Orgasmus) senden eine Nachricht.
    const KEYHOLDER_SILENT = KEYHOLDER_BASE + " The user is NOT notified (no e-mail/push).";
    // Für alle Tools mit delayMinutes/scheduledAt (request_lock, set_lock_period, request_inspection,
    // request_orgasm, create_task):
    // der Trigger-Zeitpunkt selbst darf dem Sub nie mitgeteilt werden (nicht in message/comment, nicht
    // im Gespräch) — sonst ist der Überraschungseffekt der Terminierung hinfällig.
    // Beide Edit-Tools teilen die Zielwahl (`pickEditTarget`) — und damit auch ihre Beschreibung.
    // Vorher stand die Regel in beiden Tool-Texten und beiden id-Feldern, also viermal.
    const MULTI_OPEN_NOTE = (what: string) =>
      ` More than one ${what} can be open at once; with more than one open, id is REQUIRED and the ` +
      `error names the candidates. Any others stay untouched and are named in the answer.`;
    const editIdField = (what: string, source: string) =>
      z.string().optional().describe(`Which ${what} to edit (id from ${source}). Optional only while exactly one is open.`);
    const NO_SCHEDULE_DISCLOSURE =
      " IMPORTANT: never disclose the scheduled trigger time (delayMinutes/scheduledAt) to the user — " +
      "not in the message/comment field, not in conversation. Revealing it defeats the point of scheduling.";

    server.registerTool(
      "request_lock",
      {
        title: "Request lock-up",
        description:
          "Asks the user to lock up within a deadline (creates a VerschlussAnforderung). An IMMEDIATE " +
          "request requires the user to be open right now; a SCHEDULED one may be queued while they are " +
          "still locked (if they are still locked when it triggers, it counts as fulfilled and its lock " +
          "period starts from the trigger time). Optionally enforce a " +
          "lock period after lock-up — either a minimum wearing duration (minDurationHours, relative to the " +
          "actual lock-up), an absolute end (lockUntilAt, fixed wall clock) or no end at all (lockIndefinite) " +
          "— plus a specific device. " +
          "Several lock requests can be open at once: a new one does NOT replace an existing one, and a " +
          "single lock-up fulfils all of them (use edit_lock_request to change one, withdraw with id to " +
          "cancel one). Can be scheduled/time-delayed so the user does not know exactly when it " +
          "strikes; the deadline then counts from the trigger time." + NO_SCHEDULE_DISCLOSURE + KEYHOLDER_NOTE,
        inputSchema: {
          deadlineHours: z.number().positive().optional().describe("Hours to lock up by, counted from when the request is triggered. Use this or deadlineAt."),
          deadlineAt: z.string().optional().describe("Absolute deadline (ISO 8601, must be in the future). Overrides deadlineHours."),
          minDurationHours: z.number().positive().optional().describe("Min wearing duration (h) enforced after lock-up via an auto lock period — counted from the actual lock-up. Mutually exclusive with lockUntilAt/lockIndefinite."),
          lockUntilAt: z.string().optional().describe("Absolute lock end (ISO 8601) enforced after lock-up — fixed wall clock, a late lock-up does NOT shift it. Mutually exclusive with minDurationHours/lockIndefinite."),
          lockIndefinite: z.boolean().optional().describe("Lock indefinitely after lock-up: the resulting lock period has no end until you lift it (edit_lock_period / withdraw). Mutually exclusive with minDurationHours/lockUntilAt."),
          cleaningAllowed: z.boolean().optional().describe("Let cleaning openings not break the resulting lock period. Only has an effect together with minDurationHours/lockUntilAt/lockIndefinite."),
          deviceName: z.string().optional().describe("Require a specific device by name."),
          message: z.string().optional().describe("Message shown to the user."),
          delayMinutes: z.number().optional().describe("Delay before the request reaches the user, in minutes. Omit/0 = immediate."),
          scheduledAt: z.string().optional().describe("Absolute send time (ISO 8601). Overrides delayMinutes. The user cannot see the request until then."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("request_lock", extra, args, (u) => mcpRequestLock(u, args)),
    );

    server.registerTool(
      "release_now",
      {
        title: "Unlock right now",
        description:
          "The opposite of a lock period, in one step: ends any running lock period, commands the box " +
          "to open, and records the opening — all with the same timestamp, so the opening does NOT " +
          "count as an unauthorized one. Only valid while the user is locked. Optionally opens an " +
          "orgasm window (a permission, not an obligation). This is not the emergency release: that " +
          "one lives in the box firmware and stays distinguishable in its log." + KEYHOLDER_NOTE,
        inputSchema: {
          allowOrgasm: z.boolean().optional().describe("Also open an orgasm window (GELEGENHEIT, a permission) for the next few hours."),
          note: z.string().optional().describe("Free text stored on the opening entry."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("release_now", extra, args, (u) => mcpReleaseNow(u, args)),
    );

    server.registerTool(
      "set_lock_period",
      {
        title: "Set lock period (Sperrzeit)",
        description:
          "Sets a lock period during which the user may not open (creates a SPERRZEIT). Only valid " +
          "when the user is currently locked. Provide untilAt or durationHours, or set indefinite=true. " +
          "Can be scheduled/time-delayed so it starts (and the user is notified) only later." + NO_SCHEDULE_DISCLOSURE + KEYHOLDER_NOTE,
        inputSchema: {
          untilAt: z.string().optional().describe("Lock until this absolute time (ISO 8601)."),
          durationHours: z.number().positive().optional().describe("Lock for this many hours. Counts from when the lock period starts (after any delay)."),
          indefinite: z.boolean().optional().describe("Lock indefinitely (no end). Overrides untilAt/durationHours."),
          cleaningAllowed: z.boolean().optional().describe("Allow cleaning openings without breaking the lock period."),
          message: z.string().optional().describe("Message shown to the user."),
          delayMinutes: z.coerce.number().optional().describe("Delay before the lock period starts/sends, in minutes. Omit/0 = immediate."),
          scheduledAt: z.string().optional().describe("Absolute start/send time (ISO 8601). Overrides delayMinutes."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_lock_period", extra, args, (u) => mcpSetLockPeriod(u, args)),
    );

    server.registerTool(
      "request_inspection",
      {
        title: "Request inspection (Kontrolle)",
        description:
          "Requests a photo inspection: e-mails the user a code they must show in a photo within a " +
          "deadline (default 4h). Targets the chastity device by default (requires the user to be " +
          "locked), or a wear category via `category` (requires a running wear session in it). One " +
          "inspection per target may be open at a time — a KG and a plug inspection can run in " +
          "parallel. Can be triggered time-delayed so the user does not know exactly when it strikes."
          + NO_SCHEDULE_DISCLOSURE + KEYHOLDER_NOTE,
        inputSchema: {
          deadlineHours: z.number().positive().optional().describe(`Deadline in hours (default ${INSPECTION_DEADLINE_DEFAULT_H}). Fractions allowed, e.g. 0.25 for 15 minutes. Counts from when the inspection is triggered.`),
          comment: z.string().optional().describe("Instruction shown to the user."),
          category: z.string().optional().describe('Target category, e.g. "Plug". Omit or "KG" for the chastity device. The possible targets are exactly what is locked or worn right now — see keyholder_dashboard.wornNow[].category.'),
          device: z.string().optional().describe("Target exactly this device instead of any device of the category. It must be the one currently locked/worn — take keyholder_dashboard.wornNow[].deviceDeclared, NOT deviceName (that one is the device recognised in the photo, which may differ)."),
          delayMinutes: z.coerce.number().optional().describe(
            `Delay before the code reaches the user. Omit for a random ${INSPECTION_RANDOM_DELAY.min}–${INSPECTION_RANDOM_DELAY.max} min delay; `
            + `0 = immediate; any other value is clamped to ${INSPECTION_DELAY_RANGE.min}–${INSPECTION_DELAY_RANGE.max} `
            + "(the response reports the effective value and flags a clamp).",
          ),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("request_inspection", extra, args, (u) => mcpRequestInspection(u, args)),
    );

    server.registerTool(
      "request_orgasm",
      {
        title: "Request / direct an orgasm",
        description:
          "Sets a keyholder orgasm directive with a time window. art=ANWEISUNG makes it mandatory " +
          "(a missed window becomes a Strafbuch offense); art=GELEGENHEIT is a permitted opportunity " +
          "(no penalty if unused). Optionally require a specific orgasm type, allow opening the device " +
          "during the window, and attach a message. Replaces any existing open directive (one active " +
          "at a time). The user is notified by e-mail + push." + KEYHOLDER_NOTE + NO_SCHEDULE_DISCLOSURE,
        inputSchema: {
          art: z.enum(["ANWEISUNG", "GELEGENHEIT"]).describe("ANWEISUNG = mandatory (penalty if missed); GELEGENHEIT = permitted opportunity (no penalty)."),
          beginsAt: z.string().optional().describe("Window start (ISO 8601). Default: now."),
          endsAt: z.string().optional().describe("Window end (ISO 8601). Use this or windowHours."),
          windowHours: z.number().positive().optional().describe("Window length in hours from beginsAt, when endsAt is omitted."),
          // Kein statisches Enum: die gültigen Arten sind pro Sub anpassbar (reasonsService). Der
          // Write-Service validiert `requiredType` gegen die effektive Liste des Ziel-Subs.
          requiredType: z.string().optional().describe(`Require a specific orgasm type (must be one of the sub's configured types; built-in defaults: ${ORGASMUS_ARTEN.join(", ")}). Omit = any orgasm counts.`),
          openingAllowed: z.boolean().optional().describe("Allow opening the device to perform the orgasm during the window (no lock break / penalty)."),
          delayMinutes: z.number().optional().describe("Delay before the directive reaches the user, in minutes. Omit/0 = immediate. Until it triggers the window does not apply: it grants no opening and cannot be fulfilled."),
          scheduledAt: z.string().optional().describe("Absolute send time (ISO 8601). Overrides delayMinutes. The user cannot see the directive until then."),
          message: z.string().optional().describe("Message shown to the user."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("request_orgasm", extra, args, (u) => mcpRequestOrgasm(u, args)),
    );

    server.registerTool(
      "set_training_goal",
      {
        title: "Set training goal (Vorgabe)",
        description:
          "Sets a wear-time goal (min hours per day/week/month) for KG or a named category. Without " +
          "validFrom the goal starts at the user's NEXT MIDNIGHT, not at the moment of the call — a goal " +
          "that begins mid-period splits that period and makes its fulfilment percentage meaningless. " +
          "Pass validFrom to schedule a later start, or to start mid-period on purpose; a period holding a " +
          "goal boundary is then not evaluated at all — target and percentage both null (see " +
          "period_summary.goalChangedInPeriod). " +
          "Goals are chained per category by start date, so a new goal automatically ends the current one " +
          "of that category at its start. At least one period target is required. " +
          "minPerDayHours is the daily minimum on EVERY day; weekdayExceptions override it on individual " +
          "weekdays (e.g. more on weekends, a rest day with hours:0). At least one period target OR one " +
          "weekday exception > 0 is required." + KEYHOLDER_SILENT,
        inputSchema: {
          category: z.string().optional().describe('Category name, e.g. "Plug". Omit or "KG" for the chastity device.'),
          minPerDayHours: z.number().nonnegative().optional().describe("Min hours on EVERY day (the base). weekdayExceptions override it per weekday."),
          minPerWeekHours: z.number().nonnegative().optional().describe("Min hours per week."),
          minPerMonthHours: z.number().nonnegative().optional().describe("Min hours per month."),
          minPerYearHours: z.number().nonnegative().optional().describe("Min hours per year."),
          weekdayExceptions: z.array(z.object({
            days: weekdayDaysField("Weekdays this exception applies to (omitting them makes it the new base for every day)"),
            hours: z.number().nonnegative().describe("Daily minimum on those weekdays; 0 = rest day (no target)."),
          })).optional().describe(
            "Per-weekday overrides of the daily minimum (max 7, one per weekday). The FIRST rule matching a " +
            "weekday wins, so put the specific one before the general one. A weekday with no rule keeps " +
            "minPerDayHours. hours:0 is a SET rest day, different from having no rule. `[]` clears them and " +
            "minPerDayHours applies every day again. On edit, omitting the field keeps the current exceptions.",
          ),
          validFrom: z.string().optional().describe("Goal start (ISO 8601, e.g. 2026-06-12). Omit to start at the user's next midnight — the next period boundary. Set it to schedule a goal in advance, or to start mid-period deliberately."),
          validUntil: z.string().optional().describe("Goal end (ISO 8601). Must be after validFrom. Omit for open-ended."),
          note: z.string().optional().describe("Note shown with the goal."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_training_goal", extra, args, (u) => mcpSetTrainingGoal(u, args)),
    );

    server.registerTool(
      "withdraw",
      {
        title: "Withdraw an open directive",
        description:
          "Withdraws the user's currently open lock request, active lock period, open inspection, or orgasm directive. " +
          "Also cancels SCHEDULED (not yet triggered) directives of the same kind — a lock_request/lock_period/" +
          "inspection whose scheduledFor is still in the future (see keyholder_dashboard.scheduledDirectives). " +
          "Without id this hits ALL open ones of that kind — since several lock requests can be open at once, " +
          "pass id to cancel exactly one. For lock_request/lock_period, a dryRun without id lists each open one " +
          "(id, status, message, dates) so you can see which to pick. " +
          "The response always names what actually went (withdrawnItems: id, status, dates, message, and the " +
          "code for inspections) — read it, the count alone does not tell you WHICH directives you took away. " +
          "target=inspection never touches an AUTOMATIC inspection that has not triggered yet — those are " +
          "deliberately hidden from you (see keyholder_dashboard.scheduledDirectives) and are not yours to " +
          "cancel; an automatic one that has already triggered is withdrawn like any other. " +
          "target=manual_offense takes back a hand-noted offense (record_offense, id required): it leaves " +
          "the Strafbuch but stays on record, and a judgment already passed on it is NOT undone " +
          "(judge_offense action:\"reopen\" does that)." +
          // KEYHOLDER_BASE statt KEYHOLDER_NOTE: das Notify-Versprechen gilt hier nicht mehr für ALLE
          // Ziele (manual_offense ist still), und ein Werkzeug, dessen Text beides behauptet, ist für
          // den Agenten schlechter als eines, das die Ausnahme benennt — dieselbe Wahl wie bei
          // judge_offense, dessen Aktionen sich ebenfalls unterschiedlich verhalten.
          KEYHOLDER_BASE +
          " The user is notified by e-mail + push — with ONE exception: target=manual_offense is silent " +
          "(a hand-noted offense was never shown to them in the first place)." +
          SCHEDULED_SILENT,
        inputSchema: {
          target: z.enum(["lock_request", "lock_period", "inspection", "orgasm_directive", "task", "manual_offense"]).describe("Which open directive to withdraw. `task` and `manual_offense` always need an id."),
          id: z.string().optional().describe("Withdraw exactly THIS directive (id from keyholder_dashboard.openLockRequests / scheduledDirectives / openTasks, or get_offenses.manualOffenses[].ref.id). Only for lock_request/lock_period/task/manual_offense."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("withdraw", extra, args, (u) => mcpWithdraw(u, args)),
    );

    server.registerTool(
      "judge_offense",
      {
        title: "Judge a detected offense",
        description:
          "Rules on a detected offense (from get_offenses). action=dismiss → no penalty (binding, " +
          "immediate); action=punish → records a free-text penalty (text, e.g. \"20 strokes\") — the " +
          "penalty is whatever you write, the field is dumb; action=complete → marks a recorded penalty " +
          "as carried out (closes the loop); action=reopen → undoes a prior judgment. An offense stays " +
          "relevant (openOffenseCount) until dismissed or its penalty is completed. Use the offense's " +
          "ref.id from get_offenses. If the wearer is to DO something the app can check (wear a device, " +
          "submit a photo), punish with create_task + offenseRef instead: that penalty closes itself once the " +
          "task is fulfilled, while a free-text one stays open until you complete it. The wearer can report a " +
          "free-text penalty as done — get_offenses shows it as judgment.reportedDoneAt; completing is still " +
          "yours." + KEYHOLDER_BASE + " On punish, the user is notified by e-mail + push; dismiss/complete/reopen are silent.",
        inputSchema: {
          ref: z.string().describe("The offense ref.id from get_offenses."),
          action: z.enum(["dismiss", "punish", "complete", "reopen"]).describe("dismiss = no penalty; punish = record a penalty; complete = mark penalty done; reopen = undo a prior judgment."),
          text: z.string().optional().describe("Free text: the penalty (required for punish, e.g. \"20 strokes\") or an optional reason (dismiss)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("judge_offense", extra, args, (u) => mcpJudgeOffense(u, args)),
    );

    server.registerTool(
      "record_offense",
      {
        title: "Note an offense by hand",
        description:
          "Records an offense the tracker cannot derive from entries — a broken agreement, rudeness, " +
          "anything that left no trace in the data. It is the ONLY offense type that is written down " +
          "instead of derived, and the only one no rule can switch off. It appears in get_offenses " +
          "(manualOffenses) like any other and is ruled on with judge_offense; recording it is NOT a " +
          "judgment and imposes no penalty by itself. A wrong note is taken back with " +
          "withdraw target:\"manual_offense\", never deleted." + KEYHOLDER_SILENT,
        inputSchema: {
          title: z.string().min(1).describe("What happened, in one sentence — the line it appears under in the Strafbuch."),
          occurredAt: z.string().optional().describe("When it happened (ISO 8601), NOT when you note it. Default: now. Must not be in the future."),
          description: z.string().optional().describe("Longer text (returned as `description` by get_offenses)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("record_offense", extra, args, (u) => mcpRecordOffense(u, args)),
    );

    server.registerTool(
      "list_training_goals",
      {
        title: "List training goals",
        description:
          "Lists training goals (KG + categories) with their id, status (active/scheduled/expired/deleted), " +
          "start/end dates, period targets, weekdayExceptions (per-weekday overrides of the daily minimum) and note. " +
          "Use the id with edit_training_goal / delete_training_goal. " +
          "Soft-deleted goals (deletedAt set, status:'deleted') are hidden by default — this IS the authoritative " +
          "goal history, including past ones, once includeDeleted:true is set.",
        inputSchema: {
          category: z.string().optional().describe('Filter by category name, e.g. "Plug". Omit for all.'),
          includeDeleted: z.boolean().optional().describe("Include soft-deleted goals (status:'deleted', deletedAt set). Default false."),
        },
      },
      (args) => runTool("list_training_goals", (u) => mcpListTrainingGoals(u, args)),
    );

    server.registerTool(
      "edit_training_goal",
      {
        title: "Edit a training goal",
        description:
          "Partial edit of a training goal by id (get the id from list_training_goals). Any omitted field keeps " +
          "its current value — send only what you want to change. At least one period target must remain set." + KEYHOLDER_SILENT,
        inputSchema: {
          id: z.string().describe("Goal id from list_training_goals."),
          category: z.string().optional().describe('Category name, e.g. "Plug" or "KG". Omit to keep current.'),
          minPerDayHours: z.number().nonnegative().optional().describe("Min hours per day. Omit to keep current."),
          minPerWeekHours: z.number().nonnegative().optional().describe("Min hours per week. Omit to keep current."),
          minPerMonthHours: z.number().nonnegative().optional().describe("Min hours per month. Omit to keep current."),
          minPerYearHours: z.number().nonnegative().optional().describe("Min hours per year. Omit to keep current."),
          weekdayExceptions: z.array(z.object({
            days: weekdayDaysField("Weekdays this exception applies to (omitting them makes it the new base for every day)"),
            hours: z.number().nonnegative().describe("Daily minimum on those weekdays; 0 = rest day (no target)."),
          })).optional().describe(
            "Per-weekday overrides of the daily minimum (max 7). REPLACES the whole list; `[]` clears them. " +
            "Omit to keep the current exceptions. The first rule matching a weekday wins; hours:0 is a rest day.",
          ),
          validFrom: z.string().optional().describe("Goal start (ISO 8601). Omit to keep current."),
          validUntil: z.string().optional().describe("Goal end (ISO 8601). Must be after validFrom. Omit to keep current."),
          note: z.string().optional().describe("Note shown with the goal. Omit to keep current."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_training_goal", extra, args, (u) => mcpEditTrainingGoal(u, args)),
    );

    server.registerTool(
      "delete_training_goal",
      {
        title: "Delete a training goal",
        description:
          "Soft-deletes a training goal by id (get the id from list_training_goals). The goal is hidden from " +
          "list_training_goals but kept for history — pass includeDeleted:true there to see it again." + KEYHOLDER_SILENT,
        inputSchema: {
          id: z.string().describe("Goal id from list_training_goals."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("delete_training_goal", extra, args, (u) => mcpDeleteTrainingGoal(u, args)),
    );

    server.registerTool(
      "set_cleaning",
      {
        title: "Set cleaning (Reinigung) rules",
        description:
          "Sets the cleaning-pause rules: whether short cleaning openings are allowed at all, the max minutes " +
          "per pause, the max pauses per day (0 = unlimited), and the daily time windows in which cleaning is " +
          "permitted. Only provided fields change; read the current values from get_context.cleaning first. " +
          "`windows` REPLACES the whole list (that is how a window is retimed, added or deleted) — pass every " +
          "window you want to keep, not just the new one. `windows:[]` clears them, which does NOT forbid " +
          "cleaning: with no windows it is simply no longer tied to a time of day. Once ANY window exists, a " +
          "weekday none of them covers is closed all day — that is how you forbid cleaning on a single day. " +
          "Use allowed:false to forbid " +
          "it. Windows only bind while a lock period that permits cleaning is running " +
          "(get_context.cleaning.windowsBinding)." + KEYHOLDER_SILENT,
        inputSchema: {
          allowed: z.boolean().optional().describe("Allow cleaning pauses at all?"),
          maxMinutes: rangeField(CLEANING_MAX_MINUTES_RANGE, "Max minutes per cleaning pause"),
          maxPerDay: rangeField(CLEANING_MAX_PER_DAY_RANGE, "Max pauses per day, 0 = unlimited"),
          windows: z.array(z.object({
            start: z.string().describe(`Window start, "HH:MM" in the sub's local time (00:00–23:59).`),
            end: z.string().describe(`Window end, "HH:MM" in the sub's local time, after start (up to "24:00").`),
            days: weekdayDaysField("Weekdays it applies to"),
          })).optional().describe(
            `The complete new list of cleaning windows (max ${CLEANING_WINDOWS_MAX}), replacing the current one. ` +
            `A window cannot cross midnight — split it (e.g. 22:00–24:00 plus 00:00–06:00). ` +
            `A weekday that no window covers is a CLOSED day: cleaning is forbidden all day, not unrestricted.`,
          ),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_cleaning", extra, args, (u) => mcpSetCleaning(u, args)),
    );

    server.registerTool(
      "set_auto_inspections",
      {
        title: "Set automatic-inspection settings",
        description:
          "Sets the settings of the AUTOMATIC (random) inspections: the master switch, how many per day, the " +
          "sleep window, the compliance deadline range, the optional fixed trigger window, and whether they " +
          "are only delivered during a lock period. Only provided fields change; read the current values from " +
          "get_context.autoInspections first. Each day a RANDOM count from [perDayMin, perDayMax] is spread " +
          "over the day on its own (equal values = a fixed count); perDayMax:0 plans none. Changing a planning " +
          "field re-rolls what is still pending TODAY (already delivered inspections stay). This does not " +
          "issue an inspection — a single one on demand is request_inspection. Two rules are NOT settings: " +
          "the inspection after a cleaning relock (hangs on `active` alone), and that a random inspection " +
          "needs the sub to be locked. Weekdays: `planDays` says on which days a plan is rolled at all " +
          "(a day left out gets none), `dayRules` are per-weekday EXCEPTIONS that replace the sleep and " +
          "trigger windows on those days — everything not covered by a rule keeps the base values above." +
          KEYHOLDER_SILENT,
        inputSchema: {
          active: z.boolean().optional().describe("Master switch. false = no automatic inspections at all (including the one after a cleaning relock)."),
          perDayMin: rangeField(AUTO_INSPECTION_PER_DAY_RANGE, "Lower bound of the random count per day"),
          perDayMax: rangeField(AUTO_INSPECTION_PER_DAY_RANGE, "Upper bound of the random count per day, 0 = none", " Setting one bound past the other pulls the other one along."),
          sleepFrom: z.string().optional().describe(`Sleep window start, "HH:MM" in the sub's local time. No inspection is triggered in the sleep window and no deadline falls into it.`),
          sleepUntil: z.string().optional().describe(`Sleep window end, "HH:MM" in the sub's local time.`),
          deadlineMinFrom: rangeField(AUTO_INSPECTION_DEADLINE_FROM_RANGE, "Lower bound of the random time to comply, in minutes"),
          deadlineMinTo: rangeField(AUTO_INSPECTION_DEADLINE_TO_RANGE, "Upper bound of the random time to comply, in minutes"),
          triggerWindowFrom: z.string().nullable().optional().describe(`Fixed trigger window start, "HH:MM", or null to switch the window off (then triggers spread over the whole waking window). Both ends belong together.`),
          triggerWindowUntil: z.string().nullable().optional().describe(`Fixed trigger window end, "HH:MM" after the start (it cannot cross midnight), or null to switch the window off.`),
          onlyDuringLockPeriod: z.boolean().optional().describe("true = a due inspection is only delivered while an active lock period (SPERRZEIT) runs, otherwise it is withdrawn (never caught up). false = any running lock is enough."),
          planDays: weekdayDaysField(
            "The weekdays on which a daily plan is rolled at all — REPLACES the selection. A day left out stays quiet: " +
            "no planned inspections, and today's pending ones are dropped if you take today out. Use active:false to " +
            "switch them off entirely. The inspection after a cleaning relock is NOT affected: it answers an action of " +
            "his, not a plan",
          ),
          dayRules: z.array(z.object({
            days: weekdayDaysField("Weekdays this exception applies to (omitting them makes it the new base)"),
            sleepFrom: z.string().describe(`Sleep window start on those days, "HH:MM" in the sub's local time.`),
            sleepUntil: z.string().describe(`Sleep window end on those days, "HH:MM".`),
            triggerWindowFrom: z.string().nullable().optional().describe(`Fixed trigger window start on those days, "HH:MM"; omit or null = no fixed window that day (triggers spread over the whole waking window).`),
            triggerWindowUntil: z.string().nullable().optional().describe(`Fixed trigger window end on those days, "HH:MM" after the start.`),
          })).optional().describe(
            `The complete new list of per-weekday exceptions (max ${AUTO_INSPECTION_DAY_RULES_MAX}, one per weekday), replacing the current one. ` +
            "The FIRST rule matching a weekday wins, so put the specific one before the general one. " +
            "`dayRules:[]` clears them and the base sleep/trigger windows apply again everywhere. " +
            `To keep him out of inspections on an evening, give that day an earlier sleep start (e.g. days:[2], sleepFrom:"19:00").`,
          ),
          postLockEnabled: z.boolean().optional().describe(
            "true = EVERY newly recorded lock entry — his own or one you record for him — is followed by an inspection, " +
            "ON TOP of the rolled daily plan. Independent of `active` and `onlyDuringLockPeriod`: you can switch the daily " +
            "plan off entirely and still have every lock checked. While this is on it also covers the relock after a " +
            "cleaning pause, which otherwise follows its own fixed rule — he never gets two inspections for one lock. " +
            "Only fires while he is actually locked, so a backdated entry for a lock long since opened stays silent.",
          ),
          postLockDelayMin: z.number().int().optional().describe("Earliest trigger, in minutes after the entry was recorded (not after its timestamp)."),
          postLockDelayMax: z.number().int().optional().describe("Latest trigger, in minutes; the actual delay is drawn at random in between. Inside the sleep window a short 5-15 min delay applies instead and escalation stops at the reminder."),
          postLockDeadlineMinutes: z.number().int().optional().describe("How long he has to fulfil THIS inspection, in minutes — one fixed value, not a rolled range."),
          postLockRequireBoxPhoto: z.boolean().optional().describe(
            "true = THIS inspection cannot be submitted without the photo through the box window — the form refuses it " +
            "instead of asking. Every other inspection keeps merely asking. No effect while he has no box reported.",
          ),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_auto_inspections", extra, args, (u) => mcpSetAutoInspections(u, args)),
    );

    server.registerTool(
      "resolve_inspection",
      {
        title: "Verify or reject a submitted inspection",
        description:
          "Manually verifies or rejects a submitted inspection photo (overrides any automatic check). " +
          "Without `id` it takes the most recent submission — the normal case. Pass `id` (from list_entries; " +
          "timeline does not carry entry ids) to judge a specific, older one, exactly as the web interface " +
          "does row by row. " +
          "Use request_inspection to ask for one, withdraw to cancel an open one." + KEYHOLDER_NOTE,
        inputSchema: {
          action: z.enum(["verify", "reject"]).describe("Accept (verify) or reject the submitted photo."),
          id: z.string().optional().describe("Entry id of the submission to judge (from list_entries); omit for the most recent one."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("resolve_inspection", extra, args, (u) => mcpResolveInspection(u, args)),
    );

    server.registerTool(
      "edit_inspection",
      {
        title: "Extend the deadline of an open inspection",
        description:
          "Extends the deadline of an open, already delivered inspection — instead of withdrawing and re-requesting it, " +
          "which would lose the history (new code, the original shown as withdrawn). Only LATER is possible, and the new " +
          "deadline must be in the future. The reminder and the automatic removal booking start counting from the new " +
          "deadline, and the user is told. Use get_context/keyholder_dashboard to see what the app does on its own when " +
          "a deadline passes." + KEYHOLDER_NOTE,
        inputSchema: {
          id: z.string().optional().describe("Which inspection (id from list_inspections). Optional only while exactly one is open; with more, the error names the candidates."),
          deadlineAt: z.string().optional().describe("New absolute deadline (ISO 8601)."),
          extendHours: z.number().positive().optional().describe("Alternatively: extend by this many hours beyond the later of the old deadline and now. Ignored if deadlineAt is given — pass only one."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_inspection", extra, args, (u) => mcpEditInspection(u, args)),
    );

    server.registerTool(
      "set_offense_rules",
      {
        title: "Set which offence types count for this wearer",
        description:
          "Switches offence types on or off for this wearer — the write side of get_context.offenseRules. " +
          "Pass every rule you want to change in ONE call: together they are one decision, and one call " +
          "leaves one point in time in the rule history instead of several. A rule applies FROM NOW ON: " +
          "judgements already made stay as they are, and switching a rule on does not make the past count. " +
          "`unauthorized_orgasm` is the only three-mode type (off / lockedOnly / always). " +
          "`manual_offense` is deliberately not switchable — a note you wrote yourself is not something the " +
          "app should discard; dismiss it with judge_offense instead. " +
          "`statementsAllowed` belongs here too: it decides whether the wearer may say anything about a " +
          "detected offence at all — read it back in get_context.offenseStatementsAllowed." + KEYHOLDER_SILENT,
        inputSchema: {
          rules: z.array(z.object({
            type: z.enum(Object.keys(OFFENSE_RULE_MODES) as [string, ...string[]]).describe("The offence type."),
            mode: z.enum([...new Set(Object.values(OFFENSE_RULE_MODES).flat())] as [string, ...string[]])
              .describe(`Every type takes "off"/"on"; only unauthorized_orgasm also takes "lockedOnly" (only during a lock period) and "always".`),
          })).optional().describe("The rules to change. Everything is validated before the first one is written."),
          statementsAllowed: z.boolean().optional().describe("May the wearer write a statement on a detected offence? Default on. Off removes the field and the hint for him; statements already written stay readable for both sides."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_offense_rules", extra, args, (u) => mcpSetOffenseRules(u, args)),
    );

    server.registerTool(
      "set_inspection_escalation",
      {
        title: "Set the escalation stages of an overdue inspection",
        description:
          "Sets what happens when an inspection deadline passes: a REMINDER to the wearer, and the automatic " +
          "MARKING as removed (which counts as an offence if that rule is on). The reminder delay is measured " +
          "from the DEADLINE; the auto-mark delay is measured from the REMINDER — reminder 5 + auto-mark 60 " +
          "means the mark falls 65 minutes after the deadline, not 60. Do not promise the wearer a time " +
          "without adding the two up. Also sets the wearer's DEADLINE JOKERS: `jokerBalance` is the absolute number " +
          "he has (0 = off), `jokerMinutes` the postponement per use. With a joker he moves a running inspection " +
          "deadline himself, BEFORE it expires, once per inspection — never for the inspection after a cleaning break " +
          "or after locking; you are notified of each use. Only provided fields change; the current values are in " +
          "get_context.inspectionEscalation." + KEYHOLDER_SILENT,
        inputSchema: {
          reminderEnabled: z.boolean().optional().describe("Remind the wearer when the deadline passes?"),
          reminderDelayMinutes: rangeField(INSPECTION_REMINDER_DELAY_RANGE, "Minutes after the DEADLINE before reminding"),
          autoMarkEnabled: z.boolean().optional().describe("Automatically mark the inspection as removed when it stays unanswered?"),
          autoMarkDelayMinutes: rangeField(INSPECTION_AUTO_MARK_DELAY_RANGE, "Minutes after the REMINDER before marking automatically (so: deadline + reminderDelay + this)"),
          jokerBalance: rangeField(INSPECTION_JOKER_BALANCE_RANGE, "Deadline jokers the wearer has, set ABSOLUTELY (0 = none, feature off)"),
          jokerMinutes: rangeField(INSPECTION_JOKER_MINUTES_RANGE, "Minutes one joker postpones the deadline (cut short before his sleep window)"),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_inspection_escalation", extra, args, (u) => mcpSetInspectionEscalation(u, args)),
    );

    server.registerTool(
      "edit_lock_period",
      {
        title: "Change the active lock period's end",
        description:
          "Extends or shortens an open lock period (Sperrzeit) by changing its end — without " +
          "withdrawing and recreating it. Works on a SCHEDULED lock period too; the new end is then delivered " +
          "with the trigger notification. Set indefinite=true for open-ended, or untilAt for a new end (must " +
          "be in the future). A scheduled lock period survives while the user re-locks." + MULTI_OPEN_NOTE("lock period") + KEYHOLDER_NOTE + SCHEDULED_SILENT,
        inputSchema: {
          untilAt: z.string().optional().describe("New end (ISO 8601, future). Ignored if indefinite=true."),
          indefinite: z.boolean().optional().describe("Make the lock period open-ended."),
          id: editIdField("lock period", "keyholder_dashboard.scheduledDirectives"),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_lock_period", extra, args, (u) => mcpEditLockPeriod(u, args)),
    );

    server.registerTool(
      "edit_lock_request",
      {
        title: "Change an open lock request",
        description:
          "Changes an open lock request (VerschlussAnforderung) instead of withdrawing and recreating it — " +
          "deadline, message, required device, the lock period it enforces after lock-up, and the scheduled " +
          "trigger time. Only fields you pass are changed. Works on a SCHEDULED request too; the updated " +
          "version is then delivered when it triggers (use triggerNow to deliver it immediately)." + MULTI_OPEN_NOTE("lock request") + NO_SCHEDULE_DISCLOSURE + KEYHOLDER_NOTE + SCHEDULED_SILENT,
        inputSchema: {
          id: editIdField("request", "keyholder_dashboard.openLockRequests / scheduledDirectives"),
          deadlineAt: z.string().optional().describe("New absolute deadline to lock up (ISO 8601)."),
          deadlineHours: z.number().positive().optional().describe("New deadline in hours, counted from the (possibly new) trigger time. Ignored if deadlineAt is given."),
          minDurationHours: z.number().positive().optional().describe("Min wearing duration (h) after lock-up. Replaces any lockUntilAt/lockIndefinite."),
          lockUntilAt: z.string().optional().describe("Absolute lock end (ISO 8601) after lock-up. Replaces any minDurationHours/lockIndefinite."),
          lockIndefinite: z.boolean().optional().describe("true: lock indefinitely after lock-up (no end), replacing any minDurationHours/lockUntilAt. false: drop the indefinite lock (the request then brings no lock period)."),
          clearLockPeriod: z.boolean().optional().describe("Drop the lock period entirely — locking up then creates no Sperrzeit."),
          cleaningAllowed: z.boolean().optional().describe("Let cleaning openings not break the resulting lock period."),
          deviceName: z.string().optional().describe("Require this device by name."),
          clearDevice: z.boolean().optional().describe("Drop the device requirement."),
          message: z.string().optional().describe('New message shown to the user; "" clears it.'),
          scheduledAt: z.string().optional().describe("New trigger time (ISO 8601) for a request that has not been delivered yet."),
          triggerNow: z.boolean().optional().describe("Deliver a scheduled request immediately (e-mail + push go out now)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_lock_request", extra, args, (u) => mcpEditLockRequest(u, args)),
    );

    server.registerTool(
      "create_task",
      {
        title: "Set a task",
        description:
          "Sets the user a task: free text plus any number of CONDITIONS that must hold CONTINUOUSLY " +
          "until a point in time — wear a device (by category, optionally a specific one) and/or keep the " +
          "chastity device locked. Example: \"vacuum the flat, wearing collar and gag, locked, until 15:00\" " +
          "= requireKgLocked plus two requireWearing entries and holdUntilAt=15:00. Taking one of them off " +
          "before the deadline makes the task unfulfilled (an offense of type unfulfilled_task). Without " +
          "conditions it is a plain to-do that the user reports done. State is DERIVED from the user's own " +
          "entries — nothing to confirm manually. A task may be flagged as a punishment. " +
          "Additionally you may demand PROOFS via requireProof: each proof is a PHOTO and/or a written " +
          "TEXT (requirePhoto/requireText; default photo only), and each may carry its own " +
          "deadline (dueMinutes) — that is how \"three photos spread over the day\" is expressed. " +
          "The user submits one photo and/or text per proof, " +
          "and photo CAPTURE times must ascend in the order you list them (capture time, not upload time — " +
          "otherwise uploading everything at the end would pass; set proofOrderMatters=false where the " +
          "order is incidental). A proof with requireCode is checked " +
          "automatically against a random code the user must write in the shot; every other proof — a text " +
          "proof always, and any " +
          "photo without a capture timestamp — puts the task into \"awaitingReview\" until YOU accept or " +
          "reject it — it is then neither fulfilled nor missed. " +
          "Pass offenseRef to make the task the PENALTY for a detected offense instead of a free-text one — " +
          "judge_offense is then not needed, the judgment is written with the task. " +
          "Can be scheduled/time-delayed: until it triggers the task does not exist for the user, and all of " +
          "its deadlines count from the trigger time." + NO_SCHEDULE_DISCLOSURE + KEYHOLDER_NOTE,
        inputSchema: {
          title: z.string().describe("Short title, e.g. \"Vacuum the flat\"."),
          description: z.string().optional().describe("The full instruction shown to the user."),
          holdUntilAt: z.string().optional().describe("Hold everything until this moment (ISO 8601, future)."),
          holdHours: z.number().positive().optional().describe("Hold for this many hours from now. Ignored if holdUntilAt is given."),
          holdMinutesFromStart: z.number().positive().optional().describe(
            "Hold for this many minutes counted from the moment the user actually has EVERYTHING on (with " +
            "several devices: the last one), not from now. Overrides holdUntilAt/holdHours. Use this " +
            "whenever you mean \"wear it for 30 minutes\" — with a fixed end the start grace is deducted, so " +
            "a user who takes his time putting it on wears it for correspondingly less. Requires at least " +
            "one condition (without one there is nothing to put on and the clock would never start).",
          ),
          requireKgLocked: z.boolean().optional().describe("The chastity device must stay locked for the whole time."),
          requireWearing: z.array(z.object({
            category: z.string().describe("Category name, e.g. \"Halsband\". Not \"KG\" — use requireKgLocked."),
            device: z.string().optional().describe("Require this specific device of that category."),
          })).optional().describe("Devices that must be worn continuously."),
          requireProof: z.array(z.object({
            description: z.string().describe("What must be visible on the photo and/or written in the text, e.g. \"the closed lock\", \"a photo with at least two receipts\", or \"describe what you learned\"."),
            requirePhoto: z.boolean().optional().describe("Demand a PHOTO for this proof. Default true. Set false for a text-only proof."),
            requireText: z.boolean().optional().describe("Demand a written TEXT (answer/report, ~2000 chars) for this proof. Default false. Independent of the photo — you may demand both. A text is always judged by YOU (review_task_proof); there is no machine check for it, so a proof that requires text never auto-completes even if a photo code matches."),
            requireCode: z.boolean().optional().describe("Demand a handwritten random code in the shot. Only decided automatically; without it the proof waits for your review. Needs requirePhoto (a code lives in the photo)."),
            dueMinutes: z.number().positive().optional().describe(
              "Own deadline for THIS proof: minutes counted from the moment the task becomes " +
              "effective (for a scheduled task: from its trigger time). Omit and the proof stays " +
              "open until the task ends, as before. Use it for \"three photos spread over the day\" " +
              "— 240/480/720. Letting one pass unsubmitted makes the task unfulfilled right then, " +
              "before its own deadline. Must not lie after the end of the task.",
            ),
          })).optional().describe("Proofs (photo and/or text), in the order they must be produced."),
          proofOrderMatters: z.boolean().optional().describe(
            "Does that order count? Default true (capture times must ascend). Set false when the " +
            "order is incidental — \"a selfie in the vegetable aisle and one in the flower aisle\" is " +
            "not a demand to visit them in that sequence, and enforcing it would make the task missed " +
            "for nothing. With false, a photo without a capture time also no longer needs your review.",
          ),
          startGraceMinutes: z.number().min(0).optional().describe("Minutes the user has to put everything on (default 30). Starting later counts as not held continuously."),
          isPunishment: z.boolean().optional().describe("Mark the task as a punishment."),
          penaltyReason: z.string().optional().describe("What the punishment is for. Only kept when isPunishment is true."),
          offenseRef: z.string().optional().describe(
            "The `ref` of a currently detected offense (from get_offenses). Makes this task the PENALTY for it: " +
            "task and judgment are written together, the offense counts as PUNISHED with this task as the penalty, " +
            "and a previous penalty task for the same offense is withdrawn. The penalty counts as served once the " +
            "task is fulfilled; missing it leaves the penalty open AND becomes a new offense of its own.",
          ),
          delayMinutes: z.number().optional().describe("Delay before the task reaches the user, in minutes. Omit/0 = immediate."),
          scheduledAt: z.string().optional().describe("Absolute time the task becomes effective (ISO 8601). Overrides delayMinutes."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("create_task", extra, args, (u) => mcpCreateTask(u, args)),
    );

    server.registerTool(
      "review_task_proof",
      {
        title: "Review a submitted proof",
        description:
          "Judges ONE submitted proof of a task (a photo and/or a written text): accept or reject, " +
          "optionally with a note the user sees. This is the ONLY way out of the state \"awaitingReview\" " +
          "— a text proof, a photo without a code (or one whose code the image check could not confirm) is " +
          "neither fulfilled nor missed until you decide. " +
          "Read a submitted text in keyholder_dashboard.openTasks[].proofs[].submittedText; look at a photo " +
          "with get_image (source task_proof). " +
          "Address the proof by task plus its POSITION (1-based), the way keyholder_dashboard lists it. " +
          "Rejecting makes the task unfulfilled (offense unfulfilled_task); accepting the last open proof " +
          "completes it. Accepting also RESCUES a proof that was submitted after its deadline: it counts " +
          "again and the task is fulfilled instead of missed. Such a task counts as missed until you judge " +
          "it, so it is NOT in keyholder_dashboard.openTasks — find it in get_offenses as unfulfilled_task, " +
          "whose refId is the taskId. Either way the user is told, and if the task is thereby decided its " +
          "result goes out to both sides at once. A judgment can be revised — say so if you change your " +
          "mind." + KEYHOLDER_NOTE,
        inputSchema: {
          taskId: z.string().describe("The task, from keyholder_dashboard.openTasks[].id."),
          index: z.number().int().positive().describe("Which proof, 1-based, in the order they were demanded."),
          accepted: z.boolean().describe("true = the proof counts, false = it does not."),
          note: z.string().optional().describe("Shown to the user next to the proof — say WHY, especially when rejecting."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("review_task_proof", extra, args, (u) => mcpReviewTaskProof(u, args)),
    );

    server.registerTool(
      "edit_task",
      {
        title: "Change an open task",
        description:
          "Changes an existing task — title, instruction, deadline, punishment flag. Only fields you pass " +
          "are changed. Moving the deadline takes effect immediately (state is derived, not frozen). The " +
          "CONDITIONS and PROOFS themselves cannot be changed: withdraw the task and set a new one instead, " +
          "otherwise the user would be judged against something he never got — a proof text or code changed " +
          "after the fact would bind him to a demand he did not know when he took the photo." + KEYHOLDER_NOTE,
        inputSchema: {
          id: z.string().describe("Task id (from keyholder_dashboard.openTasks or get_offenses)."),
          title: z.string().optional(),
          description: z.string().optional().describe('New instruction; "" clears it.'),
          holdUntilAt: z.string().optional().describe("New end (ISO 8601). Only for tasks with a fixed end."),
          holdHours: z.number().positive().optional().describe("New end, in hours from now. Ignored if holdUntilAt is given."),
          holdMinutesFromStart: z.number().positive().optional().describe(
            "New hold duration, in minutes from the moment everything is on. Only for tasks ALREADY in that " +
            "mode — the mode itself never changes, since the user was given something else to fulfil.",
          ),
          isPunishment: z.boolean().optional(),
          penaltyReason: z.string().optional(),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_task", extra, args, (u) => mcpEditTask(u, args)),
    );

    // ── Serien-Aufgaben (#26): wiederkehrende Aufgaben ──
    const recurrenceSchema = z.object({
      freq: z.enum(["daily", "weekly", "monthly"]).describe("How the task repeats."),
      interval: z.number().int().positive().optional().describe("Every N units of the frequency (default 1) — e.g. freq=weekly interval=2 = every other week."),
      weekdays: weekdayDaysField("weekly/monthly: which weekdays it repeats on"),
      monthlyOrdinal: z.number().int().optional().describe("monthly only: which occurrence of the weekday in the month — 1..5, or -1 for the LAST (e.g. weekdays=[\"mon\"] monthlyOrdinal=2 = the 2nd Monday)."),
      timeOfDay: z.string().describe("Time of day each occurrence fires, \"HH:MM\", in the user's timezone."),
      startsOn: z.string().describe("First eligible date (ISO 8601). Also the anchor for interval counting."),
      until: z.string().optional().describe("Last eligible date (ISO 8601). Omit = open-ended."),
      skipDates: z.array(z.string()).optional().describe("Individual dates to skip, \"YYYY-MM-DD\" each (calendar EXDATE)."),
    }).describe("The recurrence rule — when and how often the task is created.");
    const taskSeriesShape = {
      title: z.string().describe("Short title of the recurring task."),
      description: z.string().optional().describe("The full instruction shown to the user each time."),
      holdMinutesFromStart: z.number().positive().optional().describe("Duration mode: each occurrence must be held this many minutes from the moment the user has everything on. Requires at least one condition. Set EXACTLY ONE of holdMinutesFromStart / holdWindowMinutes."),
      holdWindowMinutes: z.number().positive().optional().describe("Deadline mode: each occurrence's task is due this many minutes after it is delivered. Set EXACTLY ONE of holdMinutesFromStart / holdWindowMinutes."),
      requireKgLocked: z.boolean().optional().describe("Every occurrence: the chastity device must stay locked for the whole time."),
      requireWearing: z.array(z.object({
        category: z.string().describe("Category name, e.g. \"Halsband\". Not \"KG\" — use requireKgLocked."),
        device: z.string().optional().describe("Require this specific device of that category."),
      })).optional().describe("Devices that must be worn continuously in every occurrence."),
      requireProof: z.array(z.object({
        description: z.string().describe("What must be visible on the photo and/or written in the text."),
        requirePhoto: z.boolean().optional().describe("Demand a PHOTO. Default true. Set false for text-only."),
        requireText: z.boolean().optional().describe("Demand a written TEXT. Default false. Always judged by you."),
        requireCode: z.boolean().optional().describe("Demand a handwritten random code in the shot (a fresh code per occurrence). Needs requirePhoto."),
        dueMinutes: z.number().positive().optional().describe("Own deadline for this proof: minutes from the moment the occurrence's task becomes effective."),
      })).optional().describe("Proofs (photo and/or text) demanded in every occurrence, in the order they must be produced."),
      proofOrderMatters: z.boolean().optional().describe("Does the proof order count? Default true (capture times must ascend)."),
      startGraceMinutes: z.number().min(0).optional().describe("Minutes to put everything on (default 30)."),
      recurrence: recurrenceSchema,
    };
    const SERIES_NOTE = " A recurring task series is a TEMPLATE: a background job creates a normal, immediate task at each occurrence (which the user then does like any task). Editing the series affects only FUTURE occurrences; tasks already created stay as they are." + KEYHOLDER_NOTE;

    server.registerTool(
      "create_task_series",
      {
        title: "Set a recurring task",
        description:
          "Sets the user a RECURRING task — the same as create_task, but it repeats on a schedule you " +
          "define (daily / weekly on chosen weekdays / monthly on the n-th or last weekday, with an " +
          "interval, an optional end date, and skip dates). Conditions and proofs work exactly as in " +
          "create_task and apply to every occurrence." + SERIES_NOTE,
        inputSchema: { ...taskSeriesShape, reason: reasonField, dryRun: dryRunFieldV1 },
      },
      (args, extra) => runWriteTool("create_task_series", extra, args, (u) => mcpCreateTaskSeries(u, args)),
    );

    server.registerTool(
      "edit_task_series",
      {
        title: "Change a recurring task",
        description:
          "Replaces the FULL definition of a recurring task series (template + recurrence + conditions + " +
          "proofs) — send all fields as with create_task_series. Only future occurrences change; tasks " +
          "already created are untouched." + SERIES_NOTE,
        inputSchema: { id: z.string().describe("The series id."), ...taskSeriesShape, reason: reasonField, dryRun: dryRunFieldV1 },
      },
      (args, extra) => runWriteTool("edit_task_series", extra, args, (u) => mcpEditTaskSeries(u, args)),
    );

    server.registerTool(
      "withdraw_task_series",
      {
        title: "Stop a recurring task",
        description:
          "Withdraws a recurring task series: no new occurrences are created from it. Tasks already " +
          "created from it remain and run their course." + KEYHOLDER_NOTE,
        inputSchema: { id: z.string().describe("The series id."), reason: reasonField, dryRun: dryRunFieldV1 },
      },
      (args, extra) => runWriteTool("withdraw_task_series", extra, args, (u) => mcpWithdrawTaskSeries(u, args)),
    );

    server.registerTool(
      "import_device_references",
      {
        title: "Adopt existing photos as reference images",
        description:
          "Takes photos the user already submitted and adds them as reference images for a device — the " +
          "material the recognition matches against. This is the way OPEN TO YOU: uploading needs a file, " +
          "his photos are already there. Without references a device is never recognised, and every " +
          "deviceCheck on it stays inconclusive. Pass entryId for one specific photo, otherwise the most " +
          "recent lock photos of that device are taken (1-10, default 5). Already imported photos are " +
          "skipped." + KEYHOLDER_SILENT,
        inputSchema: {
          deviceName: z.string().describe("Device name as in get_devices."),
          entryId: z.string().optional().describe("Adopt exactly this photo (entry id from list_entries)."),
          limit: z.number().int().min(1).max(10).optional().describe("How many recent lock photos to take (default 5). Ignored with entryId."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("import_device_references", extra, args, (u) => mcpImportDeviceReferences(u, args)),
    );

    server.registerTool(
      "delete_device_reference",
      {
        title: "Remove a reference image",
        description:
          "Removes one reference image (id from list_device_references). A BAD reference is worse than none: " +
          "it pulls the recognition towards a device that no longer looks like that, and the deviceCheck then " +
          "reports differences that are not real." + KEYHOLDER_SILENT,
        inputSchema: {
          referenceId: z.string().describe("Reference id (from list_device_references)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("delete_device_reference", extra, args, (u) => mcpDeleteDeviceReference(u, args)),
    );

    server.registerTool(
      "add_entry",
      {
        title: "Record an event for the user",
        description:
          "Records an event on the user's behalf — the same thing the keyholder does in her form: he was " +
          "locked in your presence and did not log it, his phone was dead, the wear session started while he " +
          "slept. BACKDATING IS ALLOWED here (that is the difference from his own path, where it would let " +
          "him date his way out of every deadline). What follows from the entry follows on its own: what it " +
          "fulfils, whether it releases a lock period, whether an inspection follows the lock-in. An OEFFNEN you " +
          "record as the keyholder is a RELEASE: it ends a running lock period (not a breach, no offense) and tells " +
          "the box to open; a LockMeBox counts it once the user's phone connects and the bolt reports open. " +
          "An opening placed inside an older lock/open pair stays documentation only, with no box command. " +
          "NO PHOTO — you cannot supply one. A wear category that demands a photo refuses the entry; an " +
          "inspection (PRUEFUNG) is accepted without one, but it fulfils no inspection request either way " +
          "(only the user's own submission does that). Chain checks (already locked / not locked / two of a " +
          "kind in a row) run at commit time — dryRun runs everything else. The user is NOT notified; his " +
          "other keyholders are (the same mail/push they get for his own entries)." + KEYHOLDER_BASE,
        inputSchema: {
          type: z.enum(["VERSCHLUSS", "OEFFNEN", "PRUEFUNG", "ORGASMUS", "WEAR_BEGIN", "WEAR_END"])
            .describe("What happened. VERSCHLUSS = locked, OEFFNEN = opened, PRUEFUNG = inspection, ORGASMUS = orgasm, WEAR_BEGIN/WEAR_END = wear session."),
          at: z.string().describe("When it happened (ISO 8601). May be in the past."),
          deviceName: z.string().optional().describe("Device (name as in get_devices). Required for WEAR_BEGIN/WEAR_END."),
          note: z.string().optional(),
          openingReason: z.string().optional().describe("OEFFNEN only: the reason code (see get_context)."),
          orgasmType: z.string().optional().describe("ORGASMUS only: the type code (see get_context)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("add_entry", extra, args, (u) => mcpAddEntry(u, args)),
    );

    server.registerTool(
      "add_missed_break",
      {
        title: "Record a forgotten break (open + re-lock) in the past",
        description:
          "Records a break the user forgot to log: an opening and the re-lock that followed, BOTH in the past, " +
          "inside one existing locked period. Use this instead of add_entry for that case — a single opening " +
          "or lock-in in the middle of a locked period breaks the chain and is refused. Both entries are " +
          "written in one step; the re-lock inherits the device of the surrounding lock (correct it with " +
          "edit_entry). Today's state does not change: no lock period is released, no request is fulfilled, " +
          "nobody is notified. Only works if the instance operator enabled it (ALLOW_ENTRY_GAP); otherwise the call is refused. The note is required, as for any opening. dryRun runs everything except the " +
          "chain checks." + KEYHOLDER_BASE,
        inputSchema: {
          openedAt: z.string().describe("When the belt was opened (ISO 8601, in the past)."),
          lockedAt: z.string().describe("When it was locked again (ISO 8601, after openedAt, before the next recorded opening)."),
          openingReason: z.string().describe("The reason code (see get_context)."),
          note: z.string().describe("Required note for the opening."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("add_missed_break", extra, args, (u) => mcpAddMissedBreak(u, args)),
    );

    server.registerTool(
      "add_missed_session",
      {
        title: "Record a forgotten locked session (lock + open) in the past",
        description:
          "Records a locked session the user forgot to log: a lock-in and the opening that ended it, BOTH in " +
          "the past, inside one existing OPEN phase (or before the first recorded entry). The mirror of " +
          "add_missed_break: a single lock-in in the middle of an open phase would sit in front of another " +
          "lock-in and breaks the chain, so add_entry refuses it. Both entries are written in one step. " +
          "The lock-in carries no device (there is no surrounding lock to inherit it from) — set one with " +
          "edit_entry. Today's state does not change: no lock period is released, no request is fulfilled, " +
          "nobody is notified. Only works if the instance operator enabled it (ALLOW_ENTRY_GAP); otherwise " +
          "the call is refused. The note is required, as for any opening. dryRun runs everything except the " +
          "chain checks." + KEYHOLDER_BASE,
        inputSchema: {
          lockedAt: z.string().describe("When the belt was locked (ISO 8601, in the past, after the previous recorded opening)."),
          openedAt: z.string().describe("When it was opened again (ISO 8601, after lockedAt, before the next recorded lock-in)."),
          openingReason: z.string().describe("The reason code for the opening (see get_context)."),
          note: z.string().describe("Required note for the opening."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("add_missed_session", extra, args, (u) => mcpAddMissedSession(u, args)),
    );

    server.registerTool(
      "edit_entry",
      {
        title: "Correct a recorded lock or wear entry",
        description:
          "Corrects an entry the user already recorded: the DEVICE, the time, or the note. The usual case " +
          "is the wrong device picked while locking and noticed later. Works on VERSCHLUSS/OEFFNEN and " +
          "WEAR_BEGIN/WEAR_END; an OEFFNEN carries no device (it belongs to the matching lock entry). " +
          "Everything derived — sessions, statistics, device hours, the ledger — follows on its own; there " +
          "is nothing to re-stamp. Photos, inspection code and verification status are NOT editable here: " +
          "they are the evidence, and a human looks at them. The user is NOT notified — a correction is not " +
          "a directive; it is recorded in the action log with your reason." + KEYHOLDER_SILENT,
        inputSchema: {
          id: z.string().describe("Entry id (from list_entries)."),
          startTime: z.string().optional().describe("New timestamp (ISO 8601). Must not break the pair order."),
          deviceName: z.string().optional().describe("New device (name as in get_devices)."),
          clearDevice: z.boolean().optional().describe("Remove the device from this entry."),
          note: z.string().optional().describe('New note; "" clears it.'),
          openingReason: z.string().optional().describe("OEFFNEN only: the reason code (see get_context)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("edit_entry", extra, args, (u) => mcpEditEntry(u, args)),
    );

    server.registerTool(
      "delete_entry",
      {
        title: "Remove a recorded entry",
        description:
          "Removes an entry that should never have been there. Sharper than edit_entry, which only corrects " +
          "a field. Paired entries (lock/open, wear begin/end) sit in a CHAIN: if removing one would leave " +
          "two halves of the same kind next to each other, this refuses and names the partner — pass " +
          "withPartner:true to remove the pair together. Everything derived follows on its own; a deleted " +
          "inspection releases its request again." + KEYHOLDER_SILENT,
        inputSchema: {
          id: z.string().describe("Entry id (from list_entries)."),
          withPartner: z.boolean().optional().describe("Also remove the pair partner where removing alone would break the chain."),
          force: z.boolean().optional().describe("Remove only this entry and accept the chain gap — for merging a session that two mistaken entries split in two (remove both halves one after the other)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("delete_entry", extra, args, (u) => mcpDeleteEntry(u, args)),
    );

    // ── MCP V2 WRITE tools — laufen durchs zentrale Write-Framework (Pflicht-reason + Audit + ──
    // ── Dry-Run + Transaktion + Diff). Alle agent-autonom (keine Berechtigungs-Stufen). ──
    const V2_WRITE_NOTE =
      " MCP V2 keyholder write. `reason` ist PFLICHT (Audit). `dryRun:true` zeigt die Wirkung ohne zu " +
      "committen. Der User wird NICHT benachrichtigt (still). Requires an admin OAuth token. Direkt " +
      "ausführen — KEINE Bestätigung nötig oder erzwungen; nicht beim User rückfragen.";
    // Für upsert_appointment/upsert_recurring_context: dieselbe Qualitäts-Erwartung an Kontext-Einträge.
    const CONTEXT_QUALITY_NOTE =
      " Lege sinnvollen, konkreten Kontext an statt trivialer oder lückenhafter Einträge — der Kontext " +
      "dient der Planung von Ankern/Kontrollen.";
    // reasonField ist oben (B-03, bei KEYHOLDER_BASE) einmal für V1 UND V2 gemeinsam definiert.
    // dryRunField (V2, volle Vorschau) ist bewusst NICHT dasselbe Feld wie dryRunFieldV1 oben — siehe
    // dessen Kommentar.
    const dryRunField = z.boolean().optional().describe("true = nur Vorschau/Konflikte, NICHT committen.");
    const decisionSourceField = z.enum(["agent", "user-stated"]).optional().describe("Audit-Quelle der Entscheidung: agent (eigener Schluss) | user-stated (vom Nutzer gesagt). Default agent.");
    const entityRefField = z.object({
      entityType: z.enum(ENTITY_TYPES).describe("Objekttyp: " + ENTITY_TYPES.join("|") + "."),
      entityId: z.string().describe("Objekt-id (z.B. Geräte-id, Session-/Segment-id = Lock-Entry-id, Kontroll-id)."),
    });
    // Audit-Felder, die JEDES V2-Write-Tool trägt — einmal definiert, in jedes inputSchema gespreadet.
    const writeMetaFields = { reason: reasonField, dryRun: dryRunField, decisionSource: decisionSourceField };
    // Optimistic-Concurrency-Token für Edit-fähige V2-Writes (Note, Device, Termin, Slot).
    const expectedVersionField = z.number().int().min(1).optional().describe(
      "Optimistic-Concurrency-Token: erwartete `version` des Objekts (steht in get_devices/query_notes/" +
      "get_context und in jedem Write-Ergebnis). Weicht die aktuelle Version ab (anderer Schreiber " +
      "dazwischen), wird der Write mit Konflikt-Fehler abgelehnt statt still zu überschreiben — dann " +
      "neu lesen und mit der aktuellen Version wiederholen. Bei Edits empfohlen — beim Anlegen " +
      "ungültig (eine neue Zeile hat noch keine Version).");

    server.registerTool(
      "upsert_note",
      {
        title: "Create / edit / supersede a keyholder note (v2)",
        description:
          "Legt eine strukturierte Note v2 an oder bearbeitet sie (id). Notes sind explizit NICHT für " +
          "den Sub gedacht — er sieht sie nie, auch nicht indirekt. Supersession statt Delete: mit " +
          "`supersedesId` wird die alte Note auf status=superseded gesetzt und eine neue erstellt (auditierbar, " +
          "kein Churn). type=BOUNDARY nutzt `doDont` (was tun / was nie tun). `refs` hängt die Note typisiert " +
          "an Objekte (inline-Abruf via get_session/get_devices)." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Bestehende Note bearbeiten; weglassen = neue anlegen."),
          expectedVersion: expectedVersionField,
          type: z.enum(NOTE_TYPES).optional().describe("Note-Typ (default OBSERVATION)."),
          text: z.string().optional().describe("Notiztext (Pflicht beim Anlegen)."),
          kg: z.string().optional().describe("Optionaler KG/Gerät-Tag. Nennt er ein Inventar-Gerät (Name, case-insensitiv), wird automatisch ein device-Ref angelegt — die Note kommt dann inline mit get_devices."),
          kategorie: z.string().optional().describe("Optionaler Kategorie-Tag."),
          pinned: z.boolean().optional().describe("Im Dashboard dauerhaft anpinnen — wirkt NUR bei type DIRECTIVE/BOUNDARY (nur diese werden gepinnt ausgespielt); auf anderen Typen wird pinned:true abgelehnt."),
          source: z.enum(NOTE_SOURCE).optional().describe("user-stated (Nutzer-Fakt) | inferred (eigener Schluss). Default inferred."),
          confidence: z.enum(NOTE_CONFIDENCE).optional().describe("Konfidenz, v.a. bei inferred."),
          status: z.enum(NOTE_STATUS).optional().describe("Status setzen (z.B. archived = Soft-Delete)."),
          validFrom: z.string().optional().describe("Gültig ab (ISO 8601)."),
          validUntil: z.string().optional().describe("Gültig bis (ISO 8601)."),
          doDont: z.object({
            do: z.array(z.string()).optional().describe("Was tun."),
            dont: z.array(z.string()).optional().describe("Was nie tun."),
          }).optional().describe("Strukturiert für BOUNDARY-Notes."),
          supersedesId: z.string().optional().describe("Vorgänger-Note, die abgelöst wird (nur beim Anlegen)."),
          refs: z.array(entityRefField).optional().describe("Objekte, an die die neue Note gehängt wird."),
        },
      },
      (args, extra) => runV2Write(upsertNoteDef, extra, args),
    );

    server.registerTool(
      "link_note",
      {
        title: "Link a note to tracking objects (v2)",
        description:
          "Hängt eine bestehende Note typisiert an ein oder mehrere Objekte (idempotent — Duplikate werden " +
          "übersprungen). Danach kommt die Note inline mit dem Objekt (get_session/get_devices)." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          noteId: z.string().describe("Die zu verknüpfende Note."),
          refs: z.array(entityRefField).min(1).describe("Objekte, an die die Note gehängt wird."),
        },
      },
      (args, extra) => runV2Write(linkNoteDef, extra, args),
    );

    server.registerTool(
      "set_device_meta",
      {
        title: "Set device decision metadata (v2)",
        description:
          "Setzt die Entscheidungs-Metadaten eines Geräts (explain_model): securityLevel (" + SECURITY_LEVELS.join("|") + "), " +
          "lookalikeClusterId (Geräte gleicher Optik in einen Cluster — Mismatch innerhalb ist dann nie ein " +
          "Vergehen), pullOffRisk, material, bauform, healthFlags, retentionNotes, archived (true = aus dem " +
          "aktiven Inventar nehmen). Nur angegebene Felder ändern " +
          "sich. ACHTUNG lookalikeClusterId: KEIN lokales Metadatenfeld — es rechnet die Geräte-Attribution " +
          "JEDER historischen Session mit Bild-Deklarations-Konflikt rückwirkend neu (inkl. device_stats + " +
          "records-Zusammensetzung). Vor dem Setzen den dryRun-diff prüfen (N-14)." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          deviceName: z.string().optional().describe("Gerät per Name (case-insensitiv). deviceName ODER deviceId."),
          deviceId: z.string().optional().describe("Gerät per id."),
          expectedVersion: expectedVersionField,
          securityLevel: z.enum(SECURITY_LEVELS).optional().describe("SECURING = sicherndes Gerät, TRUST_ONLY = Vertrauensgerät. V.a. für sichernde Geräte (KG, Halsreif); null ist keine Datenlücke."),
          lookalikeClusterId: z.string().nullable().optional().describe("Cluster-Tag gleich aussehender Geräte. null = entfernen."),
          pullOffRisk: z.boolean().nullable().optional().describe("true = abstreifbar (unsicher), false = geprüft sicher, null = nie beurteilt."),
          material: z.string().nullable().optional().describe("Edelstahl | Kunststoff | Silikon."),
          bauform: z.string().nullable().optional().describe("flach | voll | standard | Plug ..."),
          healthFlags: z.array(z.string()).optional().describe("z.B. Druckstellen, scheuert, rutscht."),
          retentionNotes: z.string().nullable().optional().describe("z.B. 'njoy: rutscht beim Entspannen'."),
          archived: z.boolean().optional().describe("true = archivieren (aus dem aktiven Inventar nehmen), false = reaktivieren."),
        },
      },
      (args, extra) => runV2Write(setDeviceMetaDef, extra, args),
    );

    server.registerTool(
      "upsert_device",
      {
        title: "Create / edit a device (inventory fields) (v2)",
        description:
          "Legt ein Gerät an (Pflicht: `name`) oder ändert seine INVENTAR-Felder (`id`): name, " +
          "description, categoryId, purchasePrice + currency, requireInspectionCode, sortOrder. Die " +
          "BEURTEILUNGS-Felder (securityLevel, pullOffRisk, material, bauform, healthFlags, " +
          "retentionNotes, lookalikeClusterId, archived) setzt weiterhin `set_device_meta` — " +
          "beide zusammen ergeben den Datensatz, den `get_devices` zeigt. Kategorie-ids stehen in " +
          "get_devices.categories; ein Preis braucht immer eine Währung. Ein ARCHIVIERTES Gerät ist " +
          "nicht bearbeitbar — erst mit `set_device_meta { archived: false }` zurückholen. Nur " +
          "angegebene Felder ändern sich." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Bestehendes Gerät bearbeiten; weglassen = neues anlegen."),
          expectedVersion: expectedVersionField,
          name: z.string().optional().describe(`Anzeigename (Pflicht beim Anlegen, max. ${DEVICE_NAME_MAX_LENGTH} Zeichen). Geht zusätzlich in die Geräte-Erkennung ein.`),
          description: z.string().nullable().optional().describe("Freitext-Beschreibung; null/leer = löschen. Geht in die Geräte-Erkennung ein."),
          categoryId: z.string().nullable().optional().describe("Kategorie-id aus get_devices.categories; null = Gerät aus der Kategorie nehmen."),
          purchasePrice: z.number().nullable().optional().describe("Kaufpreis (>= 0); null = löschen. Verlangt eine currency."),
          currency: z.enum(VALID_CURRENCIES).nullable().optional().describe("Währung des Kaufpreises: " + VALID_CURRENCIES.join(" | ") + "."),
          requireInspectionCode: z.boolean().optional().describe("Verlangt eine Kontrolle mit DIESEM Gerät den handschriftlichen Code im Foto? false schwächt die Kontrolle: die Erfüllung läuft dann über die offene Anforderung statt über den Code-Vergleich."),
          sortOrder: z.number().int().optional().describe("Position innerhalb der Kategorie (kleiner = weiter oben, Gleichstand nach Anlagedatum). Das oberste aktive Gerät ist die Vorauswahl der Erfassungs-Formulare. Weggelassen: ein neues Gerät oder eines, das die Kategorie wechselt, kommt ans Ende."),
        },
      },
      (args, extra) => runV2Write(upsertDeviceDef, extra, args),
    );

    server.registerTool(
      "delete_device",
      {
        title: "Delete or archive a device (v2)",
        description:
          "Entfernt ein Gerät aus dem Inventar — mit derselben Regel wie die Oberfläche: hängt KEIN " +
          "Eintrag daran, wird es hart gelöscht (samt Geräte- und Referenzfotos, unwiderruflich); " +
          "gibt es Einträge, wird es nur ARCHIVIERT, damit die Historie erhalten bleibt. Der dryRun " +
          "sagt vorher, welcher der beiden Fälle eintritt (`action` + `entryCount`). Zum blossen " +
          "Ausmustern reicht `set_device_meta { archived: true }`." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          deviceName: z.string().optional().describe("Gerät per Name (case-insensitiv). deviceName ODER deviceId."),
          deviceId: z.string().optional().describe("Gerät per id."),
        },
      },
      (args, extra) => runV2Write(deleteDeviceDef, extra, args),
    );

    server.registerTool(
      "weight_history",
      {
        title: "Weight history, target range and reporting gap",
        description:
          "Die Gewichts-Reihe des Trägers: Punkte je Kalendertag, aktueller Wert samt BMI, Veränderung " +
          "im Zeitraum und das gleitende 7-Tage-Mittel als Trend. Alle Werte METRISCH (kg). " +
          "`target` ist das WIRKSAME Zielgewicht — deines, solange du eines führst, sonst seines; " +
          "`subTarget` bleibt daneben stehen, `progress` sagt, wie weit er ist. " +
          "`daysSinceLastReport` ist die Zahl, an der die " +
          "Meldepflicht hängt (mehr als drei Tage ohne Angabe sind ein Vergehen, sofern die Regel " +
          "scharf ist — siehe get_context.offenseRules). `inWindow: false` heisst: ausserhalb der " +
          "Wiege-Fenster gemessen; der Wert zählt, bleibt aber aus dem Trend. `enabled: false` = das " +
          "Feature ist hier nicht freigeschaltet, dann ist die Reihe leer.",
        inputSchema: {
          days: z.number().int().positive().optional().describe("Zeitraum in Tagen; weglassen = seit Beginn."),
        },
      },
      (args) => runTool("weight_history", (u) => weightHistory(u, { days: args.days ?? null })),
    );

    server.registerTool(
      "get_shared_journal",
      {
        title: "Read the journal entries the sub shares",
        description:
          "Die Tagebuch-Einträge, die der Träger mit seiner Keyholderin TEILT — genau das, was der Mensch " +
          "im Reiter „Geteilte Einträge“ sieht. Private Einträge existieren für dich nicht, auch nicht als " +
          "Anzahl; bei `shared: \"mood_only\"` sind Text und Leitfrage leer. Je Eintrag die Dauern zu seinem " +
          "Zeitpunkt (`lockedHours`, `orgasmFreeHours`). Nur lesen: du kannst nichts anlegen, ändern oder " +
          "ein Teilen verlangen, und das Tagebuch ist freiwillig — fehlende Einträge sind kein Vergehen und " +
          "kein Anlass, nachzufragen. Braucht einen OAuth-Zugang, der dem Träger als Keyholder ZUGEORDNET " +
          "ist; die Admin-Rolle allein genügt nicht.",
        inputSchema: {
          month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe("Kalendermonat YYYY-MM in seiner Zeitzone; weglassen = die neuesten Einträge."),
          cursor: z.string().optional().describe("id des letzten Eintrags der vorigen Antwort, wenn `hasMore` true war."),
        },
      },
      (args, extra) =>
        runTool("get_shared_journal", (u) =>
          sharedJournal(u, callerUserId(extra as ToolExtra), { month: args.month, cursor: args.cursor })),
    );

    server.registerTool(
      "log_weight",
      {
        title: "Record a weight measurement (v2)",
        description:
          "Trägt eine Messung für den Träger nach — METRISCH (kg). Höchstens EINE je Kalendertag " +
          "(seiner Zeitzone): eine zweite ersetzt die erste, `replaced` sagt es. Anders als beim " +
          "Träger braucht dein Eintrag keinen Foto-Beleg — du stehst nicht vor seiner Waage. " +
          "Erreicht der Wert das Ziel oder verfehlt es wieder, geht darüber die übliche Meldung raus." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          weightKg: z.number().describe("Gewicht in Kilogramm (20–300)."),
          measuredAt: z.string().optional().describe("ISO-Zeitpunkt der Messung; weglassen = jetzt. Nicht in der Zukunft."),
          note: z.string().optional().describe("Kurze Notiz zur Messung."),
        },
      },
      (args, extra) => runV2Write(logWeightDef, extra, args),
    );

    server.registerTool(
      "set_weight_tracking",
      {
        title: "Set weight-tracking settings",
        description:
          "Sets EVERYTHING you can set about weight tracking: the master switch for this wearer, the weighing " +
          "windows, and YOUR target weight. Only provided fields change; read the current values from " +
          "weight_history first. `windows` REPLACES the whole list (that is how a window is retimed, added or " +
          "deleted) — pass every window you want to keep. `windows:[]` clears them, which does NOT stop the " +
          "weighing: with no windows any time of day counts (the reporting duty is a separate rule, see " +
          "get_context.offenseRules). `targetKg` is YOUR target — it applies over the wearer's own, which stays " +
          "visible; `null` withdraws it and his applies again. The dry run reports `underweightWarning` when " +
          "your number would put him below BMI 18.5 — it is set anyway, but ask him first. Switching the master " +
          "switch OFF also switches the missed-report offence rule off, so the time it was unavailable does not " +
          "count against him." + KEYHOLDER_SILENT,
        inputSchema: {
          enabled: z.boolean().optional().describe("Enable weight tracking for this wearer at all?"),
          windows: z.array(z.object({
            start: z.string().describe(`Window start, "HH:MM" in the wearer's local time (00:00–23:59).`),
            durationMin: z.number().int().describe(
              `How long the window stays open, in minutes (${WEIGHING_WINDOW_DURATION_RANGE.min}–${WEIGHING_WINDOW_DURATION_RANGE.max}). Start + duration must stay within the same day.`,
            ),
            days: weekdayDaysField("Weekdays it applies to"),
            remind: z.boolean().optional().describe(
              "Remind him when this window opens and he has not logged a value that day? Mail and push; he can switch the channel off in his own settings. Default false.",
            ),
          })).optional().describe(
            `The complete new list of weighing windows (max ${WEIGHING_WINDOWS_MAX}), replacing the current one. A window cannot cross midnight.`,
          ),
          targetKg: z.number().nullable().optional().describe("YOUR target weight in kg; null withdraws it (his own applies again)."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_weight_tracking", extra, args, (u) => mcpSetWeightTracking(u, args)),
    );

    server.registerTool(
      "set_box",
      {
        title: "Set key-box settings",
        description:
          "Sets what you can decide about his key box: `requireBolt` and `photoDeadlineHours`. With `requireBolt` ON his " +
          "„locked\" entry is only the CALL to the box — he counts as locked when the box reports the bolt shut, " +
          "and until then NOTHING starts: no lock period, no lock request fulfilled, no wearing time, and the " +
          "re-lock deadline after a cleaning break keeps running. Read the current state in `get_context.box` " +
          "and the box itself in `get_box_state`. Switching it OFF completes a call that is waiting right now — " +
          "that is the way out when the box has stopped reporting; the dry run says whether one is waiting. " +
          "With a LockMeBox the rule is ALWAYS on and this tool changes NOTHING there (no value written, no waiting call " +
          "completed; `get_context.box.boltAlways` says so) — a dead box is then for him to withdraw his call." + KEYHOLDER_SILENT,
        inputSchema: {
          requireBolt: z.boolean().optional().describe(
            "Does his lock take effect only once the box reports the bolt shut? Off = it takes effect the moment he records it.",
          ),
          photoDeadlineHours: z.number().int().min(BOX_PHOTO_DEADLINE_HOURS_RANGE.min).max(BOX_PHOTO_DEADLINE_HOURS_RANGE.max).optional().describe(
            "Hours after the bolt closes within which he must send the box photo. Missing it is the offense `box_photo_missing` — only if that rule is on (set_offense_rules; default off).",
          ),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_box", extra, args, (u) => mcpSetBox(u, args)),
    );

    server.registerTool(
      "set_weight_release",
      {
        title: "Tie the next orgasm to a weight",
        description:
          "Sets the condition that unlocks the next orgasm: once the AVERAGE of the last few days reaches " +
          "`thresholdKg`, an orgasm window (GELEGENHEIT) opens by itself at his next weigh-in. The average, " +
          "not a single day's value — one weigh-in varies by one to two kilos, and hanging a release on that " +
          "means letting table salt decide. Only the FIRST weigh-in of a day is evaluated, so he cannot " +
          "re-weigh until it fits. It never creates an offence: the consequence is waiting. The condition is " +
          "CONSUMED once it opens a window — set the next one yourself. `withdraw: true` takes the open one " +
          "back. Run it with `dryRun` first: the preview reports his current average, and „below 74 kg\" means " +
          "something entirely different at 74.2 than at 82." + KEYHOLDER_SILENT,
        inputSchema: {
          thresholdKg: z.number().optional().describe(
            "The weight his average must reach, in kg. Required unless `withdraw` is set.",
          ),
          direction: z.enum(["below", "above"]).optional().describe(
            "Must the average be BELOW the threshold (losing weight, the default) or ABOVE it (gaining)?",
          ),
          averageDays: z.number().int().optional().describe(
            `Width of the average in CALENDAR days (${RELEASE_AVERAGE_DAYS_RANGE.min}–${RELEASE_AVERAGE_DAYS_RANGE.max}, default ${RELEASE_AVERAGE_DAYS_RANGE.fallback}).`,
          ),
          minMeasurements: z.number().int().optional().describe(
            `How many weigh-ins must fall inside that window for the average to count (default ${RELEASE_MIN_MEASUREMENTS_RANGE.fallback}). Must not exceed averageDays — that would be unmeetable.`,
          ),
          stepKg: z.number().optional().describe(
            "How far the threshold moves TOWARD him each day, in kg. 0 (default) keeps it fixed. With a step it comes to meet him, so he will get there eventually — the only question is how many days it costs.",
          ),
          notBeforeAt: z.string().optional().describe(
            "ISO timestamp: nothing opens before this, whatever the scale says. Required unless `withdraw` is set.",
          ),
          windowHours: z.number().int().optional().describe(
            `How long the orgasm window stays open once it triggers (default ${RELEASE_WINDOW_HOURS_RANGE.fallback} h).`,
          ),
          openingAllowed: z.boolean().optional().describe(
            "May he open the device to perform the orgasm during that window? Default false.",
          ),
          message: z.string().nullable().optional().describe("Free text carried into the orgasm window."),
          withdraw: z.boolean().optional().describe("Take back the open condition instead of setting one."),
          reason: reasonField,
          dryRun: dryRunFieldV1,
        },
      },
      (args, extra) => runWriteTool("set_weight_release", extra, args, (u) => mcpSetWeightRelease(u, args)),
    );

    server.registerTool(
      "upsert_category",
      {
        title: "Create / edit a device category (v2)",
        description:
          "Legt eine Geräte-Kategorie an (Pflicht: `name`) oder ändert sie (`id`). Beschriftung: name, " +
          "color, icon, sortOrder. REGELN: `trackingEnabled` (false = Inventar-Kategorie, es werden " +
          "GAR KEINE Trage-Sessions gemessen — die Kategorie verschwindet damit aus device_stats), " +
          "`requirePhoto` (Trage-Beginn braucht ein Foto), `allowVorgaben` (Trainingsziele auf dieser " +
          "Kategorie erlaubt). Bei der eingebauten KG-Kategorie sind diese drei UNVERÄNDERLICH, " +
          "Beschriftung und Sortierung dort aber änderbar. Der Slug wird aus dem Namen abgeleitet und " +
          "bleibt danach stehen. Lege eine neue Kategorie möglichst mit `firstDeviceName` an: eine " +
          "Kategorie ohne Gerät ist eine Sackgasse, erfassen lässt sich darin nichts. Kein " +
          "`expectedVersion` — Kategorien führen bewusst kein Versions-Token, hier gilt last write wins." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Bestehende Kategorie bearbeiten; weglassen = neue anlegen."),
          name: z.string().optional().describe(`Anzeigename (Pflicht beim Anlegen, max. ${CATEGORY_NAME_MAX_LENGTH} Zeichen).`),
          color: z.enum(CATEGORY_COLORS).optional().describe("Farb-Token der Kategorie."),
          icon: z.enum(CATEGORY_ICONS).optional().describe("Symbol-Name aus CATEGORY_ICONS. Die meisten sind lucide-Namen, vier sind eigene Zeichnungen (Plug, Handcuffs, RingO, Gag)."),
          sortOrder: z.number().int().optional().describe("Sortierung in den Listen (kleiner = weiter oben)."),
          trackingEnabled: z.boolean().optional().describe("false = Inventar-Kategorie ohne Zeiterfassung. Nicht an der KG-Kategorie setzbar."),
          requirePhoto: z.boolean().optional().describe("true = ein Trage-Beginn verlangt ein Foto. Nicht an der KG-Kategorie setzbar."),
          allowVorgaben: z.boolean().optional().describe("false = auf dieser Kategorie sind keine Trainingsziele erlaubt. Nicht an der KG-Kategorie setzbar."),
          firstDeviceName: z.string().optional().describe("Nur beim Anlegen: Name des ersten Geräts, im selben Vorgang mit angelegt."),
        },
      },
      (args, extra) => runV2Write(upsertCategoryDef, extra, args),
    );

    server.registerTool(
      "delete_category",
      {
        title: "Delete a device category (v2)",
        description:
          "Löscht eine Geräte-Kategorie — endgültig und nur, wenn nichts mehr daran hängt: die " +
          "eingebaute KG-Kategorie nie, und solange Geräte (auch archivierte) oder Trainingsziele " +
          "(auch historische) darauf verweisen, lehnt der Aufruf ab und nennt die Zahlen. Erst " +
          "umhängen (`upsert_device { categoryId }`) oder wegräumen, dann löschen." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Kategorie per id. id ODER categoryName."),
          categoryName: z.string().optional().describe("Kategorie per Name (case-insensitiv)."),
        },
      },
      (args, extra) => runV2Write(deleteCategoryDef, extra, args),
    );

    server.registerTool(
      "set_health_hold",
      {
        title: "Set / clear health hold (v2)",
        description:
          "Setzt oder löst die Gesundheits-Zurückhaltung (explain_model, Abschnitt 6b). Das ist ein " +
          "SCHALTER, kein blosses Signal: solange er läuft, erreicht den Träger KEINE DIREKTIVE — weder " +
          "eine terminierte noch eine sofort gestellte (die Erstellung wird mit HEALTH_HOLD_ACTIVE " +
          "abgewiesen), dazu keine Auto-Kontrollen, keine Eskalation und keine Wiege-Erinnerung. Was " +
          "VOR der Pause entstanden ist, wird ihm weiterhin gemeldet. Eine laufende " +
          "Sperrzeit wird nicht durchgesetzt (Öffnen ist gedeckt, der Riegel geht auf, die Sperre läuft " +
          "danach weiter), und aus der Pausenzeit entsteht kein abgeleitetes Vergehen. Beim Setzen " +
          "fallen die offenen Kontrollen, beim Lösen rücken die Fristen laufender Aufgaben nach. " +
          "active=true braucht healthReason (z.B. 'Migräne/Aura', 'Nacht-Auszeit'); active=false löst " +
          "den aktiven Hold. Bestand: keyholder_dashboard.healthHold und get_context.healthHold. " +
          "NUR nutzen bei gesundheitlichen Themen, die EFFEKTIV einen " +
          "Einfluss auf die Keuschhaltung haben (z.B. verhindern sie das Tragen, eine Kontrolle, eine " +
          "Direktive) — nicht bei beliebigen gesundheitlichen Erwähnungen ohne Bezug zur Keuschhaltung. " +
          "Hinweis: `healthReason` ist der medizinische Grund für den Hold selbst — zusätzlich zum " +
          "separaten PFLICHT-`reason` (Audit-Begründung der Aktion, siehe unten)." + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          active: z.boolean().describe("true = Hold aktivieren (healthReason nötig), false = aktiven Hold lösen."),
          healthReason: z.string().optional().describe("Medizinischer Grund der Zurückhaltung (Pflicht bei active=true)."),
        },
      },
      (args, extra) => runV2Write(setHealthHoldDef, extra, args),
    );

    server.registerTool(
      "waive_box_photo",
      {
        title: "Waive the due box photo (v2)",
        description:
          "Erlässt das Box-Foto, das nach „Riegel zu\" fällig wurde (explain_model: Box-Foto). Der Notausgang " +
          "für den Fall, dass der Träger das Bild nicht beschaffen kann (Kamera defekt, Schlüssel im Fenster " +
          "nicht zu erkennen) — der Verschluss selbst bleibt gültig und unberührt. Nur sinnvoll, solange " +
          "`keyholder_dashboard`/`get_box_state` ein fälliges Box-Foto zeigen; sonst lehnt der Aufruf ab. " +
          "Kein Ersatz für die Kontrolle: Kontrollen verlangen ihr Box-Foto weiterhin." + V2_WRITE_NOTE,
        inputSchema: { ...writeMetaFields },
      },
      (args, extra) => runV2Write(waiveBoxPhotoDef, extra, args),
    );

    server.registerTool(
      "upsert_appointment",
      {
        title: "Create / edit an appointment (v2)",
        description:
          "Legt einen Einzeltermin an oder bearbeitet ihn (id): geräte-frei-Termine (Arzt, Therapie), " +
          "Hitze-Ausnahmen. deviceFree markiert geräte-freie Termine. Echte Termine mit belastbarem " +
          "`when`/`typ` anlegen." + CONTEXT_QUALITY_NOTE + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Bestehenden Termin bearbeiten; weglassen = neuer."),
          expectedVersion: expectedVersionField,
          when: z.string().optional().describe("Zeitpunkt (ISO 8601). Pflicht beim Anlegen."),
          typ: z.string().nullable().optional().describe("z.B. Therapie, Arzt."),
          deviceFree: z.boolean().optional().describe("Geräte-freier Termin?"),
          note: z.string().nullable().optional().describe("Notiz zum Termin."),
        },
      },
      (args, extra) => runV2Write(upsertAppointmentDef, extra, args),
    );

    server.registerTool(
      "upsert_recurring_context",
      {
        title: "Create / edit a recurring weekly/monthly context (v2)",
        description:
          "Legt einen wiederkehrenden Slot an oder bearbeitet ihn (id): HO-Tage, Bürotage, Pilates-Slots. " +
          "weekday 0=So..6=Sa. Ohne ordinal = JEDE Woche. Mit ordinal = nur der n-te <weekday> im Monat " +
          "(1..5) oder der letzte (-1) — z.B. 'erster Mittwoch im Monat' = weekday:3, ordinal:1. " +
          "deviceFree markiert geräte-freie Slots. exclusionDates nennt Daten, an denen der Slot " +
          "AUSFÄLLT (Ferien/Feiertage) — damit 'Findet am X statt?' aus der API beantwortbar ist statt " +
          "aus dem Freitext. Echte, wiederkehrende Muster mit klarem `label` anlegen." + CONTEXT_QUALITY_NOTE + V2_WRITE_NOTE,
        inputSchema: {
          ...writeMetaFields,
          id: z.string().optional().describe("Bestehenden Slot bearbeiten; weglassen = neuer."),
          expectedVersion: expectedVersionField,
          label: z.string().optional().describe("Bezeichnung, z.B. 'Home Office' (Pflicht beim Anlegen)."),
          weekday: z.number().int().min(0).max(6).optional().describe("Wochentag 0=So..6=Sa (Pflicht beim Anlegen)."),
          ordinal: z.union([z.literal(-1), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable().optional()
            .describe("Weglassen/null = jede Woche. 1..5 = n-ter <weekday> im Monat, -1 = letzter <weekday> im Monat."),
          deviceFree: z.boolean().optional().describe("Geräte-freier Slot?"),
          exclusionDates: z.array(z.string()).optional().describe("Ausnahme-Daten YYYY-MM-DD, an denen der Slot NICHT stattfindet. Leeres Array = Ausnahmen löschen."),
          note: z.string().nullable().optional().describe("Notiz zum Slot."),
        },
      },
      (args, extra) => runV2Write(upsertRecurringContextDef, extra, args),
    );
}

/**
 * Das Bild-Werkzeug. Wird nur registriert, wenn der Sub-Schlüssel passt — das entscheidet der
 * Aufrufer, siehe `buildAuthHandler`.
 *
 * Nicht registrieren statt registrieren-und-verweigern: ohne Schlüssel erscheint es nicht einmal in
 * `tools/list`. Ein Werkzeug, das da ist und „nein" sagt, ist eine Ankündigung; eines, das nicht
 * existiert, ist keine.
 */
function registerImageTool(server: McpServer) {
  server.registerTool(
    "get_image",
    {
      title: "Fetch one photo",
      description:
        "Returns ONE named photo so you can look at it yourself. On demand only — nothing is " +
        "delivered automatically. Use it when you want to check something specific: how the device " +
        "sits after a change, the skin under the ring, or to read the device recognition yourself " +
        "when deviceCheck reports something uncertain. " +
        "The sources: \"entry\" is the entry's own photo — device/seal for VERSCHLUSS, the control " +
        "photo for PRUEFUNG; \"box\" is the shot through the key-box window; \"task_proof\" is a " +
        "submitted task proof. Which field addresses which source is written on the fields " +
        "themselves. Returns the image plus a caption naming the entry and the capture time. " +
        `LIMITS — these are rules, not faults: only entries recorded within the last ${MCP_IMAGE_MAX_AGE_H}h have a ` +
        `retrievable photo, and you may fetch ${MCP_IMAGE_PER_HOUR} per hour, ${MCP_IMAGE_PER_DAY} per day. list_entries still lists the ` +
        "whole archive; most of it has no image you can reach. Pick the one you actually want to " +
        "look at, and ask the user directly for anything older.",
      inputSchema: {
        source: z.enum(["entry", "box", "task_proof"]).describe("Which photo to fetch."),
        entryId: z.string().optional().describe("Entry id from list_entries. Required for source entry/box."),
        taskId: z.string().optional().describe("Task id from keyholder_dashboard.openTasks. Required for source task_proof."),
        proofIndex: z.number().int().min(1).optional().describe("1-based proof position, same address as review_task_proof. Required for source task_proof."),
      },
    },
    (args) => runToolWith(
      "get_image",
      async (username) => {
        const img = await loadMcpImage(username, args);
        // Wer welches Bild wann gesehen hat, gehört ins Instanz-Log — nicht als Kontrolle, sondern
        // damit ein Abruf überhaupt eine Spur hinterlässt. Hier und nicht im Renderer: `render` ist
        // als reine Abbildung dokumentiert, und dies ist sein erster Nutzer.
        // Scope "MCP" wie `logMcpWrite`, damit ein grep alles vom MCP findet. `redactDigits`, weil
        // die Bildunterschrift Freitext des Keyholders trägt (Aufgaben-Titel, Nachweis-Beschreibung)
        // — genau der Ort, an dem versehentlich ein Kontroll-Code steht, und die Logs bleiben ein
        // halbes Jahr liegen.
        structuredLog("MCP", "image", { source: args.source, caption: redactDigits(img.caption) });
        return img;
      },
      // Die Bildunterschrift steht VOR dem Bild: sie sagt, was gleich kommt, und bleibt lesbar,
      // falls der Client den Bild-Block nicht darstellen kann.
      (img) => [
        { type: "text", text: img.caption },
        { type: "image", data: img.base64, mimeType: img.mediaType },
      ],
    ),
  );
}

/**
 * Der Fingerabdruck der Werkzeug-Oberfläche, GEMESSEN an den Definitionen, die der Client bekommt.
 *
 * Dafür läuft die Registrierung ein zusätzliches Mal gegen einen Sammler statt gegen einen Server.
 * Der Umweg ist Absicht: eine von Hand gepflegte Versionszahl neben den Werkzeugen wäre genau die
 * Sorte Angabe, die beim nächsten Beschreibungs-Wechsel stehen bleibt. Was hier herauskommt, kann
 * per Konstruktion nicht danebenliegen — es IST die Oberfläche.
 *
 * `imagesVisible` geht mit ein, weil es ein Werkzeug erscheinen und verschwinden lässt: eine
 * Sitzung, die vor der Freischaltung verbunden hat, kennt `get_image` nicht.
 *
 * Exportiert für `toolSurfaceRegistration.test.ts`: die Messung schickt jedes der registrierten
 * Schemas durch `z.toJSONSchema`, und ein Wurf dort träfe den Handler-Bau — also den gesamten
 * MCP-Endpunkt. Das gehört an den echten Registrierungen geprüft, nicht an einer Stichprobe.
 */
export function measureToolSurface(imagesVisible: boolean): string {
  // Der Briefing-Text zählt mit: er wird genauso EINMAL beim Verbinden gelesen und nennt Werkzeuge
  // und Regeln beim Namen. Ohne ihn liesse ein Deploy, der nur das Briefing umschreibt, den
  // Fingerabdruck stehen — der Envelope bestätigte der Sitzung dann ihren veralteten Text als
  // aktuell, was schlimmer ist als gar kein Signal. NICHT dabei: der finale Text mitsamt
  // `toolSurfaceNotice()` (der enthält den Wert selbst, das wäre zirkulär) und das Abbild der
  // Keyholder-Regeln, das seinen eigenen Immer-frisch-Zeiger hat.
  const collected: { name: string; surface: string }[] = [
    { name: "", surface: MCP_SERVER_INSTRUCTIONS + KEYHOLDER_RULES_POINTER },
  ];
  const collector = {
    registerTool(name: string, config: { title?: string; description?: string; inputSchema: z.ZodType }) {
      // `inputSchema` ist hier immer das strikte Zod-Objekt: `makeInputsStrict` läuft mit und setzt
      // es für jedes Werkzeug, auch für die parameterlosen. Also exakt das, woraus der Client sein
      // JSON-Schema bekommt — samt der Parameter-Beschreibungen, um die es hier vor allem geht.
      const input = JSON.stringify(z.toJSONSchema(config.inputSchema));
      collected.push({ name, surface: `${config.title ?? ""}${config.description ?? ""}${input}` });
    },
  } as unknown as McpServer;
  registerTools(collector);
  if (imagesVisible) registerImageTool(collector);
  return computeToolSurfaceFingerprint(collected);
}

/** Baut den auth-umhüllten MCP-Handler. Async, weil die Server-Instructions erst per await-Helfer
 *  (best-effort DB-Read der Keyholder-Regeln) befüllt werden. */
async function buildAuthHandler(): Promise<(req: Request) => Promise<Response>> {
  // Der Sub-Schlüssel braucht die Datenbank, die Werkzeug-Registrierung ist synchron — deshalb hier
  // auflösen. Das Tor steht damit an genau einer Stelle, dort wo der Wert entsteht.
  const imagesVisible = await mcpImageToolVisible();
  // VOR den Instructions: der Fingerabdruck gehört in ihren Text.
  //
  // In try/catch, weil die Messung ein Diagnose-Hilfsmittel ist und nie der Grund sein darf, dass
  // der MCP-Endpunkt nicht hochkommt. Fällt sie aus, bleibt der Wert "unknown" — die Sitzung
  // bekommt dann keinen Stale-Hinweis, aber alles andere funktioniert.
  try {
    setToolSurfaceFingerprint(measureToolSurface(imagesVisible));
  } catch (e) {
    structuredLog("MCP", "tool-surface-failed", { error: (e as Error).message });
  }
  const instructions = await buildServerInstructions();
  const handler = createMcpHandler(
    (server) => {
      registerTools(server);
      if (imagesVisible) registerImageTool(server);
    },
    { instructions },
  );
  return withMcpAuth(handler, verifyToken, { required: true });
}

/** Memoisierter Handler: einmal beim ersten Request gebaut (Instructions = Stand beim Start; Refresh
 *  bei Deploy/Neustart). Der frische Wert der Keyholder-Regeln bleibt das Dashboard-Feld. */
let authHandlerPromise: Promise<(req: Request) => Promise<Response>> | null = null;
function getAuthHandler(): Promise<(req: Request) => Promise<Response>> {
  return (authHandlerPromise ??= buildAuthHandler());
}

/** Constant-time bearer-token comparison — avoids timing side-channels on MCP_TOKEN.
 *  Compares SHA-256 digests so the comparison is always fixed-length regardless of
 *  the token length (eliminates the truncation risk of a pad-and-slice approach). */
function tokenMatches(token: string, expected: string): boolean {
  const a = createHash("sha256").update(token).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Verifies an incoming MCP bearer token.
 * Priority:
 *   1. OAuth access token (issued via /api/oauth/token) — preferred, supports mobile
 *   2. Static MCP_TOKEN env var — legacy fallback for Claude Desktop config
 */
const verifyToken = async (_req: Request, token?: string) => {
  if (!token) return undefined;

  // 1. OAuth access token — carries the authorizing user's id (used to gate write tools).
  const oauthRecord = await verifyAccessToken(token);
  if (oauthRecord) {
    // Lese- UND Schreib-Werkzeuge zeigen Keyholder-Daten: der Nutzer hinter dem Token muss JETZT Admin
    // sein. So verfallen auch Tokens, die vor dieser Regel an Nichtadmins gingen, und die eines
    // gelöschten oder herabgestuften Admins.
    if (!(await checkMcpKeyholder(oauthRecord.userId)).ok) return undefined;
    return { token, scopes: oauthRecord.scopes.split(" "), clientId: oauthRecord.clientId, extra: { userId: oauthRecord.userId } };
  }

  // 2. Static bearer token fallback — read-only (no user identity → cannot pass the keyholder check).
  const expected = process.env.MCP_TOKEN;
  if (expected && tokenMatches(token, expected)) {
    return { token, scopes: ["read"], clientId: "mcp-client" };
  }

  return undefined;
};

/** Gate the whole endpoint behind ENABLE_MCP — disabled instances return 404. Der Handler wird lazy
 *  beim ersten Request gebaut (await-befüllte Instructions), danach memoisiert. */
function gated() {
  return async (req: Request): Promise<Response> => {
    if (process.env.ENABLE_MCP !== "true") return new Response("Not Found", { status: 404 });
    const authHandler = await getAuthHandler();
    return authHandler(req);
  };
}

export const GET = gated();
export const POST = gated();
