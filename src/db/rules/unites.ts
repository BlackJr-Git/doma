function unite(v: string | null): { famille: string; facteur: number } | null {
  const nom = v?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  if (!nom) return null;
  if (["g", "gramme", "grammes"].includes(nom)) return { famille: "masse", facteur: 1 };
  if (["kg", "kilogramme", "kilogrammes"].includes(nom)) return { famille: "masse", facteur: 1000 };
  if (["ml", "millilitre", "millilitres"].includes(nom)) return { famille: "volume", facteur: 1 };
  if (["l", "litre", "litres"].includes(nom)) return { famille: "volume", facteur: 1000 };
  if (["piece", "pieces", "unite", "unites", "u"].includes(nom)) return { famille: "comptage", facteur: 1 };
  if (["portion", "portions"].includes(nom)) return { famille: "portion", facteur: 1 };
  return { famille: `identique:${nom}`, facteur: 1 };
}
export function convertirQuantite(quantite: number, depuis: string | null, vers: string | null): number | null {
  if (!Number.isFinite(quantite) || quantite < 0) throw new Error("Quantité invalide.");
  const a = unite(depuis); const b = unite(vers);
  if (!a || !b || a.famille !== b.famille) return null;
  const resultat = quantite * a.facteur / b.facteur;
  if (!Number.isFinite(resultat)) throw new Error("Quantité trop grande.");
  return resultat;
}
