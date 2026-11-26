import { describe, it, expect, vi, afterEach } from "vitest";
import { visionHealthProbe } from "./openaiCompatible";
import { resolveVisionFrom } from "./config";

const CONFIG = resolveVisionFrom(
  null,
  { VERIFY_PROVIDER: "local", LOCAL_VISION_BASE_URL: "http://box.test:11434/v1", LOCAL_VISION_MODEL: "m" },
  new Date(),
);

const abortError = () => Object.assign(new Error("This operation was aborted"), { name: "AbortError" });

/** Antwortet je Adresse: die Inferenz hängt bis zum Timeout, `/models` kommt (oder nicht) sofort. */
function stubFetch(models: "ok" | "refused" | "http500") {
  const calls: string[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    calls.push(url);
    if (url.endsWith("/chat/completions")) {
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(abortError())));
    }
    if (models === "refused") return Promise.reject(new Error("fetch failed"));
    return Promise.resolve(new Response("{}", { status: models === "ok" ? 200 : 500 }));
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("visionHealthProbe", () => {
  it("Timeout bei erreichbarem Dienst (Slots belegt) ist kein Ausfall", async () => {
    const calls = stubFetch("ok");
    expect(await visionHealthProbe(CONFIG, 20)).toMatchObject({ ok: true, busy: true });
    expect(calls.at(-1)).toBe("http://box.test:11434/v1/models");
  });

  it("Timeout UND /models nicht erreichbar bleibt Ausfall", async () => {
    stubFetch("refused");
    const res = await visionHealthProbe(CONFIG, 20);
    expect(res).toMatchObject({ ok: false, error: "This operation was aborted" });
  });

  it("Timeout und /models mit HTTP-Fehler bleibt Ausfall", async () => {
    stubFetch("http500");
    expect((await visionHealthProbe(CONFIG, 20)).ok).toBe(false);
  });

  it("Verbindungsfehler der Inferenz springt nicht auf /models über", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => { calls.push(url); return Promise.reject(new Error("ECONNREFUSED")); });
    expect(await visionHealthProbe(CONFIG, 20)).toMatchObject({ ok: false, error: "ECONNREFUSED" });
    expect(calls).toHaveLength(1);
  });
});
