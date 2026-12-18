import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import AddToListIcon from "@hugeicons/core-free-icons/AddToListIcon";
import ArrowRight02Icon from "@hugeicons/core-free-icons/ArrowRight02Icon";
import ChevronRightIcon from "@hugeicons/core-free-icons/ChevronRightIcon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import ReceiptTextIcon from "@hugeicons/core-free-icons/ReceiptTextIcon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import Wardrobe01Icon from "@hugeicons/core-free-icons/Wardrobe01Icon";

import { rechercherProduits } from "../db/rules/recherche";
import type { Produit, ListeCourse, StockActif, Zone } from "../db/types";
import { C, F, O, R, S, T, ZONE_STYLE } from "../ui/theme";
import { FormulaireDefilant } from "../ui/clavier";
import { echeanceConsommation, libelleQuantite, libelleZone, nombreEnLettres, salutation } from "../ui/format";

interface Props {
  stock: StockActif[];
  catalogue: Produit[];
  onOuvrirLot: (id: string) => void;
  bientot: StockActif[];
  liste: ListeCourse[];
  onCongeler: (item: StockActif) => Promise<void>;
  onAjouterCourses: (item: StockActif) => Promise<void>;
  onOuvrirCourses: () => void;
  onOuvrirStock: (zone?: Zone) => void;
  onScan: () => void;
  gaspillage: number;
  onOuvrirGaspillage: () => void;
  onAssistant: (message?: string) => void;
}

type Proposition =
  | { cle: string; type: "congeler"; item: StockActif }
  | { cle: string; type: "acheter"; item: StockActif; nomGroupe: string };

export function AccueilScreen({
  catalogue, onOuvrirLot,
  stock,
  bientot,
  liste,
  onCongeler,
  onAjouterCourses,
  onOuvrirCourses,
  onOuvrirStock,
  onScan,
  gaspillage,
  onOuvrirGaspillage,
  onAssistant,
}: Props) {
  const [recherche, setRecherche] = useState("");
  const [maintenant] = useState(Date.now);
  const [ignorees, setIgnorees] = useState<string[]>([]);

  const congelables = bientot.filter((i) => i.zone !== "congelateur" && i.niveau !== "epuise" && i.date_peremption_estimee && new Date(i.date_peremption_estimee).getTime() > maintenant && (i.duree_vie_congelateur_j ?? 0) > 0);
  const produitsEpuises = new Map<string, StockActif>();
  for (const s of stock) {
    if (s.niveau === "epuise" && !produitsEpuises.has(s.produit_id)) produitsEpuises.set(s.produit_id, s);
  }
  const aRacheter = [...produitsEpuises.values()].filter(
    (p) => !liste.some((l) => l.produit_id === p.produit_id),
  );

  const propositions: Proposition[] = [
    ...congelables.map<Proposition>((item) => ({ cle: `congeler:${item.id}`, type: "congeler", item })),
    ...aRacheter.map<Proposition>((item) => ({
      cle: `acheter:${item.produit_id}`,
      type: "acheter",
      item,
      nomGroupe: item.nom,
    })),
  ].filter((p) => !ignorees.includes(p.cle));

  const ignorer = (cle: string) => setIgnorees((prev) => [...prev, cle]);

  const titreAccueil =
    propositions.length === 0
      ? `${salutation()}, tout est à jour.`
      : `${salutation()}, ${nombreEnLettres(propositions.length)} point${propositions.length > 1 ? "s" : ""} à valider.`;

  const sousTitreAccueil =
    propositions.length === 0
      ? "Rien à modifier dans le stock pour le moment."
      : "Aucune urgence. Doma attend votre accord avant de modifier le stock.";

  const nbFrigo = stock.filter((s) => s.zone === "frigo").length;
  const resultatsRecherche = rechercherProduits(catalogue, stock, recherche);
  const nbCongel = stock.filter((s) => s.zone === "congelateur").length;
  const nbPlacard = stock.filter((s) => s.zone === "placard").length;
  const bientotFrigo = bientot.filter((s) => s.zone === "frigo").length;
  const basPlacard = stock.filter((s) => s.zone === "placard" && s.niveau !== "ok").length;
  const nbSupermarche = liste.filter((l) => l.magasin !== "marche").length;
  const nbMarche = liste.filter((l) => l.magasin === "marche").length;

  return (
    <FormulaireDefilant contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
      {/* Saisie rapide */}
      <View style={st.barreRecherche}>
        <HugeiconsIcon icon={Search01Icon} size={20} color={C.onSurfaceVariant} strokeWidth={1.8} />
        <TextInput
          value={recherche}
          onChangeText={setRecherche}
          placeholder="Rechercher un produit…"
          accessibilityLabel="Rechercher dans le foyer"
          returnKeyType="search"
          placeholderTextColor={C.onSurfaceVariant}
          style={st.champ}
        />
        <Pressable accessibilityLabel="Ouvrir l’assistant et sa dictée" onPress={() => onAssistant()} style={st.boutonRondClair}>
          <HugeiconsIcon icon={Mic01Icon} size={18} color={C.primary} strokeWidth={1.8} />
        </Pressable>
        <Pressable onPress={onScan} accessibilityLabel="Scanner un ticket de caisse" style={st.boutonRondPlein}>
          <HugeiconsIcon icon={ReceiptTextIcon} size={18} color={C.onPrimary} strokeWidth={1.8} />
        </Pressable>
      </View>

      {recherche.trim() ? <View style={{ gap: S.sm }}><Text accessibilityLiveRegion="polite" style={T.labelLg}>{resultatsRecherche.length} produit(s) trouvé(s)</Text>{resultatsRecherche.map(({ produit, lots }) => <View key={produit.id} style={{ gap: S.xs, paddingVertical: S.sm }}><Text style={T.titleSm}>{produit.nom}</Text>{lots.length ? lots.map((lot) => <Pressable key={lot.id} accessibilityRole="button" onPress={() => onOuvrirLot(lot.id)} style={{ paddingVertical: 12 }}><Text style={[T.labelLg, { color: C.primary }]}>{libelleZone(lot.zone)}{lot.quantite != null ? ` · ${libelleQuantite(lot.quantite, lot.unite)}` : ""} · {lot.niveau === "bas" ? "Il en reste peu" : "Disponible"} · Voir le lot</Text></Pressable>) : <Text style={T.labelMd}>Au catalogue, mais aucun lot disponible.</Text>}</View>)}</View> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Demander une action à Doma"
        onPress={() => onAssistant()}
        hitSlop={6}
        style={({ pressed }) => [st.piluleDoma, pressed && { opacity: 0.75 }]}
      >
        <HugeiconsIcon icon={SparklesIcon} size={15} color={C.primary} strokeWidth={1.9} />
        <Text style={st.piluleDomaTexte}>Demander une action à Doma</Text>
        <HugeiconsIcon icon={ArrowRight02Icon} size={14} color={C.primary} strokeWidth={2} />
      </Pressable>

      {/* Message d'accueil */}
      <View style={{ gap: S.xs }}>
        <Text style={T.display}>{titreAccueil}</Text>
        <Text style={[T.bodyVariant, { color: C.onSurfaceVariant }]}>{sousTitreAccueil}</Text>
      </View>

      {/* Propositions à valider */}
      <View style={{ gap: S.md }}>
        <View style={st.enteteSection}>
          <Text style={T.headline}>À valider</Text>
          <Text style={T.monoSm}>
            {propositions.length === 0 ? "Tout est à jour" : `${propositions.length} en attente`}
          </Text>
        </View>

        {propositions.map((p) => {
          const congel = p.type === "congeler";
          const teinte = congel ? C.secondaryTint : C.primaryTint;
          const bordTeinte = congel ? C.zonePlacardBord : C.zoneFrigoBord;
          const encre = congel ? C.secondary : C.primary;
          const titre = congel ? p.item.nom : p.nomGroupe;
          const meta = congel
            ? `${p.item.date_peremption_estimee ? echeanceConsommation(p.item.date_peremption_estimee) : "À consommer bientôt"} · ${libelleZone(p.item.zone)}`
            : "Plus rien · Liste de courses";
          const description = congel
            ? "Pas encore cuisiné ? Je vous propose de le déplacer au congélateur pour prolonger sa durée de vie."
            : "Vous n’en avez plus. L’ajouter à la liste de courses ?";
          return (
            <View key={p.cle} style={st.carteProposition}>
              <View style={[st.capProposition, { backgroundColor: teinte, borderBottomColor: bordTeinte }]}>
                <View style={[st.medaillonAction, { backgroundColor: encre }]}>
                  <HugeiconsIcon icon={congel ? SnowflakeIcon : ShoppingCart01Icon} size={20} color={C.onPrimary} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={T.titleMd}>{titre}</Text>
                  <Text style={[T.labelMd, { color: encre, fontFamily: F.semibold }]}>{meta}</Text>
                </View>
                {congel ? <HugeiconsIcon icon={SparklesIcon} size={20} color={encre} strokeWidth={1.6} /> : null}
              </View>
              <View style={st.corpsProposition}>
                <Text style={T.bodyVariant}>{description}</Text>
                <View style={st.actions}>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [st.boutonPrincipal, O.carte, pressed && { opacity: 0.9 }]}
                    onPress={async () => {
                      if (congel) await onCongeler(p.item);
                      else await onAjouterCourses(p.item);
                      ignorer(p.cle);
                    }}
                  >
                    <HugeiconsIcon icon={congel ? SnowflakeIcon : AddToListIcon} size={18} color={C.onPrimary} strokeWidth={1.9} />
                    <Text style={[T.labelLg, { color: C.onPrimary }]}>{congel ? "Congeler" : "Ajouter aux courses"}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={({ pressed }) => [st.boutonSecondaire, pressed && { opacity: 0.8 }]} onPress={() => ignorer(p.cle)}>
                    <Text style={[T.labelLg, { color: C.onSurfaceVariant }]}>{congel ? "Plus tard" : "Ignorer"}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      {/* Stock par zone */}
      <View style={{ gap: S.md }}>
        <View style={st.enteteSection}>
          <Text style={T.headline}>Stock à la maison</Text>
          <Pressable onPress={() => onOuvrirStock("frigo")}>
            <Text style={[T.labelLg, { color: C.primary }]}>Tout voir</Text>
          </Pressable>
        </View>

        <View style={st.tuiles}>
          <TuileZone
            zone="frigo"
            icone={FridgeIcon}
            nombre={nbFrigo}
            titre="Frigo"
            note={bientotFrigo > 0 ? `${bientotFrigo} bientôt` : "Tout est bon"}
            couleurNote={bientotFrigo > 0 ? C.secondary : C.success}
            onPress={() => onOuvrirStock("frigo")}
          />
          <TuileZone
            zone="congelateur"
            icone={SnowflakeIcon}
            nombre={nbCongel}
            titre="Congél."
            note={nbCongel > 0 ? "Bien rempli" : "Vide"}
            couleurNote={C.success}
            onPress={() => onOuvrirStock("congelateur")}
          />
          <TuileZone
            zone="placard"
            icone={Wardrobe01Icon}
            nombre={nbPlacard}
            titre="Placard"
            note={basPlacard > 0 ? `${basPlacard} bas` : "Bien rempli"}
            couleurNote={basPlacard > 0 ? C.onSurfaceVariant : C.success}
            onPress={() => onOuvrirStock("placard")}
          />
        </View>
      </View>

      {/* Aperçu liste de courses */}
      <Pressable accessibilityRole="button" style={({ pressed }) => [st.carteLien, pressed && { opacity: 0.92 }]} onPress={onOuvrirCourses}>
        <View style={[st.medaillonLien, { backgroundColor: C.primary }]}>
          <HugeiconsIcon icon={ShoppingCart01Icon} size={22} color={C.onPrimary} strokeWidth={1.9} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={T.titleMd}>Liste de courses</Text>
          <Text style={T.bodyVariant}>
            {liste.length} article{liste.length > 1 ? "s" : ""} prêt{liste.length > 1 ? "s" : ""} · Supermarché ({nbSupermarche}) et Marché ({nbMarche})
          </Text>
        </View>
        <View style={st.chevronRond}>
          <HugeiconsIcon icon={ChevronRightIcon} size={18} color={C.primary} strokeWidth={2} />
        </View>
      </Pressable>

      {/* Gaspillage */}
      <Pressable accessibilityRole="button" style={({ pressed }) => [st.carteLien, pressed && { opacity: 0.92 }]} onPress={onOuvrirGaspillage}>
        <View style={[st.medaillonLien, { backgroundColor: C.secondary }]}>
          <HugeiconsIcon icon={Delete02Icon} size={21} color={C.onPrimary} strokeWidth={1.9} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={T.titleMd}>Gaspillage</Text>
          <Text style={T.bodyVariant}>
            {gaspillage === 0
              ? "Aucun produit jeté sur les 30 derniers jours."
              : `${gaspillage} produit${gaspillage > 1 ? "s" : ""} jeté${gaspillage > 1 ? "s" : ""} sur les 30 derniers jours.`}
          </Text>
        </View>
        <View style={st.chevronRond}>
          <HugeiconsIcon icon={ChevronRightIcon} size={18} color={C.secondary} strokeWidth={2} />
        </View>
      </Pressable>
    </FormulaireDefilant>
  );
}

function TuileZone({
  zone,
  icone,
  nombre,
  titre,
  note,
  couleurNote,
  onPress,
}: {
  zone: Zone;
  icone: IconSvgElement;
  nombre: number;
  titre: string;
  note: string;
  couleurNote: string;
  onPress: () => void;
}) {
  const zs = ZONE_STYLE[zone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${titre}, ${nombre} article${nombre > 1 ? "s" : ""}, ${note}`}
      style={({ pressed }) => [st.tuile, { backgroundColor: zs.fond, borderColor: zs.bord }, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }]}
      onPress={onPress}
    >
      <View pointerEvents="none" style={st.filigrane}>
        <HugeiconsIcon icon={icone} size={96} color={zs.encre} strokeWidth={1.1} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={[st.pastilleZone, { backgroundColor: C.surfaceLowest }]}>
          <HugeiconsIcon icon={icone} size={19} color={zs.encre} strokeWidth={1.9} />
        </View>
        <Text style={[st.tuileNombre, { color: zs.encre }]}>{nombre}</Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={T.titleMd}>{titre}</Text>
        <Text style={[T.labelMd, { color: couleurNote, fontFamily: F.semibold }]}>{note}</Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 96, gap: S.section },
  barreRecherche: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    padding: S.sm,
    paddingLeft: S.md,
    ...O.carte,
  },
  champ: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.onSurface, padding: 0 },
  piluleDoma: {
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
  piluleDomaTexte: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 17, color: C.primary },
  boutonRondClair: {
    width: 36,
    height: 36,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  boutonRondPlein: {
    width: 36,
    height: 36,
    borderRadius: R.full,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  enteteSection: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.sm },
  carteProposition: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  capProposition: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: 1,
  },
  medaillonAction: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  corpsProposition: { padding: S.lg, gap: S.md },
  ligneHaut: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: S.sm },
  actions: { flexDirection: "row", alignItems: "center", gap: S.sm, paddingTop: S.xs },
  boutonPrincipal: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: S.sm,
    paddingHorizontal: S.md,
    paddingVertical: 14,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
  boutonSecondaire: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.lg,
    paddingVertical: 14,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  tuiles: { flexDirection: "row", gap: S.sm, alignItems: "stretch" },
  tuile: {
    flex: 1,
    minHeight: 136,
    borderWidth: 1,
    borderRadius: R.carte,
    padding: S.md,
    justifyContent: "space-between",
    gap: S.md,
    overflow: "hidden",
    ...O.carte,
  },
  filigrane: { position: "absolute", right: -18, bottom: -20, opacity: 0.16 },
  tuileNombre: { fontFamily: F.display, fontSize: 30, lineHeight: 32 },
  pastilleZone: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    ...O.carte,
  },
  badgeIcone: {
    width: 34,
    height: 34,
    borderRadius: R.full,
    alignItems: "center",
    justifyContent: "center",
  },
  carteLien: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.lg,
    ...O.carte,
  },
  medaillonLien: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  chevronRond: {
    width: 32,
    height: 32,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    alignItems: "center",
    justifyContent: "center",
  },
});
