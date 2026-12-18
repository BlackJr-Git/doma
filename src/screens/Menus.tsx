import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { generationFoyer, getDatabasePourFoyer } from "../db/client";
import { atomique } from "../db/transaction";
import type { Produit, StockActif } from "../db/types";
import type { Planning } from "../db/repositories/menus";
import { SemaineScreen } from "./Semaine";
import { CoursesMenusScreen } from "./CoursesMenus";
import { lireRecette, listerRecettes, type Recette } from "../db/repositories/recettes";
import { lirePreferencesCuisine, preferencesCuisineDefaut } from "../db/repositories/preferencesCuisine";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { C, S, T } from "../ui/theme";
import { RecettesScreen } from "./Recettes";
import { RecetteScreen } from "./Recette";
import { EditionRecetteScreen } from "./EditionRecette";
import { PreferencesCuisineScreen } from "./PreferencesCuisine";
import { IdeesRecettesScreen } from "./IdeesRecettes";

export function MenusScreen({ foyerId, planning, stock, catalogue, iaDisponible, signaler, onChangement }: { foyerId: string; planning: Planning; stock: StockActif[]; catalogue: Produit[]; iaDisponible: boolean; signaler: (texte: string) => void; onChangement: () => Promise<void> }) {
  const chemin = usePathname();
  const params = useLocalSearchParams<{ id?: string; retour?: string; debut?: string }>();
  const id = typeof params.id === "string" ? params.id : undefined;
  const [donnees, setDonnees] = useState({ recettes: [] as Awaited<ReturnType<typeof listerRecettes>>, recette: null as Recette | null, preferences: preferencesCuisineDefaut, cible: null as string | null });
  const [pret, setPret] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const demande = useRef(0);
  const charger = useCallback(async () => {
    const numero = ++demande.current; const generation = generationFoyer;
    const { db } = await getDatabasePourFoyer(foyerId);
    const resultat = await atomique(db, async (tx) => {
      const [recettes, recette, preferences] = await Promise.all([listerRecettes(tx, foyerId), id ? lireRecette(tx, foyerId, id) : Promise.resolve(null), lirePreferencesCuisine(tx, foyerId)]);
      return { recettes, recette, preferences, cible: id ?? "" };
    });
    if (generation === generationFoyer && numero === demande.current) { setDonnees(resultat); setPret(true); setErreur(null); }
  }, [foyerId, id]);
  const invalider = useCallback(() => { demande.current++; }, []);
  useEffect(() => { let actif = true; void charger().catch(() => { if (actif) setErreur("Lecture des recettes impossible. Votre foyer est conservé ; réessayez."); }); return () => { actif = false; invalider(); }; }, [charger, invalider]);
  const changement = async () => { await onChangement(); await charger(); };
  if (erreur) return <View style={{ padding: S.page, gap: S.md }}><MessageErreur texte={erreur} /><Bouton texte="Réessayer" onPress={() => void charger().catch(() => setErreur("Lecture toujours impossible. Réessayez plus tard."))} /><Bouton texte="Revenir aux menus" secondaire onPress={() => router.navigate("/menus")} /></View>;
  if (!pret || donnees.cible !== (id ?? "")) return <View style={{ padding: S.page }}><ActivityIndicator color={C.primary} /><Text style={T.bodyVariant}>Lecture de vos recettes…</Text></View>;
  if (chemin === "/edition-recette" && id && !donnees.recette) return <View style={{ padding: S.page, gap: S.md }}><Text style={T.bodyVariant}>Cette recette n’est plus disponible.</Text><Bouton texte="Revenir aux recettes" onPress={() => router.navigate("/recettes")} /></View>;
  if (chemin === "/edition-recette") return <EditionRecetteScreen key={id ?? "nouvelle"} foyerId={foyerId} id={id} catalogue={catalogue} iaDisponible={iaDisponible} signaler={signaler} onChangement={changement} />;
  if (chemin === "/preferences-cuisine") return <PreferencesCuisineScreen preferences={donnees.preferences} foyerId={foyerId} onChangement={changement} retour={params.retour === "parametres" ? "/parametres" : "/menus"} />;
  if (chemin === "/recette") return donnees.recette ? <RecetteScreen key={donnees.recette.id} recette={donnees.recette} foyerId={foyerId} onChangement={changement} /> : <View style={{ padding: S.page, gap: S.md }}><Text style={T.bodyVariant}>Cette recette n’est plus disponible.</Text><Bouton texte="Revenir aux recettes" onPress={() => router.navigate("/recettes")} /></View>;
  if (chemin === "/idees-recettes") return <IdeesRecettesScreen foyerId={foyerId} stock={stock} catalogue={catalogue} recettes={donnees.recettes} iaDisponible={iaDisponible} signaler={signaler} onChangement={changement} />;
  if (chemin === "/courses-menus") return <CoursesMenusScreen foyerId={foyerId} planning={planning} debut={typeof params.debut === "string" ? params.debut : undefined} onChangement={changement} />;
  if (chemin === "/menus") return <SemaineScreen debut={typeof params.debut === "string" ? params.debut : undefined} foyerId={foyerId} planning={planning} stock={stock} recettes={donnees.recettes} preferences={donnees.preferences} onChangement={changement} />;
  return <RecettesScreen recettes={donnees.recettes} iaDisponible={iaDisponible} />;
}
