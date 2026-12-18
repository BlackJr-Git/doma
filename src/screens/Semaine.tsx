import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { HugeiconsIcon } from "@hugeicons/react-native";
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import ArrowRight02Icon from "@hugeicons/core-free-icons/ArrowRight02Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import Restaurant01Icon from "@hugeicons/core-free-icons/Restaurant01Icon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon";
import PlusSignIcon from "@hugeicons/core-free-icons/PlusSignIcon";
import { getDatabasePourFoyer } from "../db/client";
import { dateSoirSchema, semaineDu, type Repas } from "../db/menus";
import { jourLocal, type ReservationIngredient } from "../db/rules/reservations";
import { annulerRepas, confirmerRepas, preparerRepas, type ApercuRepas, type Planning } from "../db/repositories/menus";
import type { listerRecettes } from "../db/repositories/recettes";
import type { PreferencesCuisine } from "../db/repositories/preferencesCuisine";
import type { AvisRepas, PlatSecours, RetourRepas, StockActif } from "../db/types";
import { cuisinerRepas, enregistrerRetour, listerCandidatesRecettes, listerPlatsSecours, listerRetours, servirPlatSecours } from "../db/repositories/finitionsMenus";
import { platsDeSecoursDisponibles, portionsCongelables, suggererRecettes, type RecetteCandidate } from "../db/rules/priorites";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip } from "../ui/composants";
import { palettePour } from "../ui/palettes";
import { VignettePlat } from "../ui/VignettePlat";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";
import { ImpactCoursesMenus, quantiteMenu as quantite } from "./ImpactCoursesMenus";

type ResumeRecette = Awaited<ReturnType<typeof listerRecettes>>[number];
const noms = { recette: "À cuisiner", restes: "Restes", sortie: "Sortie", libre: "Libre" } as const;
const etats = { disponible: "Disponible", partiel: "Il en manque", incertain: "À confirmer", manquant: "Manquant ou réservé ailleurs" } as const;
const dateLisible = (v: string) => new Date(`${v}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });
const libelleJourCourt = (v: string, aujourdHui: string) => {
  const d = new Date(`${v}T12:00:00`);
  const date = d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "");
  return v === aujourdHui ? `Aujourd’hui ${date}` : `${d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")} ${date}`;
};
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
  const [extras, setExtras] = useState<{ retours: RetourRepas[]; plats: PlatSecours[]; candidats: RecetteCandidate[] }>({ retours: [], plats: [], candidats: [] });
  const [cuissonOuverte, setCuissonOuverte] = useState(false);
  const [retourAvis, setRetourAvis] = useState<AvisRepas | null>(null);
  const [portionsCongelees, setPortionsCongelees] = useState("0");
  const chargerExtras = useCallback(async () => {
    const { db } = await getDatabasePourFoyer(foyerId);
    const [retours, plats, candidats] = await Promise.all([listerRetours(db, foyerId), listerPlatsSecours(db, foyerId), listerCandidatesRecettes(db, foyerId)]);
    setExtras({ retours, plats, candidats });
  }, [foyerId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void chargerExtras().catch(() => undefined); }, [chargerExtras]);
  const changement = async () => { await onChangement(); await chargerExtras(); };
  const actifs = useMemo(() => planning.repas.filter((r) => r.statut !== "annule"), [planning.repas]);
  const parJour = new Map(actifs.map((r) => [r.dateSoir, r]));
  // On ne montre que les soirs à venir (aujourd’hui compris) : les jours passés ont disparu.
  const joursAffiches = semaine.filter((j) => j >= aujourdHui);
  const repasSemaine = actifs.filter((r) => r.dateSoir >= semaine[0] && r.dateSoir <= semaine[6]).length;
  const candidats = recettes.filter((r) => r.titre.toLocaleLowerCase().includes(recherche.trim().toLocaleLowerCase())).slice(0, 10);
  // Jours proposés : les 8 prochains jours (aujourd’hui compris) + le jour déjà choisi s’il est hors liste.
  const joursChoix = Array.from({ length: 8 }, (_, i) => decaler(aujourdHui, i));
  if (dateSoir && !joursChoix.includes(dateSoir)) joursChoix.push(dateSoir);
  joursChoix.sort();
  const candidatsAffiches = (() => {
    const choisi = recetteId ? recettes.find((r) => r.id === recetteId) : undefined;
    const base = candidats.slice(0, 6);
    if (choisi && !base.some((r) => r.id === choisi.id)) return [choisi, ...base].slice(0, 6);
    return base;
  })();
  const ajusterPortions = (delta: number) => {
    const actuel = Number.parseInt(portions, 10);
    const base = Number.isInteger(actuel) ? actuel : preferences.portions || 2;
    changer(() => setPortions(String(Math.min(100, Math.max(1, base + delta)))));
  };
  const quantifiees = new Map(planning.reservations.map((r) => [`${r.besoin.repasId}:${r.besoin.ingredientCle}`, JSON.stringify(r)]));
  const autres = apercu?.reservations.filter((r) => r.besoin.repasId !== apercu.id && quantifiees.get(`${r.besoin.repasId}:${r.besoin.ingredientCle}`) !== JSON.stringify(r)) ?? [];
  const ouvrir = (date: string) => {
    if (operation.occupe) return;
    const repas = parJour.get(date) ?? null;
    setSelection({ date, repas }); setDateSoir(date); setType(repas?.type ?? "recette"); setRecetteId(repas?.recetteId ?? "");
    setPortions(String(repas?.portions ?? preferences.portions)); setLibelle(repas?.titre ?? "");
    setApercu(null); setConfirmerAnnulation(false); setActualiser(false); setRecherche("");
    setCuissonOuverte(false); setRetourAvis(null); setPortionsCongelees("0");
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
    await confirmerRepas(db, foyerId, apercu); verifier(); await changement(); verifier(); setSemaine(semaineDu(apercu.ligne.date_soir)); setSelection(null); setApercu(null);
  });
  const annuler = () => void operation.executer(async (verifier) => {
    if (!selection?.repas) return;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await annulerRepas(db, foyerId, selection.repas.id, selection.repas.revision); verifier(); await changement(); verifier(); setSelection(null);
  });
  const cuisiner = () => void operation.executer(async (verifier) => {
    if (!selection?.repas) return;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await cuisinerRepas(db, foyerId, selection.repas.id, selection.repas.revision); verifier();
    await changement(); verifier(); setSelection(null); setCuissonOuverte(false);
  });
  const enregistrerAvis = () => void operation.executer(async (verifier) => {
    if (!selection?.repas || !retourAvis) return;
    const valeur = Number(portionsCongelees);
    const n = Number.isInteger(valeur) ? portionsCongelables(selection.repas.portions, valeur) : 0;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await enregistrerRetour(db, foyerId, { repasId: selection.repas.id, recetteId: selection.repas.recetteId, titre: selection.repas.titre, avis: retourAvis, portionsCongelees: n }); verifier();
    await changement(); verifier(); setSelection(null); setRetourAvis(null); setPortionsCongelees("0");
  });
  const servir = (plat: PlatSecours) => void operation.executer(async (verifier) => {
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await servirPlatSecours(db, foyerId, plat.id); verifier(); await changement();
  });
  const suggestions = useMemo(() => suggererRecettes(extras.candidats, stock, extras.retours, new Date()).slice(0, 3), [extras, stock]);
  const platsSecours = useMemo(() => platsDeSecoursDisponibles(extras.plats), [extras.plats]);
  const choisirSuggestion = (recetteId: string) => {
    if (operation.occupe) return;
    const r = recettes.find((x) => x.id === recetteId);
    if (!r) return;
    const libre = joursAffiches.find((j) => !parJour.has(j)) ?? joursAffiches[joursAffiches.length - 1];
    if (!libre) return;
    setSelection({ date: libre, repas: null }); setDateSoir(libre); setType("recette"); setRecetteId(recetteId); setPortions(String(preferences.configurees ? preferences.portions : r.portions)); setLibelle("");
    setApercu(null); setConfirmerAnnulation(false); setActualiser(false); setRecherche(""); setCuissonOuverte(false); setRetourAvis(null); setPortionsCongelees("0");
  };
  const ligneReservation = (r: ReservationIngredient) => <View key={`${r.besoin.repasId}:${r.besoin.ingredientCle}`} style={st.ingredient}>
    <Text style={T.titleSm}>{r.besoin.libelle} · {quantite(r.besoin.quantite, r.besoin.unite)}</Text>
    <Text style={T.bodyVariant}>{etats[r.etat]}{r.manquant !== null && r.manquant > 0 ? ` : ${quantite(r.manquant, r.besoin.unite)}` : ""}{r.partage ? " · lot partagé, à vérifier" : ""}</Text>
    {r.allocations.map((a) => { const l = stock.find((s) => s.id === a.lotId); return <Text key={a.lotId} style={T.labelMd}>{l?.zone ?? "Stock"} · {quantite(a.quantite, a.unite)}{l?.date_peremption_connue ? ` · date connue ${jourLocal(l.date_peremption_connue) ?? "à vérifier"}` : ""}</Text>; })}
  </View>;
  return <FormulaireDefilant key={selection ? `edition:${selection.date}` : `semaine:${semaine[0]}`} contentContainerStyle={st.page}>
    <View style={[st.navigation, { alignItems: "center", justifyContent: "space-between" }]}><Text accessibilityRole="header" style={T.display}>Vos soirs</Text><Bouton texte="Mes recettes" secondaire icone={Restaurant01Icon} onPress={() => router.navigate("/recettes")} /></View>
    <Text style={T.bodyVariant}>Trois ou quatre repas, sans tout remplir.</Text>
    <Text accessibilityRole="header" style={T.headline}>{new Date(`${semaine[0]}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – {new Date(`${semaine[6]}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}</Text>
    <View style={st.navigation}>
      <View style={st.flex}>
        <Bouton texte="Précédente" label="Semaine précédente" secondaire icone={ArrowLeft01Icon} disabled={operation.occupe || selection !== null} onPress={() => { setSelection(null); setSemaine(semaineDu(decaler(semaine[0], -7))); }} />
      </View>
      <View style={st.flex}>
        <Bouton texte="Suivante" label="Semaine suivante" secondaire icone={ArrowRight01Icon} iconeDroite disabled={operation.occupe || selection !== null} onPress={() => { setSelection(null); setSemaine(semaineDu(decaler(semaine[0], 7))); }} />
      </View>
    </View>
    {!selection ? (
      <View style={{ gap: S.xs }}>
        <Bouton
          texte={repasSemaine > 0 ? `Préparer ma liste de courses (${repasSemaine} repas)` : "Préparer ma liste de courses"}
          icone={ShoppingCart01Icon}
          onPress={() => router.push({ pathname: "/courses-menus", params: { debut: semaine[0] } })}
        />
        <Text style={[T.labelMd, { textAlign: "center" }]}>
          {repasSemaine > 0
            ? "D’après vos repas prévus : Doma calcule les ingrédients manquants, vous validez avant l’ajout."
            : "Préparez d’abord quelques soirs : Doma en déduira les ingrédients à acheter."}
        </Text>
      </View>
    ) : null}
    {!selection && suggestions.length ? <View style={st.section}>
      <Text accessibilityRole="header" style={T.headline}>À cuisiner en priorité</Text>
      <Text style={T.bodyVariant}>Vos recettes qui écoulent les produits à périmer et les congelés anciens.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Plus d’idées de plats avec l’IA"
        accessibilityState={{ disabled: operation.occupe }}
        disabled={operation.occupe}
        onPress={() => router.push("/idees-recettes")}
        hitSlop={6}
        style={({ pressed }) => [st.piluleIA, (pressed || operation.occupe) && { opacity: 0.7 }]}
      >
        <HugeiconsIcon icon={SparklesIcon} size={15} color={C.primary} strokeWidth={1.9} />
        <Text style={st.piluleIATexte}>Plus d’idées avec l’IA</Text>
        <HugeiconsIcon icon={ArrowRight02Icon} size={14} color={C.primary} strokeWidth={2} />
      </Pressable>
      <View style={st.suggestions}>{suggestions.map((s) => {
        const palette = palettePour(s.recette.titre);
        return <View key={s.recette.id} style={[st.suggestion, { borderColor: palette.bord }]}>
          <View style={st.lignePlat}>
            <VignettePlat titre={s.recette.titre} taille={48} />
            <Text style={st.titrePlat}>{s.recette.titre}</Text>
          </View>
          <Text style={T.bodyVariant}>{[s.raisons.slice(0, 2).join(" · "), s.lots.map((l) => l.lot.nom).slice(0, 3).join(", ")].filter(Boolean).join(" · ")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Prévoir ce plat : ${s.recette.titre}`}
            accessibilityState={{ disabled: operation.occupe }}
            disabled={operation.occupe}
            onPress={() => choisirSuggestion(s.recette.id)}
            hitSlop={6}
            style={({ pressed }) => [st.piluleSecondaire, (pressed || operation.occupe) && { opacity: 0.7 }]}
          >
            <Text style={st.piluleSecondaireTexte}>Prévoir ce plat</Text>
            <HugeiconsIcon icon={ArrowRight02Icon} size={14} color={C.primary} strokeWidth={2} />
          </Pressable>
        </View>;
      })}</View>
    </View> : null}
    {!selection && platsSecours.length ? <View style={st.section}>
      <Text accessibilityRole="header" style={T.headline}>Menu de secours</Text>
      <Text style={T.bodyVariant}>Vos plats maison congelés, prêts à réchauffer les soirs pressés.</Text>
      <View style={st.suggestions}>{platsSecours.map((p) => {
        const palette = palettePour(p.titre);
        return <View key={p.id} style={[st.suggestion, { borderColor: palette.bord }]}>
          <View style={st.lignePlat}>
            <VignettePlat titre={p.titre} taille={48} />
            <Text style={st.titrePlat}>{p.titre}</Text>
          </View>
          <Text style={T.bodyVariant}>{p.portions} portion{p.portions > 1 ? "s" : ""} · congelé le {new Date(p.date_congelation).toLocaleDateString("fr-FR")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Servir une portion de ${p.titre}`}
            accessibilityState={{ disabled: operation.occupe }}
            disabled={operation.occupe}
            onPress={() => servir(p)}
            hitSlop={6}
            style={({ pressed }) => [st.piluleSecondaire, (pressed || operation.occupe) && { opacity: 0.7 }]}
          >
            <Text style={st.piluleSecondaireTexte}>Servi (une portion)</Text>
            <HugeiconsIcon icon={Tick02Icon} size={14} color={C.primary} strokeWidth={2} />
          </Pressable>
        </View>;
      })}</View>
    </View> : null}
    {!selection ? (joursAffiches.length === 0 ? <View style={st.semainePassee}>
      <Text style={T.titleMd}>Cette semaine est passée</Text>
      <Text style={T.bodyVariant}>Passez à la semaine suivante pour préparer vos soirs.</Text>
    </View> : <View style={st.soirs}>{joursAffiches.map((jour) => {
      const r = parJour.get(jour); const besoins = planning.reservations.filter((b) => b.besoin.repasId === r?.id);
      const incertains = besoins.filter((b) => b.etat === "incertain").length; const manquants = besoins.filter((b) => ["manquant", "partiel"].includes(b.etat)).length;
      const d = new Date(`${jour}T12:00:00`);
      const auj = jour === aujourdHui;
      const palette = r ? palettePour(r.titre) : null;
      return <Pressable key={jour} accessibilityRole="button" accessibilityLabel={`${dateLisible(jour)}, ${r?.titre ?? "Rien de prévu"}`} accessibilityState={{ disabled: operation.occupe }} disabled={operation.occupe} onPress={() => ouvrir(jour)} style={({ pressed }) => [st.soir, palette && { borderColor: palette.bord }, auj && st.soirAuj, pressed && { opacity: 0.92 }, { opacity: operation.occupe ? 0.5 : 1 }]}>
        <View style={[st.jourBadge, auj && st.jourBadgeAuj]}>
          <Text style={[st.jourNum, auj && { color: C.onPrimary }]}>{d.getDate()}</Text>
          <Text style={[st.jourMois, auj && { color: C.primaryTint }]}>{d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[T.labelMd, auj && { color: C.primary, fontFamily: F.semibold }]}>{dateLisible(jour)}{auj ? " · aujourd’hui" : ""}</Text>
          {palette && r ? (
            <View style={st.ligneTitreSoir}>
              <View style={[st.pastilleLettre, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
                <Text style={[st.pastilleLettreTexte, { color: palette.encre }]}>{r.titre.slice(0, 1).toUpperCase()}</Text>
              </View>
              <Text style={[st.titrePlat, { flex: 1, fontSize: 17, lineHeight: 22 }]}>{r.titre}</Text>
            </View>
          ) : (
            <Text style={T.titleMd}>Laisser de la place</Text>
          )}
          <Text style={T.bodyVariant}>{!r ? "Choisir un repas, des restes ou une sortie" : r.statut === "cuisine" ? "Cuisiné" : jour < aujourdHui ? "Soir passé · à replanifier" : r.type !== "recette" ? noms[r.type] : `${manquants ? `${manquants} ingrédient${manquants > 1 ? "s" : ""} manquant${manquants > 1 ? "s" : ""}` : incertains ? "Disponibilité à vérifier" : "Stock estimé disponible"}${incertains ? ` · ${incertains} à confirmer` : ""}`}</Text>
        </View>
      </Pressable>;
    })}</View>) : null}
    {selection ? <View style={st.edition}>
      <View style={{ gap: S.xs }}>
        <Text accessibilityRole="header" style={T.headline}>{selection.repas ? "Modifier ce soir" : "Prévoir ce soir"}</Text>
        <Text style={T.bodyVariant}>
          {selection.repas ? "Ajustez le repas, puis vérifiez son impact sur le stock." : "Choisissez le soir, le type de repas, puis la recette."}
        </Text>
      </View>
      {selection.repas?.statut === "cuisine" ? <View style={st.section}>
        <Text style={T.bodyVariant}>Ce repas est cuisiné et le stock a été ajusté. Un retour rapide aide Doma à proposer mieux la prochaine fois ; rien n’est obligatoire.</Text>
        <View style={st.navigation}>{([["aime", "Aimé"], ["trop_long", "Trop long"], ["bof", "Bof"]] as [AvisRepas, string][]).map(([v, l]) => <View key={v} style={st.choix}><Bouton texte={retourAvis === v ? `Choisi : ${l}` : l} secondaire={retourAvis !== v} disabled={operation.occupe} onPress={() => setRetourAvis(v)} /></View>)}</View>
        {selection.repas.portions ? <><Champ label="Portions restantes à congeler (facultatif)" value={portionsCongelees} keyboardType="number-pad" editable={!operation.occupe} onChangeText={setPortionsCongelees} /><Text style={T.bodyVariant}>Elles rejoindront votre menu de secours.</Text></> : null}
        <MessageErreur texte={operation.erreur} />
        <Bouton texte="Enregistrer le retour" disabled={operation.occupe || !retourAvis} onPress={enregistrerAvis} />
      </View> : <>
        {/* 1. Jour */}
        <View style={st.bloc}>
          <Text style={st.blocTitre}>Quel soir ?</Text>
          <View style={st.chips}>
            {joursChoix.map((j) => (
              <Chip key={j} label={libelleJourCourt(j, aujourdHui)} actif={dateSoir === j} onPress={() => changer(() => setDateSoir(j))} />
            ))}
          </View>
        </View>

        {/* 2. Type de soir */}
        <View style={st.bloc}>
          <Text style={st.blocTitre}>Type de soir</Text>
          <View style={st.segmenteTypes} accessibilityRole="tablist">
            {(Object.keys(noms) as Repas["type"][]).map((v) => {
              const actif = type === v;
              return (
                <Pressable
                  key={v}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: actif }}
                  disabled={operation.occupe}
                  onPress={() => changer(() => { setType(v); setLibelle(""); })}
                  style={[st.segType, actif && st.segTypeActif]}
                >
                  <Text style={[T.labelLg, { color: actif ? C.onPrimary : C.onSurface }]}>{noms[v]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 3. Recette ou précision */}
        {type === "recette" ? (
          <>
            <View style={st.bloc}>
              <Text style={st.blocTitre}>Quelle recette ?</Text>
              <View style={st.barreRecherche}>
                <HugeiconsIcon icon={Search01Icon} size={18} color={C.onSurfaceVariant} strokeWidth={1.9} />
                <TextInput
                  value={recherche}
                  onChangeText={setRecherche}
                  editable={!operation.occupe}
                  placeholder="Rechercher une recette…"
                  placeholderTextColor={C.onSurfaceVariant}
                  accessibilityLabel="Rechercher une recette à prévoir"
                  returnKeyType="search"
                  style={st.champRecherche}
                />
              </View>
              {candidatsAffiches.map((r) => {
                const choisi = r.id === recetteId;
                const duree = r.preparationMin === null || r.cuissonMin === null ? null : r.preparationMin + r.cuissonMin;
                return (
                  <Pressable
                    key={r.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: choisi }}
                    accessibilityLabel={`${choisi ? "Recette choisie : " : "Choisir la recette "}${r.titre}`}
                    disabled={operation.occupe}
                    onPress={() => changer(() => { setRecetteId(r.id); if (r.id !== selection.repas?.recetteId) setPortions(String(preferences.configurees ? preferences.portions : r.portions)); })}
                    style={({ pressed }) => [st.choixRecette, choisi && st.choixRecetteActif, pressed && { opacity: 0.85 }]}
                  >
                    <View style={[st.radio, choisi && st.radioActif]}>
                      {choisi ? <HugeiconsIcon icon={Tick02Icon} size={13} color={C.onPrimary} strokeWidth={2.6} /> : null}
                    </View>
                    <Text style={[T.labelLg, { flex: 1 }]} numberOfLines={2}>{r.titre}</Text>
                    <Text style={T.labelMd}>
                      {r.portions} portion{r.portions > 1 ? "s" : ""}{duree !== null ? ` · ${duree} min` : ""}
                    </Text>
                  </Pressable>
                );
              })}
              {!candidats.length ? (
                <Text style={T.bodyVariant}>Aucune recette ne correspond. Essayez un autre nom, ajoutez-la dans « Mes recettes » ou choisissez un autre type de soir.</Text>
              ) : null}
              {selection.repas?.recetteId === recetteId ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: actualiser }}
                  disabled={operation.occupe}
                  onPress={() => changer(() => setActualiser((v) => !v))}
                  style={st.ligneOption}
                >
                  <View style={[st.caseOption, actualiser && st.caseOptionActive]}>
                    {actualiser ? <HugeiconsIcon icon={Tick02Icon} size={14} color={C.onPrimary} strokeWidth={2.4} /> : null}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[T.labelLg, { color: C.onSurface }]}>Utiliser la version actuelle de la recette</Text>
                    <Text style={T.labelMd}>
                      {actualiser
                        ? "La version actuelle sera proposée dans l’aperçu."
                        : "La version déjà prévue est conservée, même si la recette a été modifiée depuis."}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </View>

            <View style={st.bloc}>
              <Text style={st.blocTitre}>Portions à prévoir</Text>
              <View style={st.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Diminuer les portions"
                  disabled={operation.occupe || Number(portions) <= 1}
                  onPress={() => ajusterPortions(-1)}
                  style={({ pressed }) => [st.stepperBouton, Number(portions) <= 1 && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
                >
                  <HugeiconsIcon icon={MinusSignIcon} size={18} color={C.primary} strokeWidth={2.2} />
                </Pressable>
                <View style={st.stepperValeur}>
                  <Text style={st.stepperTexte}>{portions}</Text>
                  <Text style={T.labelMd}>portion{Number(portions) > 1 ? "s" : ""}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Augmenter les portions"
                  disabled={operation.occupe || Number(portions) >= 100}
                  onPress={() => ajusterPortions(1)}
                  style={({ pressed }) => [st.stepperBouton, Number(portions) >= 100 && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={18} color={C.primary} strokeWidth={2.2} />
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <View style={st.bloc}>
            <Champ
              label="Précision (facultative)"
              value={libelle}
              placeholder={type === "restes" ? "Ex. restes de rôti, salade…" : type === "sortie" ? "Ex. restaurant, chez des amis…" : "Ex. soirée libre, on verra…"}
              maxLength={200}
              editable={!operation.occupe}
              onChangeText={(v) => changer(() => setLibelle(v))}
            />
          </View>
        )}
        <MessageErreur texte={operation.erreur} />
        {apercu ? <View style={st.apercu}>
          <Text accessibilityRole="header" style={T.headline}>Vérifier avant de valider</Text>
          <Text style={T.titleMd}>{apercu.ligne.titre} · {dateLisible(apercu.ligne.date_soir)}{apercu.ligne.portions ? ` · ${apercu.ligne.portions} portion(s)` : ""}</Text>
          <Text style={T.bodyVariant}>Le stock ne sera pas consommé. Les réservations et les besoins de courses de la période liée seront recalculés.</Text>
          {apercu.reservations.filter((r) => r.besoin.repasId === apercu.id).map(ligneReservation)}
          {apercu.ligne.date_soir < aujourdHui ? <Text style={T.bodyVariant}>Ce soir est passé : aucun stock ne sera réservé tant que le repas n’est pas replanifié.</Text> : null}
          {autres.length ? <><Text style={T.titleMd}>Autres réservations ajustées</Text>{autres.map((r) => <View key={`${r.besoin.repasId}:${r.besoin.ingredientCle}`}><Text style={T.labelMd}>{planning.repas.find((m) => m.id === r.besoin.repasId)?.titre} · {dateLisible(r.besoin.dateSoir)}</Text>{ligneReservation(r)}</View>)}</> : null}
          {apercu.courses ? <><Text style={T.titleMd}>Conséquences sur les courses liées</Text><ImpactCoursesMenus impact={apercu.courses} /></> : null}
          <Bouton texte={operation.occupe ? "Enregistrement…" : "Valider ce repas"} icone={Tick02Icon} disabled={operation.occupe} onPress={enregistrer} />
        </View> : (
          <View style={{ gap: S.xs }}>
            {type === "recette" && !recetteId ? <Text style={T.labelMd}>Choisissez une recette pour continuer.</Text> : null}
            <Bouton texte={operation.occupe ? "Calcul…" : "Vérifier l’impact sur le stock"} disabled={operation.occupe || (type === "recette" && !recetteId)} onPress={preparer} />
          </View>
        )}
        {selection.repas && selection.repas.dateSoir <= aujourdHui ? cuissonOuverte ? <View style={st.section}>
          <Text style={T.titleMd}>Marquer « {selection.repas.titre} » comme cuisiné ?</Text>
          <Text style={T.bodyVariant}>Les ingrédients réservés seront déduits du stock (quantité connue) ou passeront à « bas » (quantité incertaine). Vous pourrez ensuite donner votre avis et congeler les portions restantes.</Text>
          <Bouton texte={operation.occupe ? "Enregistrement…" : "Confirmer : c’est cuisiné"} disabled={operation.occupe} onPress={cuisiner} />
          <Bouton texte="Annuler" secondaire disabled={operation.occupe} onPress={() => setCuissonOuverte(false)} />
        </View> : <Bouton texte="Marquer comme cuisiné" secondaire disabled={operation.occupe} onPress={() => { setApercu(null); setCuissonOuverte(true); }} /> : null}
        {selection.repas ? confirmerAnnulation ? <><Text style={T.bodyVariant}>Annuler libérera ses réservations et retirera ses seuls besoins non achetés. Les ajouts indépendants et les achats déjà effectués restent conservés.</Text><Bouton texte="Confirmer l’annulation du repas" disabled={operation.occupe} onPress={annuler} /></> : <Bouton texte="Annuler ce repas" secondaire disabled={operation.occupe} onPress={() => { setApercu(null); setConfirmerAnnulation(true); }} /> : null}
      </>}
      <Bouton texte="Fermer sans modifier le planning" secondaire disabled={operation.occupe} onPress={() => { setSelection(null); setApercu(null); }} />
    </View> : null}
    {!selection && joursAffiches.length > 0 && !actifs.some((r) => joursAffiches.includes(r.dateSoir)) ? <Text style={T.bodyVariant}>Une semaine vide, c’est aussi possible. Touchez un soir pour y prévoir un plat que vous aimez déjà.</Text> : null}
  </FormulaireDefilant>;
}
const st = StyleSheet.create({
  section: { gap: S.sm, paddingVertical: S.sm },
  piluleIA: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: R.full,
    backgroundColor: C.primaryTint,
    borderWidth: 1,
    borderColor: C.zoneFrigoBord,
  },
  piluleIATexte: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 17, color: C.primary },
  suggestions: { gap: S.sm },
  lignePlat: { flexDirection: "row", alignItems: "center", gap: S.md },
  titrePlat: { flex: 1, fontFamily: F.display, fontSize: 19, lineHeight: 24, letterSpacing: -0.1, color: C.onSurface },
  piluleSecondaire: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  piluleSecondaireTexte: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 17, color: C.primary },
  ligneTitreSoir: { flexDirection: "row", alignItems: "center", gap: S.sm },
  pastilleLettre: { width: 26, height: 26, borderRadius: 9, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pastilleLettreTexte: { fontFamily: F.display, fontSize: 14, lineHeight: 17 },
  suggestion: { gap: S.sm, backgroundColor: C.surfaceLowest, borderWidth: 1.5, borderColor: C.hairline, borderRadius: 22, padding: S.lg, ...O.carte },
  page: { padding: S.page, gap: S.lg, paddingBottom: S.section },
  navigation: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  flex: { flex: 1, minWidth: 120 },
  choix: { minWidth: 100, flexGrow: 1 },
  soirs: { gap: S.md },
  semainePassee: { backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.hairline, borderRadius: R.carte, padding: S.lg, gap: S.xs, ...O.carte },
  soir: { flexDirection: "row", alignItems: "flex-start", gap: S.md, padding: S.lg, backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.hairline, borderRadius: R.carte, ...O.carte },
  soirAuj: { borderColor: C.primary },
  jourBadge: { width: 50, height: 54, borderRadius: 16, backgroundColor: C.surfaceLow, borderWidth: 1, borderColor: C.hairline, alignItems: "center", justifyContent: "center", gap: 1 },
  jourBadgeAuj: { backgroundColor: C.primary, borderColor: C.primary },
  jourNum: { fontFamily: F.display, fontSize: 21, lineHeight: 23, color: C.onSurface },
  jourMois: { fontFamily: F.medium, fontSize: 11, lineHeight: 13, letterSpacing: 0.5, color: C.onSurfaceVariant, textTransform: "uppercase" },
  edition: { gap: S.lg, backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.hairline, borderRadius: R.carte, padding: S.lg, ...O.carte },
  bloc: { gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  blocTitre: { fontFamily: F.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: "uppercase", color: C.onSurfaceVariant },
  segmenteTypes: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  segType: { flexGrow: 1, flexBasis: "45%", minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: R.md, borderWidth: 1, borderColor: C.outlineVariant, backgroundColor: C.surfaceLowest, paddingHorizontal: S.sm },
  segTypeActif: { backgroundColor: C.primary, borderColor: C.primary },
  barreRecherche: { flexDirection: "row", alignItems: "center", gap: S.sm, backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.outline, borderRadius: R.md, paddingHorizontal: S.md, minHeight: 46 },
  champRecherche: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.onSurface, paddingVertical: S.sm },
  choixRecette: { flexDirection: "row", alignItems: "center", gap: S.sm, minHeight: 50, paddingHorizontal: S.md, paddingVertical: S.sm, borderRadius: R.md, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.surfaceLowest },
  choixRecetteActif: { borderColor: C.primary, backgroundColor: C.primaryTint },
  radio: { width: 24, height: 24, borderRadius: R.full, borderWidth: 2, borderColor: C.outlineVariant, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceLowest },
  radioActif: { borderColor: C.primary, backgroundColor: C.primary },
  ligneOption: { flexDirection: "row", alignItems: "flex-start", gap: S.sm, paddingVertical: S.xs },
  caseOption: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: C.outlineVariant, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceLowest, marginTop: 1 },
  caseOptionActive: { borderColor: C.primary, backgroundColor: C.primary },
  stepper: { flexDirection: "row", alignItems: "center", gap: S.md },
  stepperBouton: { width: 46, height: 46, borderRadius: R.md, borderWidth: 1, borderColor: C.outlineVariant, backgroundColor: C.surfaceLow, alignItems: "center", justifyContent: "center" },
  stepperValeur: { flexDirection: "row", alignItems: "baseline", gap: S.xs, minWidth: 80, justifyContent: "center" },
  stepperTexte: { fontFamily: F.display, fontSize: 26, lineHeight: 30, color: C.onSurface },
  apercu: { gap: S.md, backgroundColor: C.surfaceLow, borderRadius: R.lg, padding: S.lg },
  ingredient: { gap: S.xs, paddingVertical: S.sm },
});
