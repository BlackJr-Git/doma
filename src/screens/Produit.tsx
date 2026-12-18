import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import type { Produit, StockActif, Zone } from "../db/types";
import type { ProduitInput } from "../db/repositories/produits";
import type { Rayon } from "../db/repositories/parametres";
import { Chip, EnteteRetour } from "../ui/composants";
import { FormulaireDefilant } from "../ui/clavier";
import { C, T } from "../ui/theme";
import type { Planning } from "../db/repositories/menus";
import { ReservationsLot } from "./ReservationsLot";

interface Props {
  lot: StockActif; produit: Produit; rayons: Rayon[]; planning: Planning;
  onSauver: (p: ProduitInput, valeurs: { quantite: number | null; unite: string | null; peremption: string | null }) => Promise<void>;
  onAction: (action: "ouvert" | "consomme" | "jete" | Zone) => Promise<void>;
}
export function ProduitScreen({ lot, produit, rayons, planning, onSauver, onAction }: Props) {
  const [nom, setNom] = useState(produit.nom);
  const [quantite, setQuantite] = useState(lot.quantite == null ? "" : String(lot.quantite));
  const [unite, setUnite] = useState(lot.unite ?? "");
  const [date, setDate] = useState(lot.date_peremption_connue?.slice(0, 10) ?? "");
  const [categorie, setCategorie] = useState(produit.categorie ?? "");
  const [conseil, setConseil] = useState(produit.conseil_conservation ?? "");
  const [rayonId, setRayonId] = useState(produit.rayon_id);
  const [magasin, setMagasin] = useState(produit.magasin_prefere);
  const [type, setType] = useState(produit.type);
  const [zone, setZone] = useState(produit.zone_conseillee);
  const [durees, setDurees] = useState([produit.duree_vie_frigo_j, produit.duree_vie_congelateur_j, produit.duree_vie_placard_j, produit.duree_vie_ouvert_j].map((d) => d == null ? "" : String(d)));
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const executer = async (action: () => Promise<void>, retour = false) => {
    if (occupe) return;
    setOccupe(true); setErreur(null);
    try { await action(); if (retour) router.navigate("/stock"); }
    catch (e) { setErreur(e instanceof Error ? e.message : "Action impossible."); }
    finally { setOccupe(false); }
  };
  const sauver = () => executer(async () => {
    let peremption: string | null = null;
    if (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(new Date(`${date}T23:59:59`).getTime())) throw new Error("Date attendue : AAAA-MM-JJ.");
      peremption = new Date(`${date}T23:59:59`).toISOString();
    }
    const jours = durees.map((d) => d.trim() ? Number(d) : null);
    await onSauver({ nom, conseilConservation: conseil || null, categorie: categorie || null, type, rayonId, magasinPrefere: magasin, zoneConseillee: zone, dureeFrigoJ: jours[0], dureeCongelateurJ: jours[1], dureePlacardJ: jours[2], dureeOuvertJ: jours[3], uniteDefaut: unite || null }, { quantite: quantite.trim() ? Number(quantite.replace(",", ".")) : null, unite: unite || null, peremption });
  }, true);
  const bouton = (label: string, action: () => void) => <Pressable disabled={occupe} accessibilityRole="button" onPress={action} style={{ padding: 12, borderWidth: 1, borderColor: C.outlineVariant, borderRadius: 10, opacity: occupe ? 0.5 : 1 }}><Text style={[T.labelLg, { color: C.primary }]}>{label}</Text></Pressable>;
  const champ = (label: string, valeur: string, changer: (v: string) => void, numerique = false) => <View style={{ gap: 6 }}><Text style={T.labelLg}>{label}</Text><TextInput accessibilityLabel={label} value={valeur} onChangeText={changer} keyboardType={numerique ? "decimal-pad" : "default"} style={{ fontSize: 16, color: C.onSurface, padding: 12, borderWidth: 1, borderColor: C.outline, borderRadius: 10 }} /></View>;
  return <View style={{ flex: 1 }}><EnteteRetour titre={produit.nom} onRetour={() => router.navigate("/stock")} />
    <FormulaireDefilant contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 80 }}>
      <ReservationsLot lotId={lot.id} planning={planning} detail />
      <Text style={T.bodyVariant}>{lot.date_peremption_connue ? `Date relevée sur l’emballage : ${new Date(lot.date_peremption_connue).toLocaleDateString("fr-FR")}.` : lot.date_peremption_estimee ? `Péremption estimée : ${new Date(lot.date_peremption_estimee).toLocaleDateString("fr-FR")}, à vérifier sur l’emballage.` : "Durée de conservation inconnue. Vérifiez l’emballage."} Une estimation n’est pas une garantie sanitaire.</Text>
      {lot.date_congelation ? <Text style={T.labelLg}>Congelé le {new Date(lot.date_congelation).toLocaleDateString("fr-FR")}</Text> : null}
      {!lot.date_ouverture ? bouton("Je viens de l’ouvrir", () => void executer(() => onAction("ouvert"), true)) : <Text style={T.labelMd}>Ouvert le {new Date(lot.date_ouverture).toLocaleDateString("fr-FR")}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["frigo", "congelateur", "placard"] as const).filter((z) => z !== lot.zone).map((z) => <View key={z}>{bouton(`Déplacer : ${z}`, () => void executer(() => onAction(z), true))}</View>)}</View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["consomme", "jete"] as const).map((a) => <View key={a}>{bouton(a === "jete" ? "Jeter" : "Consommé", () => Alert.alert(a === "jete" ? "Produit jeté ?" : "Produit consommé ?", "Ce lot sera retiré du stock et conservé dans l’historique.", [{ text: "Annuler", style: "cancel" }, { text: "Confirmer", onPress: () => void executer(() => onAction(a), true) }]))}</View>)}</View>
      {champ("Nom", nom, setNom)}{champ("Quantité (facultative)", quantite, setQuantite, true)}{champ("Unité", unite, setUnite)}{champ("Date relevée sur l’emballage (AAAA-MM-JJ)", date, setDate)}{champ("Catégorie", categorie, setCategorie)}{champ("Conseil de conservation", conseil, setConseil)}
      <Text style={T.titleSm}>Type de produit</Text><View style={{ flexDirection: "row", gap: 8 }}>{(["alimentaire", "menager"] as const).map((t) => <Chip key={t} label={t === "menager" ? "Ménager" : "Alimentaire"} actif={type === t} onPress={() => setType(t)} />)}</View>
      <Text style={T.titleSm}>Rayon</Text><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{rayons.map((r) => <Chip key={r.id} label={r.nom} actif={r.id === rayonId} onPress={() => setRayonId(r.id)} />)}</View>
      <Text style={T.titleSm}>Magasin préféré</Text><View style={{ flexDirection: "row", gap: 8 }}>{(["supermarche", "marche"] as const).map((m) => <Chip key={m} label={m === "marche" ? "Marché" : "Supermarché"} actif={m === magasin} onPress={() => setMagasin(m)} />)}</View>
      <Text style={T.titleSm}>Zone conseillée pour les prochains achats</Text><View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{(["frigo", "congelateur", "placard"] as const).map((z) => <Chip key={z} label={z} actif={zone === z} onPress={() => setZone(z)} />)}</View>
      <Text style={T.titleSm}>Durées estimées en jours (facultatives)</Text>{["Frigo", "Congélateur", "Placard", "Après ouverture"].map((label, i) => <View key={label}>{champ(label, durees[i], (v) => setDurees((avant) => avant.map((d, j) => j === i ? v : d)), true)}</View>)}
      {produit.conseil_conservation ? <Text style={T.bodyVariant}>{produit.conseil_conservation}</Text> : null}
      {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
      {bouton(occupe ? "Enregistrement…" : "Enregistrer les corrections", () => void sauver())}
    </FormulaireDefilant>
  </View>;
}
