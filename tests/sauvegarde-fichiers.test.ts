import { describe, expect, it, vi } from "vitest";
import { creerFichier, conserverSecurite } from "../src/features/sauvegarde/fichiers";

const fichiers = vi.hoisted(() => ({ ecrire: vi.fn() }));
vi.mock("expo-file-system", () => ({
  Paths: { document: "file:///doma-test" },
  Directory: class { create() {} },
  File: class { uri = "file:///doma-test/copie.db"; create() {} write(contenu: Uint8Array | string) { return fichiers.ecrire(contenu); } },
}));
describe("Copies de sécurité natives", () => {
  it("attend la fin de l’écriture SDK 58 avant d’annoncer le fichier", async () => {
    let terminer!: () => void;
    fichiers.ecrire.mockReturnValueOnce(new Promise<void>((resolve) => { terminer = resolve; }));
    let cree = false;
    const operation = creerFichier(new Uint8Array([1, 2]), "test.db").then(() => { cree = true; });
    await Promise.resolve(); expect(cree).toBe(false);
    terminer(); await operation; expect(cree).toBe(true);
  });
  it("propage un échec disque pour bloquer la migration", async () => {
    fichiers.ecrire.mockRejectedValueOnce(new Error("Disque plein"));
    await expect(conserverSecurite(new Uint8Array([1]), 5)).rejects.toThrow("Disque plein");
  });
});
