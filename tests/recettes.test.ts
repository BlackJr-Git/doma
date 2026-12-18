import { beforeEach, describe, expect, it } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations, MIGRATIONS } from "../src/db/migrate";
import { foyerActif } from "../src/db/repositories/archives";
import { upsertProduit } from "../src/db/repositories/produits";
import { archiverRecette, lireRecette, listerRecettes, sauverRecette, lireBrouillonRecette, sauverBrouillonRecette } from "../src/db/repositories/recettes";
import { lirePreferencesCuisine, sauverPreferencesCuisine } from "../src/db/repositories/preferencesCuisine";
import { exporterFoyer, restaurerCopie, lireSauvegarde } from "../src/db/repositories/sauvegardes";

const recette = { titre: "Riz aux légumes", portions: 2, ingredients: [{ libelle: "Riz", quantite: 200, unite: "g", produitId: null }], etapes: ["Cuire le riz et les légumes."] };
describe("Répertoire de recettes local", () => {
  let db: NodeDb; let foyer: string;
  beforeEach(async () => { db = createNodeDb(); await runMigrations(db); foyer = await foyerActif(db); });
  it("crée une recette complète sans inventer son temps ni son équipement", async () => {
    const id = await sauverRecette(db, foyer, recette);
    const lue = await lireRecette(db, foyer, id);
    expect(lue?.preparationMin).toBeNull(); expect(lue?.equipements).toEqual([]);
    expect(lue?.ingredients[0].quantite).toBe(200);
    expect(lue?.etapes).toEqual(recette.etapes);
    expect((await listerRecettes(db, foyer, "  LÉGUMES "))[0].id).toBe(id);
  });
  it("refuse une modification périmée sans altérer les ingrédients", async () => {
    const id = await sauverRecette(db, foyer, recette);
    await sauverRecette(db, foyer, { ...recette, titre: "Riz du soir" }, { id, revision: 0 });
    await expect(sauverRecette(db, foyer, { ...recette, ingredients: [] }, { id, revision: 0 })).rejects.toThrow();
    await expect(sauverRecette(db, foyer, recette, { id, revision: 0 })).rejects.toThrow("modifiée");
    expect((await lireRecette(db, foyer, id))?.revision).toBe(1);
    expect((await lireRecette(db, foyer, id))?.titre).toBe("Riz du soir");
  });
  it("refuse un produit d’un autre foyer ou un produit ménager", async () => {
    await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('autre', 'Autre')");
    const produitId = await upsertProduit(db, "autre", { nom: "Riz" });
    await expect(sauverRecette(db, foyer, { ...recette, ingredients: [{ ...recette.ingredients[0], produitId }] })).rejects.toThrow("alimentaire");
    expect(await listerRecettes(db, foyer)).toHaveLength(0);
    const menager = await upsertProduit(db, foyer, { nom: "Lessive", type: "menager" });
    await expect(sauverRecette(db, foyer, { ...recette, ingredients: [{ ...recette.ingredients[0], produitId: menager }] })).rejects.toThrow("alimentaire");
  });
  it("archive sans effacer l’historique ni exposer une autre recette", async () => {
    const id = await sauverRecette(db, foyer, recette);
    await expect(archiverRecette(db, "autre", id, 0)).rejects.toThrow();
    await archiverRecette(db, foyer, id, 0);
    expect(await listerRecettes(db, foyer)).toHaveLength(0);
    expect(await lireRecette(db, foyer, id)).toBeNull();
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM recette_ingredients WHERE recette_id = ?", [id])).toEqual({ n: 1 });
  });
  it("conserve les champs intermédiaires dans un brouillon, isolé par foyer", async () => {
    await sauverBrouillonRecette(db, foyer, "nouvelle", { quantite: "1,", titre: "" });
    expect(await lireBrouillonRecette(db, foyer, "nouvelle")).toEqual({ quantite: "1,", titre: "" });
    expect(await lireBrouillonRecette(db, "autre", "nouvelle")).toBeNull();
  });
  it("annule toute l’écriture si une étape ne peut pas être enregistrée", async () => {
    await db.execAsync("CREATE TRIGGER refuser_etape BEFORE INSERT ON recette_etapes BEGIN SELECT RAISE(ABORT, 'disque indisponible'); END");
    await expect(sauverRecette(db, foyer, recette)).rejects.toThrow("disque");
    expect(await listerRecettes(db, foyer)).toHaveLength(0);
  });
  it("préserve les préférences V1 et valide séparément les préférences cuisine", async () => {
    const preferences = await lirePreferencesCuisine(db, foyer);
    expect(preferences.tempsSemaineMin).toBe(30); expect(preferences.configurees).toBe(false);
    await sauverPreferencesCuisine(db, foyer, { ...preferences, configurees: true, allergies: ["Arachide"] });
    expect((await lirePreferencesCuisine(db, foyer)).allergies).toEqual(["Arachide"]);
    await expect(sauverPreferencesCuisine(db, foyer, { ...preferences, portions: 0 })).rejects.toThrow();
  });
  it("restaure recettes, produits liés et préférences en copie avec nouveaux identifiants", async () => {
    const produitId = await upsertProduit(db, foyer, { nom: "Riz" });
    await sauverRecette(db, foyer, { ...recette, ingredients: [{ ...recette.ingredients[0], produitId }] });
    await sauverPreferencesCuisine(db, foyer, { ...(await lirePreferencesCuisine(db, foyer)), allergies: ["Sésame"] });
    const copie = await restaurerCopie(db, await exporterFoyer(db, foyer));
    const restaure = await exporterFoyer(db, copie);
    expect(restaure.version).toBe(3); expect(restaure.schema).toBe(8);
    expect(restaure.donnees.recette_ingredients[0].produit_id).toBe(restaure.donnees.produits[0].id);
    expect(restaure.donnees.recette_ingredients[0].recette_id).toBe(restaure.donnees.recettes[0].id);
    expect(restaure.cuisine.allergies).toEqual(["Sésame"]);
    expect(await listerRecettes(db, foyer)).toHaveLength(1);
  });
  it("remappe aussi les références des brouillons et conserve la saisie brute", async () => {
    const produitId = await upsertProduit(db, foyer, { nom: "Riz" });
    const id = await sauverRecette(db, foyer, recette);
    await sauverBrouillonRecette(db, foyer, id, { ingredients: [{ produitId, quantite: "1," }] });
    const copie = await restaurerCopie(db, await exporterFoyer(db, foyer));
    const s = await exporterFoyer(db, copie);
    expect(await lireBrouillonRecette(db, copie, s.donnees.recettes[0].id)).toEqual({ ingredients: [{ produitId: s.donnees.produits[0].id, quantite: "1," }] });
  });
  it("accepte toujours une sauvegarde V1 au schéma 6", async () => {
    const ancien = { format: "doma", version: 1, schema: 6, exporteLe: "2026-12-17T12:00:00Z", foyer: { id: "ancien", nom: "Ancien" }, preferences: {}, donnees: { rayons: [], produits: [], liste_courses: [], stock_items: [], mouvements_stock: [], liste_fond: [], imports_ticket: [] } };
    const copie = await restaurerCopie(db, lireSauvegarde(JSON.stringify(ancien)));
    expect(await listerRecettes(db, copie)).toHaveLength(0);
    expect((await lirePreferencesCuisine(db, copie)).configurees).toBe(false);
  });
  it("refuse une sauvegarde dont les ingrédients pointent vers une recette absente", async () => {
    await sauverRecette(db, foyer, recette);
    const s = await exporterFoyer(db, foyer); s.donnees.recette_ingredients[0].recette_id = "absent";
    await expect(restaurerCopie(db, s)).rejects.toThrow("Référence");
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM foyers")).toEqual({ n: 1 });
  });
  it("migre une base au schéma 6 sans changer ses produits ni son foyer", async () => {
    const ancienne = createNodeDb(); await runMigrations(ancienne, MIGRATIONS.filter((m) => m.version <= 6));
    const f = await foyerActif(ancienne); const p = await upsertProduit(ancienne, f, { nom: "Lait" });
    await runMigrations(ancienne);
    expect(await foyerActif(ancienne)).toBe(f);
    expect(await ancienne.getFirstAsync("SELECT id FROM produits WHERE id = ?", [p])).toEqual({ id: p });
    expect(await listerRecettes(ancienne, f)).toHaveLength(0);
  });
});
