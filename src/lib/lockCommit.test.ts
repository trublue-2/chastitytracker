import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * `lockAwaitsBolt` — die Entscheidung, ob ein neuer Verschluss auf den Riegel wartet
 * (docs/riegel-konzept.md).
 *
 * Gepinnt werden die vier Ausstiege, denn jeder von ihnen ist ein Fall, in dem NIE eine Meldung
 * käme: der Eintrag hinge dann für immer, und der Träger wäre dauerhaft nicht verschlossen, obwohl
 * er alles richtig gemacht hat.
 */

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/boxPhotoDueService", () => ({ markBoxPhotoDue: vi.fn() }));
vi.mock("@/lib/healthHold", () => ({ isHealthHoldActive: vi.fn(async () => false) }));

import { lockAwaitsBolt, openAwaitsBolt, boxReportedLockedSafe, boxForbidsBreakingOpen } from "./lockCommit";
import { markBoxPhotoDue } from "@/lib/boxPhotoDueService";
import { isHealthHoldActive } from "@/lib/healthHold";

type BoxRow = { locked: boolean; reportedLocked: boolean | null; lastSyncAt: Date | null; kind?: string };

/** Ein Prisma-Stub in der Rolle des Transaktions-Clients — mehr liest die Funktion nicht. */
const db = (opts: { requiresBolt: boolean; boxes: BoxRow[] }) =>
  ({
    user: { findUnique: vi.fn().mockResolvedValue({ lockRequiresBolt: opts.requiresBolt }) },
    boxStatus: { findMany: vi.fn().mockResolvedValue(opts.boxes) },
  }) as unknown as Parameters<typeof lockAwaitsBolt>[0];

const NOW = new Date("2026-08-30T12:00:00Z");
/** Vor einer Minute gesynct — innerhalb der Frische-Schwelle von zwei Minuten. */
const FRISCH = new Date("2026-08-30T11:59:00Z");
/** Vor zwei Stunden gesynct — ihr „zu" stammt aus einer Zeit vor dem Öffnen. */
const ALT = new Date("2026-08-30T10:00:00Z");

const ENV_VORHER = process.env.HEIMDALL_SYNC_SECRET;
beforeEach(() => { process.env.HEIMDALL_SYNC_SECRET = "s3cret"; });
afterEach(() => {
  if (ENV_VORHER === undefined) delete process.env.HEIMDALL_SYNC_SECRET;
  else process.env.HEIMDALL_SYNC_SECRET = ENV_VORHER;
});

describe("lockAwaitsBolt", () => {
  it("wartet, wenn der Schalter an ist und eine offene Box gemeldet hat", async () => {
    const tx = db({ requiresBolt: true, boxes: [{ locked: false, reportedLocked: false, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(true);
  });

  it("wartet nicht ohne Heimdall — es gäbe niemanden, der den Riegel meldet", async () => {
    delete process.env.HEIMDALL_SYNC_SECRET;
    const tx = db({ requiresBolt: true, boxes: [{ locked: false, reportedLocked: false, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(false);
  });

  it("wartet nicht, solange die Keyholderin den Schalter nicht umgelegt hat", async () => {
    const tx = db({ requiresBolt: false, boxes: [{ locked: false, reportedLocked: false, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(false);
  });

  it("wartet nicht im Reisefall — die Box bekommt gar kein Kommando", async () => {
    const tx = db({ requiresBolt: true, boxes: [{ locked: false, reportedLocked: false, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", false, NOW)).toBe(false);
  });

  it("wartet nicht ohne registrierte Box", async () => {
    const tx = db({ requiresBolt: true, boxes: [] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(false);
  });

  it("wartet nicht, wenn eine FRISCHE Box den Riegel schon zu meldet", async () => {
    // Sonst käme nie ein neues Ereignis und der Aufruf hinge, obwohl alles stimmt.
    const tx = db({ requiresBolt: true, boxes: [{ locked: true, reportedLocked: true, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(false);
  });

  it("wartet trotzdem, wenn dieselbe Meldung ALT ist", async () => {
    // „Zu" von vor zwei Stunden sagt nichts über jetzt — dazwischen liegt die Öffnung.
    const tx = db({ requiresBolt: true, boxes: [{ locked: true, reportedLocked: true, lastSyncAt: ALT }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(true);
  });

  it("wartet bei einer Zeile OHNE IST-Meldung, auch wenn das SOLL „zu\" sagt", async () => {
    // Der Grund, warum hier bewusst NICHT `boxIsPhysicallyLocked` steht: es fiele auf das SOLL
    // zurück, und das SOLL ist die ABSICHT — genau das, was diese Regel nicht mehr glauben will.
    // Der Spiegel hinkt zudem hinter einer Öffnung her; ein Aufruf gälte sonst unmittelbar nach
    // einer Reinigungsöffnung als vollzogen, ohne dass je ein Riegel zufiel.
    const tx = db({ requiresBolt: true, boxes: [{ locked: true, reportedLocked: null, lastSyncAt: FRISCH }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(true);
  });

  it("bei mehreren Boxen genügt EINE frische Riegel-Meldung", async () => {
    const tx = db({ requiresBolt: true, boxes: [
      { locked: false, reportedLocked: false, lastSyncAt: FRISCH },
      { locked: true, reportedLocked: true, lastSyncAt: FRISCH },
    ] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(false);
  });
});

describe("lockAwaitsBolt — LockMeBox", () => {
  it("wartet bei einer LockMeBox auch OHNE den Schalter der Keyholderin", async () => {
    const tx = db({ requiresBolt: false, boxes: [{ kind: "lockmebox", locked: false, reportedLocked: false, lastSyncAt: ALT }] });
    expect(await lockAwaitsBolt(tx, "u1", true, NOW)).toBe(true);
  });
});

/**
 * `openAwaitsBolt` — das Spiegelbild für die Öffnung, nur bei der LockMeBox. Der Stub liefert die
 * Boxen so, wie die Abfrage sie schon auf `kind: "lockmebox"` eingeengt hätte.
 */
describe("openAwaitsBolt", () => {
  const KEY_VORHER = process.env.BLE_BRIDGE_KEY;
  beforeEach(() => { process.env.BLE_BRIDGE_KEY = "000102030405060708090a0b0c0d0e0f"; });
  afterEach(() => {
    if (KEY_VORHER === undefined) delete process.env.BLE_BRIDGE_KEY;
    else process.env.BLE_BRIDGE_KEY = KEY_VORHER;
  });

  const lmb = (over: Partial<BoxRow> = {}) => ({ kind: "lockmebox", locked: true, reportedLocked: true, lastSyncAt: ALT, ...over });

  it("wartet, wenn eine LockMeBox gekoppelt ist und die Öffnung erlaubt war", async () => {
    expect(await openAwaitsBolt(db({ requiresBolt: false, boxes: [lmb()] }), "u1", true, false, NOW)).toBe(true);
  });

  it("wartet nicht, wenn die Öffnung eine Sperrzeit bricht — die Box bekommt dann kein Kommando", async () => {
    expect(await openAwaitsBolt(db({ requiresBolt: false, boxes: [lmb()] }), "u1", true, true, NOW)).toBe(false);
  });

  it("wartet nicht im Reisefall", async () => {
    expect(await openAwaitsBolt(db({ requiresBolt: false, boxes: [lmb()] }), "u1", false, false, NOW)).toBe(false);
  });

  it("wartet nicht, wenn die Instanz keine LockMeBox führt", async () => {
    delete process.env.BLE_BRIDGE_KEY;
    expect(await openAwaitsBolt(db({ requiresBolt: false, boxes: [lmb()] }), "u1", true, false, NOW)).toBe(false);
  });

  it("wartet nicht ohne LockMeBox (Heimdall: die Öffnung gilt sofort)", async () => {
    expect(await openAwaitsBolt(db({ requiresBolt: true, boxes: [] }), "u1", true, false, NOW)).toBe(false);
  });

  it("wartet nicht, wenn die Box sich gerade frisch als offen gemeldet hat", async () => {
    const tx = db({ requiresBolt: false, boxes: [lmb({ locked: false, reportedLocked: false, lastSyncAt: FRISCH })] });
    expect(await openAwaitsBolt(tx, "u1", true, false, NOW)).toBe(false);
  });
});

describe("boxReportedLockedSafe", () => {
  it("stellt das Box-Foto auch fällig, wenn der Vollzug scheitert — die Box bekommt ihre Antwort in jedem Fall", async () => {
    // `prisma` ist hier ein leerer Stub: der Vollzug wirft und wird geschluckt.
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(boxReportedLockedSafe("u1", new Date(), "box/event")).resolves.toBeUndefined();
    expect(markBoxPhotoDue).toHaveBeenCalledWith("u1");
  });
});

describe("boxForbidsBreakingOpen", () => {
  beforeEach(() => { vi.stubEnv("BLE_BRIDGE_KEY", "000102030405060708090a0b0c0d0e0f"); });
  afterEach(() => vi.unstubAllEnvs());
  const withBoxes = (kinds: string[]) => db({ requiresBolt: false, boxes: kinds.map((kind) => ({ kind, locked: true, reportedLocked: true, lastSyncAt: FRISCH })) });

  it("verwehrt den Bruch, wenn der Schlüssel in der Box liegt — LockMeBox wie Heimdall", async () => {
    expect(await boxForbidsBreakingOpen(withBoxes(["heimdall"]), "u1", true)).toBe(true);
    expect(await boxForbidsBreakingOpen(withBoxes(["lockmebox"]), "u1", true)).toBe(true);
    // „nicht erklärt" heisst wie überall: in der Box.
    expect(await boxForbidsBreakingOpen(withBoxes(["lockmebox"]), "u1", null)).toBe(true);
  });

  it("lässt den Bruch zu, wenn der Träger an den Schlüssel kommt — Reise oder keine Box", async () => {
    expect(await boxForbidsBreakingOpen(withBoxes(["lockmebox"]), "u1", false)).toBe(false);
    expect(await boxForbidsBreakingOpen(withBoxes(["heimdall"]), "u1", false)).toBe(false);
    expect(await boxForbidsBreakingOpen(withBoxes([]), "u1", true)).toBe(false);
  });

  it("meldet die Box den Riegel offen, ist sie wirklich auf — die Öffnung bleibt eintragbar", async () => {
    const tx = db({ requiresBolt: false, boxes: [{ kind: "heimdall", locked: true, reportedLocked: false, lastSyncAt: FRISCH }] });
    expect(await boxForbidsBreakingOpen(tx, "u1", true)).toBe(false);
    expect(await boxForbidsBreakingOpen(withBoxes([]), "u1", true, [{ kind: "lockmebox", reportedLocked: false }])).toBe(false);
  });

  it("ein Gesundheits-Halt deckt die Öffnung — wie in releaseLockPeriodsOnOpenDetailed", async () => {
    vi.mocked(isHealthHoldActive).mockResolvedValueOnce(true);
    expect(await boxForbidsBreakingOpen(withBoxes(["lockmebox"]), "u1", true)).toBe(false);
  });

  it("nimmt vorab geladene Boxen, statt nochmals zu fragen", async () => {
    const tx = withBoxes([]);
    expect(await boxForbidsBreakingOpen(tx, "u1", true, [{ kind: "lockmebox", reportedLocked: true }])).toBe(true);
    expect((tx as unknown as { boxStatus: { findMany: ReturnType<typeof vi.fn> } }).boxStatus.findMany).not.toHaveBeenCalled();
  });

  it("eine Box zählt nur mit eingeschalteter Kopplung — sonst erreicht sie kein Befehl", async () => {
    vi.stubEnv("BLE_BRIDGE_KEY", "");
    expect(await boxForbidsBreakingOpen(withBoxes(["lockmebox"]), "u1", true)).toBe(false);
    expect(await boxForbidsBreakingOpen(withBoxes(["heimdall"]), "u1", true)).toBe(true);
    vi.stubEnv("HEIMDALL_SYNC_SECRET", "");
    expect(await boxForbidsBreakingOpen(withBoxes(["heimdall"]), "u1", true)).toBe(false);
  });
});
