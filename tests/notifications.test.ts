import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/db/driver";
import { createNodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { ensureFoyer } from "../src/db/repositories/foyer";
import type { Rappel } from "../src/db/rules/rappels";
import { reconcilierNotifications, inspecterNotifications } from "../src/features/notifications";

const etat = vi.hoisted(() => ({ db: null as Db | null, foyerId: "", autoriser: true, planifier: vi.fn(), annuler: vi.fn(), liste: [] as { identifier: string; content: { data?: Record<string, unknown> } }[] }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../src/db/client", () => ({ generationFoyer: 0, getDatabase: async () => ({ db: etat.db!, foyerId: etat.foyerId }) }));
vi.mock("expo-notifications", () => ({ getPermissionsAsync: async () => ({ granted: etat.autoriser }), getAllScheduledNotificationsAsync: async () => etat.liste, cancelScheduledNotificationAsync: etat.annuler, scheduleNotificationAsync: etat.planifier, setNotificationCategoryAsync: async () => null, SchedulableTriggerInputTypes: { DATE: "date" } }));

const rappel: Rappel = { cle: "peremption:2026-12-20", titre: "Lait", texte: "À vérifier", date: new Date("2026-12-20T07:30:00Z"), destination: "/stock", lots: ["lait"] };
describe("Réconciliation des notifications", () => {
  beforeEach(async () => {
    etat.db = createNodeDb(); await runMigrations(etat.db); etat.foyerId = await ensureFoyer(etat.db);
    etat.autoriser = true; etat.liste = [];
    etat.annuler.mockReset(); etat.planifier.mockReset();
    etat.planifier.mockImplementation(async (requete: typeof etat.liste[number]) => { etat.liste.push(requete); return requete.identifier; });
  });
  it("annule les rappels Doma obsolètes mais laisse les autres identifiants", async () => {
    etat.liste = [{ identifier: "doma:ancien", content: {} }, { identifier: "autre", content: {} }];
    await reconcilierNotifications([rappel]);
    expect(etat.annuler).toHaveBeenCalledWith("doma:ancien"); expect(etat.annuler).not.toHaveBeenCalledWith("autre");
    expect(etat.planifier).toHaveBeenCalledTimes(1);
    await reconcilierNotifications([rappel]);
    expect(etat.planifier).toHaveBeenCalledTimes(1);
  });
  it("expose le refus de permission sans faux rappel programmé", async () => {
    etat.autoriser = false;
    await reconcilierNotifications([rappel]);
    expect(etat.planifier).not.toHaveBeenCalled();
    expect((await inspecterNotifications()).autorisation).toContain("Non autorisées");
  });
  it("propage un échec OS et permet un nouvel essai", async () => {
    etat.planifier.mockRejectedValueOnce(new Error("OS indisponible"));
    await expect(reconcilierNotifications([rappel])).rejects.toThrow("OS indisponible");
    await expect(reconcilierNotifications([rappel])).resolves.toBeUndefined();
  });
});
