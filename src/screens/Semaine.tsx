import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { getDatabasePourFoyer } from "../db/client";
import { dateSoirSchema, semaineDu, type Repas } from "../db/menus";
import { jourLocal, type ReservationIngredient } from "../db/rules/reservations";
import { annulerRepas, confirmerRepas, preparerRepas, type ApercuRepas, type Planning } from "../db/repositories/menus";
import type { listerRecettes } from "../db/repositories/recettes";
import type { PreferencesCuisine } from "../db/repositories/preferencesCuisine";
import type { StockActif } from "../db/types";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { C, S, T } from "../ui/theme";
import { ImpactCoursesMenus, quantiteMenu as quantite } from "./ImpactCoursesMenus";

type ResumeRecette = Awaited<ReturnType<typeof listerRecettes>>[number];
const noms = { recette: "À cuisiner", restes: "Restes", sortie: "Sortie", libre: "Libre" } as const;
const etats = { disponible: "Disponible", partiel: "Il en manque", incertain: "À confirmer", manquant: "Manquant ou réservé ailleurs" } as const;
const dateLisible = (v: string) => new Date(`${v}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });
function decaler(jour: string, jours: number) { const d = new Date(`${jour}T12:00:00`); d.setDate(d.getDate() + jours); return jourLocal(d.toISOString())!; }
export function SemaineScreen({ foyerId, planning, recettes, preferences, stock, onChangement, debut }: { debut?: string; foyerId: string; planning: Planning; recettes: ResumeRecette[]; preferences: PreferencesCuisine; stock: StockActif[]; onChangement: () => Promise<void> }) {
  const aujourdHui = jourLocal(new Date().toISOString())!;
  const [semaine, setSemaine] = useState(() => semaineDu(dateSoirSchema.safeParse(debut).success ? debut! : aujourdHui));
  const [selection, setSelection] = useState<{ date: string; repas: Repas | null } | null>(null);
  const [type, setType] = useState<Repas["type"]>("recette");
  const [recetteId, setRecetteId] = useState(""); const [portions, setPortions] = useState("2");
  const [dateSoir, setDateSoir] = useState(aujourdHui); const [libelle, setLibelle] = useState("");
  const [recherche, setRecherche] = useState(""); const [actualiser, setActualiser] = useState(false);
  const [apercu, setApercu] = useState<ApercuRepas | null>(null); const [confirmerAnnulation, setConfirmerAnnulation] = useState(false);
  const operation = useOperation("Vérifiez le soir (AAAA-MM-JJ), la recette et un nombre entier de portions entre 1 et 100.");
  const actifs = useMemo(() => planning.repas.filter((r) => r.statut !== "annule"), [planning.repas]);
  const parJour = new Map(actifs.map((r) => [r.dateSoir, r]));
  const candidats = recettes.filter((r) => r.titre.toLocaleLowerCase().includes(recherche.trim().toLocaleLowerCase())).slice(0, 10);
  const quantifiees = new Map(planning.reservations.map((r) => [`${r.besoin.repasId}:${r.besoin.ingredientCle}`, JSON.stringify(r)]));
  const autres = apercu?.reservations.filter((r) => r.besoin.repasId !== apercu.id && quantifiees.get(`${r.besoin.repasId}:${r.besoin.ingredientCle}`) !== JSON.stringify(r)) ?? [];
  const ouvrir = (date: string) => {
    if (operation.occupe) return;
    const repas = parJour.get(date) ?? null;
    setSelection({ date, repas }); setDateSoir(date); setType(repas?.type ?? "recette"); setRecetteId(repas?.recetteId ?? "");
    setPortions(String(repas?.portions ?? preferences.portions)); setLibelle(repas?.titre ?? "");
    setApercu(null); setConfirmerAnnulation(false); setActualiser(false); setRecherche("");
  };
  const changer = (action: () => void) => { setApercu(null); setConfirmerAnnulation(false); action(); };
  const preparer = () => void operation.executer(async (verifier) => {
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    const p = await preparerRepas(db, foyerId, { ...(selection?.repas ? { id: selection.repas.id, revision: selection.repas.revision } : {}), dateSoir, type, recetteId: type === "recette" ? recetteId : null, portions: type === "recette" ? Number(portions) : null, libelle: type === "recette" ? "" : libelle, actualiserRecette: actualiser });
    verifier(); setApercu(p);
  });
  const enregistrer = () => void operation.executer(async (verifier) => {
    if (!apercu) return;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await confirmerRepas(db, foyerId, apercu); verifier(); await onChangement(); verifier(); setSemaine(semaineDu(apercu.ligne.date_soir)); setSelection(null); setApercu(null);
  });
  const annuler = () => void operation.executer(async (verifier) => {
    if (!selection?.repas) return;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await annulerRepas(db, foyerId, selection.repas.id, selection.repas.revision); verifier(); await onChangement(); verifier(); setSelection(null);
  });
  const ligneReservation = (r: ReservationIngredient) => <View key={`${r.besoin.repasId}:${r.besoin.ingredientCle}`} style={st.ingredient}>
    <Text style={T.titleSm}>{r.besoin.libelle} · {quantite(r.besoin.quantite, r.besoin.unite)}</Text>
    <Text style={T.bodyVariant}>{etats[r.etat]}{r.manquant !== null && r.manquant > 0 ? ` : ${quantite(r.manquant, r.besoin.unite)}` : ""}{r.partage ? " · lot partagé, à vérifier" : ""}</Text>
    {r.allocations.map((a) => { const l = stock.find((s) => s.id === a.lotId); return <Text key={a.lotId} style={T.labelMd}>{l?.zone ?? "Stock"} · {quantite(a.quantite, a.unite)}{l?.date_peremption_connue ? ` · date connue ${jourLocal(l.date_peremption_connue) ?? "à vérifier"}` : ""}</Text>; })}
  </View>;
  return <FormulaireDefilant key={selection ? `edition:${selection.date}` : `semaine:${semaine[0]}`} contentContainerStyle={st.page}>
    <View style={[st.navigation, { alignItems: "center", justifyContent: "space-between" }]}><Text accessibilityRole="header" style={T.display}>Vos soirs</Text><Bouton texte="Mes recettes" secondaire onPress={() => router.navigate("/recettes")} /></View>
    <Text style={T.bodyVariant}>Trois ou quatre repas, sans tout remplir.</Text>
    <Text accessibilityRole="header" style={T.headline}>{new Date(`${semaine[0]}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – {new Date(`${semaine[6]}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}</Text>
    <View style={st.navigation}><View style={st.flex}><Bouton texte="Précédente" label="Semaine précédente" secondaire disabled={operation.occupe || selection !== null} onPress={() => { setSelection(null); setSemaine(semaineDu(decaler(semaine[0], -7))); }} /></View><View style={st.flex}><Bouton texte="Suivante" label="Semaine suivante" secondaire disabled={operation.occupe || selection !== null} onPress={() => { setSelection(null); setSemaine(semaineDu(decaler(semaine[0], 7))); }} /></View></View>
    {!selection ? <Bouton texte="Préparer les courses de cette semaine" secondaire onPress={() => router.push({ pathname: "/courses-menus", params: { debut: semaine[0] } })} /> : null}
    {!selection && semaine.map((jour) => {
      const r = parJour.get(jour); const besoins = planning.reservations.filter((b) => b.besoin.repasId === r?.id);
      const incertains = besoins.filter((b) => b.etat === "incertain").length; const manquants = besoins.filter((b) => ["manquant", "partiel"].includes(b.etat)).length;
      return <Pressable key={jour} accessibilityRole="button" accessibilityLabel={`${dateLisible(jour)}, ${r?.titre ?? "Rien de prévu"}`} accessibilityState={{ disabled: operation.occupe }} disabled={operation.occupe} onPress={() => ouvrir(jour)} style={({ pressed }) => [st.soir, { backgroundColor: pressed ? C.surfaceLow : C.surface, opacity: operation.occupe ? 0.5 : 1 }]}>
        <Text style={[T.labelMd, jour === aujourdHui && { color: C.primary }]}>{dateLisible(jour)}{jour === aujourdHui ? " · aujourd’hui" : ""}</Text>
        <Text style={T.titleMd}>{r?.titre ?? "Laisser de la place"}</Text>
        <Text style={T.bodyVariant}>{!r ? "Choisir un repas, des restes ou une sortie" : r.statut === "cuisine" ? "Cuisiné" : jour < aujourdHui ? "Soir passé · à replanifier" : r.type !== "recette" ? noms[r.type] : `${manquants ? `${manquants} ingrédient${manquants > 1 ? "s" : ""} manquant${manquants > 1 ? "s" : ""}` : incertains ? "Disponibilité à vérifier" : "Stock estimé disponible"}${incertains ? ` · ${incertains} à confirmer` : ""}`}</Text>
      </Pressable>;
    })}
    {selection ? <View style={st.edition}>
      <Text accessibilityRole="header" style={T.headline}>{selection.repas ? "Modifier ce soir" : "Prévoir ce soir"}</Text>
      {selection.repas?.statut === "cuisine" ? <Text style={T.bodyVariant}>Ce repas est déjà cuisiné et n’est plus modifiable ici.</Text> : <>
        <Champ label="Soir (AAAA-MM-JJ)" value={dateSoir} editable={!operation.occupe} onChangeText={(v) => changer(() => setDateSoir(v))} autoCapitalize="none" />
        <View style={st.navigation}>{(Object.keys(noms) as Repas["type"][]).map((v) => <View key={v} style={st.choix}><Bouton texte={noms[v]} secondaire={type !== v} disabled={operation.occupe} onPress={() => changer(() => { setType(v); setLibelle(""); })} /></View>)}</View>
        {type === "recette" ? <>
          <Text style={T.titleMd}>{selection.repas?.recetteId === recetteId && !actualiser ? selection.repas.titre : recettes.find((r) => r.id === recetteId)?.titre ?? "Choisir une recette"}</Text>
          {selection.repas?.recetteId === recetteId ? <><Text style={T.bodyVariant}>{actualiser ? "La version actuelle sera proposée dans l’aperçu." : "La version déjà prévue est conservée, même si la recette a été modifiée depuis."}</Text><Bouton texte={actualiser ? "Conserver la version prévue" : "Utiliser la version actuelle de la recette"} secondaire disabled={operation.occupe} onPress={() => changer(() => setActualiser((v) => !v))} /></> : null}
          <Champ label="Rechercher une recette à prévoir" value={recherche} editable={!operation.occupe} onChangeText={setRecherche} />
          {candidats.map((r) => <Bouton key={r.id} texte={`${recetteId === r.id ? "Choisie : " : ""}${r.titre}`} secondaire={recetteId !== r.id} disabled={operation.occupe} onPress={() => changer(() => { setRecetteId(r.id); if (r.id !== selection.repas?.recetteId) setPortions(String(preferences.configurees ? preferences.portions : r.portions)); })} />)}
          {!candidats.length ? <Text style={T.bodyVariant}>Aucune recette correspondante. Vous pouvez en ajouter dans « Mes recettes » ou garder ce soir libre.</Text> : null}
          <Champ label="Portions à prévoir" value={portions} keyboardType="number-pad" editable={!operation.occupe} onChangeText={(v) => changer(() => setPortions(v))} />
        </> : <Champ label="Précision (facultative)" value={libelle} maxLength={200} editable={!operation.occupe} onChangeText={(v) => changer(() => setLibelle(v))} />}
        <MessageErreur texte={operation.erreur} />
        {apercu ? <View style={st.apercu}>
          <Text accessibilityRole="header" style={T.headline}>Vérifier avant de prévoir</Text>
          <Text style={T.titleMd}>{apercu.ligne.titre} · {dateLisible(apercu.ligne.date_soir)}{apercu.ligne.portions ? ` · ${apercu.ligne.portions} portion(s)` : ""}</Text>
          <Text style={T.bodyVariant}>Le stock ne sera pas consommé. Les réservations et les besoins de courses de la période liée seront recalculés.</Text>
          {apercu.reservations.filter((r) => r.besoin.repasId === apercu.id).map(ligneReservation)}
          {apercu.ligne.date_soir < aujourdHui ? <Text style={T.bodyVariant}>Ce soir est passé : aucun stock ne sera réservé tant que le repas n’est pas replanifié.</Text> : null}
          {autres.length ? <><Text style={T.titleMd}>Autres réservations ajustées</Text>{autres.map((r) => <View key={`${r.besoin.repasId}:${r.besoin.ingredientCle}`}><Text style={T.labelMd}>{planning.repas.find((m) => m.id === r.besoin.repasId)?.titre} · {dateLisible(r.besoin.dateSoir)}</Text>{ligneReservation(r)}</View>)}</> : null}
          {apercu.courses ? <><Text style={T.titleMd}>Conséquences sur les courses liées</Text><ImpactCoursesMenus impact={apercu.courses} /></> : null}
          <Bouton texte={operation.occupe ? "Enregistrement…" : "Valider ce repas"} disabled={operation.occupe} onPress={enregistrer} />
        </View> : <Bouton texte={operation.occupe ? "Calcul…" : "Vérifier les réservations"} disabled={operation.occupe} onPress={preparer} />}
        {selection.repas ? confirmerAnnulation ? <><Text style={T.bodyVariant}>Annuler libérera ses réservations et retirera ses seuls besoins non achetés. Les ajouts indépendants et les achats déjà effectués restent conservés.</Text><Bouton texte="Confirmer l’annulation du repas" disabled={operation.occupe} onPress={annuler} /></> : <Bouton texte="Annuler ce repas" secondaire disabled={operation.occupe} onPress={() => { setApercu(null); setConfirmerAnnulation(true); }} /> : null}
      </>}
      <Bouton texte="Fermer sans modifier le planning" secondaire disabled={operation.occupe} onPress={() => { setSelection(null); setApercu(null); }} />
    </View> : null}
    {!selection && !actifs.some((r) => r.dateSoir >= semaine[0] && r.dateSoir <= semaine[6]) ? <Text style={T.bodyVariant}>Une semaine vide, c’est aussi possible. Touchez un soir pour y prévoir un plat que vous aimez déjà.</Text> : null}
  </FormulaireDefilant>;
}
const st = StyleSheet.create({ page: { padding: S.page, gap: S.lg, paddingBottom: S.section }, navigation: { flexDirection: "row", flexWrap: "wrap", gap: S.sm }, flex: { flex: 1, minWidth: 120 }, choix: { minWidth: 100, flexGrow: 1 }, soir: { paddingVertical: S.lg, paddingHorizontal: S.sm, gap: S.xs, borderBottomWidth: 1, borderBottomColor: C.outlineVariant }, edition: { gap: S.md, paddingTop: S.section }, apercu: { gap: S.md, paddingVertical: S.md }, ingredient: { gap: S.xs, paddingVertical: S.sm } });
