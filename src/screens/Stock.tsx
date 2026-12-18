import { useCallback, useMemo, useRef, useState } from "react";
import { router } from "expo-router";
import type { Planning } from "../db/repositories/menus";
import { ReservationsLot, indexerReservationsParLot } from "./ReservationsLot";
import { FormulaireDefilant } from "../ui/clavier";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import Wardrobe01Icon from "@hugeicons/core-free-icons/Wardrobe01Icon";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import ReceiptTextIcon from "@hugeicons/core-free-icons/ReceiptTextIcon";
import StopIcon from "@hugeicons/core-free-icons/StopIcon";
import TipsIcon from "@hugeicons/core-free-icons/TipsIcon";
import Refresh01Icon from "@hugeicons/core-free-icons/Refresh01Icon";

import type { Niveau, StockActif, Zone } from "../db/types";
import { filtrerStock, trierStock, type VueStock } from "../db/rules/recherche";
import { Champ } from "../ui/formulaires";
import { useDictee } from "../features/voice/useDictee";
import { useAstuce } from "../features/astuces/useAstuce";
import { LIBELLES_CATEGORIE_ASTUCE } from "../db/rules/astuces";
import { Chip, ChipAction } from "../ui/composants";
import { C, F, O, R, S, T, ZONE_STYLE } from "../ui/theme";
import { echeanceConsommation, joursAvant, libelleQuantite, libelleZone } from "../ui/format";

interface Props {
  foyerId: string;
  iaDisponible: boolean;
  planning: Planning;
  stock: StockActif[];
  premiereAction?: string;
  vue: VueStock;
  onVueChange: (vue: VueStock) => void;
  onCycler: (item: StockActif) => void;
  onPhotoTicket: () => void;
  onAjouter: (nom: string, zone: Zone) => Promise<void>;
  onDicter: (texte: string) => Promise<string>;
}

const ZONES: { cle: Zone; label: string; sousTitre: string; icone: IconSvgElement }[] = [
  { cle: "frigo", label: "Frigo", sousTitre: "Touchez le niveau pour ajuster", icone: FridgeIcon },
  { cle: "congelateur", label: "Congélateur", sousTitre: "Portions & surgelés", icone: SnowflakeIcon },
  { cle: "placard", label: "Placard", sousTitre: "Épicerie sèche", icone: Wardrobe01Icon },
];

const NIVEAUX: Record<Niveau, { label: string; couleur: string; fond: string }> = {
  ok: { label: "J'en ai", couleur: C.success, fond: C.successTint },
  bas: { label: "Il en reste peu", couleur: C.secondary, fond: C.secondaryTint },
  epuise: { label: "Plus rien", couleur: C.onSurfaceVariant, fond: C.surfaceContainer },
};

export function StockScreen({ foyerId, iaDisponible, planning, premiereAction, stock, vue, onVueChange, onCycler, onPhotoTicket, onAjouter, onDicter }: Props) {
  const reserves = useMemo(() => indexerReservationsParLot(planning), [planning]);
  const soumissionRef = useRef(false);
  const { zone, recherche, filtre } = vue;
  const setZone = (zone: Zone) => onVueChange({ ...vue, zone });
  const [info, setInfo] = useState<string | null>(null);
  const [ajoutOuvert, setAjoutOuvert] = useState(premiereAction === "manuel");
  const [nomAjout, setNomAjout] = useState("");
  const [zoneAjout, setZoneAjout] = useState<Zone>("frigo");
  const [dicteeOuverte, setDicteeOuverte] = useState(premiereAction === "dictee");
  const [dicteeEnCours, setDicteeEnCours] = useState(false);
  const dictee = useDictee("fr-FR");
  const phrase = dictee.texte;
  const setPhrase = dictee.definirTexte;

  const basculerDictee = () => {
    if (dictee.enEcoute) {
      dictee.arreter();
    } else {
      dictee.reinitialiser();
      void dictee.demarrer();
    }
  };

  const fermerDictee = () => {
    if (dictee.enEcoute) dictee.arreter();
    dictee.reinitialiser();
    setPhrase("");
    setDicteeOuverte(false);
  };


  const compter = (z: Zone) => stock.filter((s) => s.zone === z).length;
  const items = trierStock(filtrerStock(stock.filter((s) => s.zone === zone), recherche, filtre));
  const zoneCourante = ZONES.find((z) => z.cle === zone)!;
  const zs = ZONE_STYLE[zone];

  // Contexte compact envoyé à l'IA pour une astuce adaptée au foyer (aucune donnée sensible).
  const contexteAstuce = useCallback(() => {
    const maintenant = new Date();
    const compter = (z: Zone) => stock.filter((s) => s.zone === z).length;
    return {
      mois: maintenant.toLocaleDateString("fr-FR", { month: "long" }),
      annee: maintenant.getFullYear(),
      zones: { frigo: compter("frigo"), congelateur: compter("congelateur"), placard: compter("placard") },
      produits_urgents: stock
        .filter((s) => s.zone !== "congelateur" && s.niveau !== "epuise" && s.date_peremption_estimee && joursAvant(s.date_peremption_estimee) <= 3)
        .map((s) => s.nom)
        .slice(0, 6),
      produits_bas: stock.filter((s) => s.niveau === "bas").map((s) => s.nom).slice(0, 6),
      produits_epuises: stock.filter((s) => s.niveau === "epuise").map((s) => s.nom).slice(0, 6),
      nb_repas_planifies: planning.repas.filter((r) => r.statut !== "annule").length,
    };
  }, [stock, planning]);
  const { astuce, chargement: astuceEnChargement, erreur: astuceErreur, rafraichir: rafraichirAstuce } = useAstuce(foyerId, iaDisponible, contexteAstuce);

  const soumettreDictee = async () => {
    const texte = phrase.trim();
    if (!texte || soumissionRef.current) return;
    soumissionRef.current = true;
    if (dictee.enEcoute) dictee.arreter();
    setDicteeEnCours(true);
    try {
      const reponse = await onDicter(texte);
      setInfo(reponse);
      dictee.reinitialiser();
      setPhrase("");
      setDicteeOuverte(false);
    } catch (e) {
      setInfo(e instanceof Error ? e.message : "Dictée impossible. Votre saisie est conservée.");
    } finally {
      soumissionRef.current = false;
      setDicteeEnCours(false);
    }
  };

  const soumettreAjout = async () => {
    const nom = nomAjout.trim();
    if (!nom) return;
    if (soumissionRef.current) return;
    soumissionRef.current = true;
    setDicteeEnCours(true);
    try {
      await onAjouter(nom, zoneAjout);
      setNomAjout("");
      setAjoutOuvert(false);
      setZone(zoneAjout);
      setInfo(`${nom} ajouté au stock.`);
    } catch (e) {
      setInfo(e instanceof Error ? e.message : "Ajout impossible. Réessayez.");
    } finally {
      soumissionRef.current = false;
      setDicteeEnCours(false);
    }
  };

  return (
    <FormulaireDefilant contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
      {/* En-tête + saisie rapide */}
      <View style={{ gap: S.md }}>
        <View style={st.ligneTitre}>
          <Text style={[T.display, { flex: 1 }]}>Stock de la maison</Text>
          <Text style={T.monoSm}>
            {stock.length} article{stock.length > 1 ? "s" : ""}
          </Text>
        </View>

        <View style={st.chips}>
          <ChipAction label="Photo ticket" icone={ReceiptTextIcon} prioritaire onPress={onPhotoTicket} />
          <ChipAction
            label="Dicter"
            icone={Mic01Icon}
            onPress={() => {
              setDicteeOuverte((v) => !v);
              setAjoutOuvert(false);
              setInfo(null);
            }}
          />
          <ChipAction
            label="Ajouter"
            icone={Add01Icon}
            onPress={() => {
              setAjoutOuvert((v) => !v);
              setInfo(null);
            }}
          />
        </View>

        <Champ label="Rechercher dans le stock" value={recherche} onChangeText={(recherche) => onVueChange({ ...vue, recherche })} returnKeyType="search" />
        <View style={st.chips}>{([ ["tous", "Tous"], ["ouverts", "Ouverts"], ["bientot", "Échéance proche"] ] as const).map(([cle, label]) => <Chip key={cle} label={label} actif={filtre === cle} onPress={() => onVueChange({ ...vue, filtre: cle })} />)}</View>
        {info ? (
          <Pressable onPress={() => setInfo(null)} style={st.info}>
            <Text style={[T.labelLg, { color: C.primary }]}>{info}</Text>
          </Pressable>
        ) : null}

        {ajoutOuvert ? (
          <View style={st.formulaire}>
            <Text style={T.titleSm}>Ajouter un article</Text>
            <TextInput
              value={nomAjout}
              onChangeText={setNomAjout}
              returnKeyType="done"
              onSubmitEditing={() => void soumettreAjout()}
              placeholder="Nom de l'article (ex. Lait demi-écrémé)"
              placeholderTextColor={C.onSurfaceVariant}
              style={st.champ}
              autoFocus
            />
            <View style={st.chips}>
              {ZONES.map((z) => (
                <Chip
                  key={z.cle}
                  label={z.label}
                  actif={zoneAjout === z.cle}
                  onPress={() => setZoneAjout(z.cle)}
                />
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: S.sm }}>
              <Pressable accessibilityRole="button" disabled={dicteeEnCours} style={[st.boutonPrincipal, { flex: 1 }, dicteeEnCours && { opacity: 0.5 }]} onPress={() => void soumettreAjout()}>
                <Text style={[T.labelLg, { color: C.onPrimary }]}>Mettre au stock</Text>
              </Pressable>
              <Pressable style={st.boutonSecondaire} onPress={() => setAjoutOuvert(false)}>
                <Text style={T.labelLg}>Annuler</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {dicteeOuverte ? (
          <View style={st.formulaire}>
            <Text style={T.titleSm}>Dicter une action</Text>
            <Text style={T.labelMd}>
              {dictee.disponible === false
                ? "Reconnaissance vocale indisponible sur cet appareil — tapez la phrase."
                : "Appuyez sur le micro et parlez, ou tapez la phrase."}
            </Text>
            {dictee.erreur ? <Text style={[T.labelMd, { color: C.error }]}>{dictee.erreur}</Text> : null}
            {dictee.enEcoute ? (
              <Text style={[T.labelMd, { color: C.primary }]}>● Écoute en cours — parlez maintenant…</Text>
            ) : null}
            <View style={st.ligneDictee}>
              <TextInput
                value={phrase}
                onChangeText={(valeur) => {
                  setPhrase(valeur);
                  dictee.definirTexte(valeur);
                }}
                placeholder={dictee.enEcoute ? "Écoute…" : "« J'ai acheté des tomates, des oignons et du poisson »"}
                placeholderTextColor={C.onSurfaceVariant}
                style={[st.champ, { flex: 1 }]}
                autoFocus={dictee.disponible === false}
              />
              <Pressable
                style={[st.micro, dictee.enEcoute && st.microActif]}
                accessibilityLabel={dictee.enEcoute ? "Arrêter la dictée" : "Dictée vocale"}
                onPress={basculerDictee}
              >
                <HugeiconsIcon
                  icon={dictee.enEcoute ? StopIcon : Mic01Icon}
                  size={20}
                  color={dictee.enEcoute ? C.onPrimary : C.primary}
                  strokeWidth={1.8}
                />
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: S.sm }}>
              <Pressable
                style={[st.boutonPrincipal, { flex: 1 }, dicteeEnCours && { opacity: 0.6 }]}
                onPress={() => void soumettreDictee()}
              >
                <Text style={[T.labelLg, { color: C.onPrimary }]}>
                  {dicteeEnCours ? "Interprétation…" : "Interpréter"}
                </Text>
              </Pressable>
              <Pressable style={st.boutonSecondaire} onPress={fermerDictee}>
                <Text style={T.labelLg}>Annuler</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {/* Sélecteur de zone */}
      <View style={st.segmente} accessibilityRole="tablist">
        {ZONES.map((z) => {
          const actif = zone === z.cle;
          return (
            <Pressable
              key={z.cle}
              onPress={() => setZone(z.cle)}
              accessibilityRole="tab"
              accessibilityState={{ selected: actif }}
              accessibilityLabel={`${z.label}, ${compter(z.cle)} article${compter(z.cle) > 1 ? "s" : ""}`}
              style={[st.segment, actif && st.segmentActif]}
            >
              <Text style={[T.labelLg, { color: actif ? C.onPrimary : C.onSurface }]} numberOfLines={1}>{z.label}</Text>
              <Text style={[T.labelMd, { color: actif ? C.onPrimary : C.onSurfaceVariant }]}>{compter(z.cle)}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Astuce Doma — générée par IA et renouvelée chaque jour */}
      {astuce || iaDisponible ? (
        <View style={st.astuce}>
          <HugeiconsIcon icon={TipsIcon} size={20} color={C.secondary} strokeWidth={1.8} />
          <View style={{ flex: 1, gap: S.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm, flexWrap: "wrap" }}>
              <Text style={[T.titleSm, { color: C.onSurface }]}>Astuce Doma</Text>
              {astuce ? (
                <View style={st.tagAstuce}>
                  <Text style={[T.labelMd, { color: C.secondary, fontFamily: F.semibold }]}>
                    {LIBELLES_CATEGORIE_ASTUCE[astuce.categorie]}
                  </Text>
                </View>
              ) : null}
            </View>
            {astuce ? (
              <Text style={[T.bodyVariant, { color: C.onSurfaceVariant }]}>{astuce.texte}</Text>
            ) : (
              <Text style={T.bodyVariant}>
                {astuceEnChargement ? "Doma prépare une astuce pour votre foyer…" : "Votre astuce du jour arrive bientôt."}
              </Text>
            )}
            {astuceErreur ? <Text style={[T.labelMd, { color: C.error }]}>{astuceErreur}</Text> : null}
          </View>
          {iaDisponible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Demander une nouvelle astuce"
              disabled={astuceEnChargement}
              onPress={() => void rafraichirAstuce()}
              hitSlop={6}
              style={({ pressed }) => [st.boutonAstuce, pressed && { opacity: 0.7 }]}
            >
              {astuceEnChargement ? (
                <ActivityIndicator size="small" color={C.secondary} />
              ) : (
                <HugeiconsIcon icon={Refresh01Icon} size={17} color={C.secondary} strokeWidth={1.9} />
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Zone courante */}
      <View style={{ gap: S.md }}>
        <View style={[st.bandeauZone, { backgroundColor: zs.fond, borderColor: zs.bord }]}>
          <View pointerEvents="none" style={st.filigraneZone}>
            <HugeiconsIcon icon={zoneCourante.icone} size={104} color={zs.encre} strokeWidth={1.1} />
          </View>
          <View style={[st.medaillonBandeau, { backgroundColor: zs.encre }]}>
            <HugeiconsIcon icon={zoneCourante.icone} size={22} color={C.onPrimary} strokeWidth={1.9} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={T.headline}>{zoneCourante.label}</Text>
            <Text style={[T.labelMd, { color: zs.encre, fontFamily: F.semibold }]}>{zoneCourante.sousTitre}</Text>
          </View>
          <Text style={[st.compteurZone, { color: zs.encre }]}>{items.length}</Text>
        </View>

        <View style={st.liste}>
          {items.length === 0 ? (
            <View style={{ padding: S.lg, gap: S.sm }}><Text style={T.bodyVariant}>{recherche.trim() || filtre !== "tous" ? "Aucun résultat avec cette recherche et ces filtres dans cette zone." : "Aucun article dans cette zone."}</Text>{recherche.trim() || filtre !== "tous" ? <Pressable accessibilityRole="button" onPress={() => onVueChange({ ...vue, recherche: "", filtre: "tous" })} style={{ paddingVertical: 12 }}><Text style={[T.labelLg, { color: C.primary }]}>Effacer la recherche et les filtres</Text></Pressable> : null}</View>
          ) : (
            items.map((item, index) => {
              const niveau = NIVEAUX[item.niveau];
              return (
                <View
                  key={item.id}
                  style={[st.ligne, index > 0 && { borderTopWidth: 1, borderTopColor: C.hairline }]}
                >
                  <View style={[st.medaillonLot, { backgroundColor: zs.fond }]}>
                    <Text style={[st.lettreLot, { color: zs.encre }]}>{item.nom.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Détails de ${item.nom}`} onPress={() => router.push({ pathname: "/produit", params: { id: item.id } })} style={{ flex: 1, gap: S.xs, paddingVertical: 8 }}>
                    <Text style={T.titleSm}>{item.nom}</Text>
                    <SousTitreStock item={item} />
                    <ReservationsLot lotId={item.id} planning={planning} liens={reserves.get(item.id) ?? []} />
                  </Pressable>
                  <Pressable
                    onPress={() => onCycler(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Niveau de ${item.nom} : ${niveau.label}`}
                    style={[st.pastilleNiveau, { backgroundColor: niveau.fond }]}
                  >
                    <Text style={[T.labelMd, { color: niveau.couleur }]}>{niveau.label}</Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </View>
      </View>
    </FormulaireDefilant>
  );
}

function SousTitreStock({ item }: { item: StockActif }) {
  if (item.zone !== "congelateur" && item.date_peremption_estimee && joursAvant(item.date_peremption_estimee) <= 2) {
    return (
      <Text style={[T.labelMd, { color: C.secondary }]}>
        {echeanceConsommation(item.date_peremption_estimee)}{item.date_peremption_connue === item.date_peremption_estimee ? " · emballage" : " · estimation"}
      </Text>
    );
  }
  if (item.zone === "congelateur" && item.date_congelation) return <Text style={T.labelMd}>Congelé le {new Date(item.date_congelation).toLocaleDateString("fr-FR")}</Text>;
  if (item.date_ouverture) {
    const jours = Math.max(0, -joursAvant(item.date_ouverture));
    return <Text style={[T.labelMd, { color: C.secondary }]}>Ouvert il y a {jours} jour{jours > 1 ? "s" : ""}</Text>;
  }
  const quantite = libelleQuantite(item.quantite, item.unite);
  const morceaux = [
    quantite,
    item.categorie,
    item.source === "ticket" ? "Ticket" : item.source === "dictee" ? "Dicté" : item.source === "liste" ? "Courses" : null,
  ].filter(Boolean);
  return <Text style={T.labelMd}>{morceaux.length ? morceaux.join(" · ") : libelleZone(item.zone)}</Text>;
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 96, gap: S.xl },
  ligneTitre: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  segmente: { flexDirection: "row", gap: S.xs, backgroundColor: C.surfaceContainer, borderRadius: R.md, padding: S.xs },
  segment: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: R.sm, paddingVertical: S.xs },
  segmentActif: { backgroundColor: C.primary },
  info: {
    backgroundColor: C.primaryTint,
    borderWidth: 1,
    borderColor: C.zoneFrigoBord,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
  formulaire: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    padding: S.lg,
    gap: S.md,
    ...O.carte,
  },
  champ: {
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    fontFamily: F.regular,
    fontSize: 14,
    color: C.onSurface,
    backgroundColor: C.surfaceLow,
  },
  ligneDictee: { flexDirection: "row", alignItems: "center", gap: S.sm },
  micro: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  microActif: { backgroundColor: C.error, borderColor: C.error },
  boutonPrincipal: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
  boutonSecondaire: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  astuce: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: S.md,
    backgroundColor: C.secondaryTint,
    borderWidth: 1,
    borderColor: C.zonePlacardBord,
    borderRadius: R.carte,
    padding: S.md,
  },
  tagAstuce: {
    paddingHorizontal: S.sm,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.zonePlacardBord,
  },
  boutonAstuce: {
    width: 38,
    height: 38,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.zonePlacardBord,
    alignItems: "center",
    justifyContent: "center",
  },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  bandeauZone: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    borderWidth: 1,
    borderRadius: R.carte,
    padding: S.lg,
    overflow: "hidden",
    ...O.carte,
  },
  filigraneZone: { position: "absolute", right: -22, bottom: -26, opacity: 0.16 },
  medaillonBandeau: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  compteurZone: { fontFamily: F.display, fontSize: 28, lineHeight: 30 },
  medaillonLot: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", marginLeft: S.lg },
  lettreLot: { fontFamily: F.display, fontSize: 20, lineHeight: 24 },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingRight: S.lg,
    paddingVertical: S.md,
  },
  pastilleNiveau: {
    paddingHorizontal: S.md,
    paddingVertical: 5,
    borderRadius: R.full,
  },
});
