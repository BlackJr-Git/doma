import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FormulaireDefilant } from "../ui/clavier";
import { KeyboardStickyView } from "react-native-keyboard-controller";

import { HugeiconsIcon } from "@hugeicons/react-native";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";

import type { Zone } from "../db/types";
import type { EditionTicket } from "../db/repositories/brouillons";
import { Bouton } from "../ui/formulaires";
import type { LigneTicket } from "../features/ticket/ticket";
import { EnteteRetour } from "../ui/composants";
import { C, F, O, R, S, T } from "../ui/theme";
import { heureCourte, libelleZone } from "../ui/format";

export type { LigneTicket };

interface Props {
  edition: EditionTicket;
  onEdition: (edition: EditionTicket) => void;
  onFlush: () => Promise<void>;
  lignes: LigneTicket[];
  magasin?: "supermarche" | "marche";
  onRetour: () => void;
  onValider: (lignes: LigneTicket[]) => Promise<void>;
}

const ORDRE_ZONES: Zone[] = ["frigo", "congelateur", "placard"];

/** Affiche la quantité selon l'unité : « (x2) » pour les pièces, « (500 g) » pour les poids/volumes. */
function suffixeQuantite(ligne: LigneTicket): string {
  if (ligne.quantite == null) return "";
  const unite = (ligne.unite ?? "").trim().toLowerCase();
  if (!unite || unite === "pièce" || unite === "pièces" || unite === "piece" || unite === "pieces") {
    return ligne.quantite > 1 ? ` (x${ligne.quantite})` : "";
  }
  return ` (${ligne.quantite} ${unite})`;
}

export function ValidationTicketScreen({ edition: etatInitial, onEdition, onFlush, lignes, magasin = "supermarche", onRetour, onValider }: Props) {
  const [edition, setEdition] = useState<string | null>(null);
  const [conservation, setConservation] = useState(etatInitial.conservation);
  const produitsCorriges = Object.fromEntries(Object.entries(conservation).map(([id, champs]) => [id, Object.fromEntries(Object.entries(champs).filter(([cle]) => ["categorie", "conseilConservation", "dureeFrigoJ", "dureeCongelateurJ", "dureePlacardJ", "dureeOuvertJ"].includes(cle)).map(([cle, valeur]) => [cle, cle.startsWith("duree") ? (valeur.trim() ? Number(valeur) : null) : valeur]))])) as Record<string, LigneTicket["correctionsProduit"]>;
  const [corrections, setCorrections] = useState(etatInitial.corrections);
  const brouillon = (l: LigneTicket) => corrections[l.id] ?? { nom: l.nom, quantite: l.quantite == null ? "" : String(l.quantite), unite: l.unite ?? "", portions: l.portions == null ? "" : String(l.portions), frigo: String(l.portionsFrigo ?? 0) };
  const corriger = (l: LigneTicket, cle: keyof ReturnType<typeof brouillon>, valeur: string) => setCorrections((avant) => ({ ...avant, [l.id]: { ...brouillon(l), [cle]: valeur } }));
  const [exclues, setExclues] = useState(etatInitial.exclues);
  const [zones, setZones] = useState(etatInitial.zones);
  const [fusionner, setFusionner] = useState(etatInitial.fusionner);
  const [verifiees, setVerifiees] = useState(etatInitial.verifiees);
  const lignesTriees = useMemo(() => [...lignes].sort((a, b) => (a.confiance ?? 0) - (b.confiance ?? 0)), [lignes]);
  useEffect(() => { onEdition({ corrections, conservation, exclues, zones, fusionner, verifiees }); }, [corrections, conservation, exclues, zones, fusionner, verifiees, onEdition]);
  useEffect(() => () => { void onFlush().catch(() => undefined); }, [onFlush]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [valide, setValide] = useState(false);

  const incluses = useMemo(
    () => lignes.filter((l) => !exclues.includes(l.id)),
    [lignes, exclues],
  );

  const basculer = (id: string) =>
    setExclues((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const cyclerZone = (id: string) =>
    setZones((prev) => {
      const idx = ORDRE_ZONES.indexOf(prev[id] ?? lignes.find((l) => l.id === id)?.zoneSuggeree ?? "frigo");
      return { ...prev, [id]: ORDRE_ZONES[(idx + 1) % ORDRE_ZONES.length] };
    });

  const conseil = lignes.find((l) => l.zoneSuggeree === "congelateur" && l.note);

  const valider = async () => {
    if (envoi || valide || incluses.length === 0) return;
    setEnvoi(true);
    try {
      await onValider(
        incluses.map((l) => ({
          ...l,
          nom: brouillon(l).nom.trim(),
          produit: { ...l.produit, ...produitsCorriges[l.id] },
          correctionsProduit: produitsCorriges[l.id],
          quantite: brouillon(l).quantite.trim() ? Number(brouillon(l).quantite.replace(",", ".")) : null,
          unite: brouillon(l).unite.trim() || null,
          portions: brouillon(l).portions.trim() ? Number(brouillon(l).portions) : null,
          portionsFrigo: Number(brouillon(l).frigo || 0),
          zoneSuggeree: zones[l.id] ?? l.zoneSuggeree,
          fusion: fusionner[l.id] === false ? null : (l.fusion ?? null),
        })),
      );
      setValide(true);
      onRetour();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Rangement impossible. Réessayez.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour
        titre="Validation du ticket"
        droite={`${incluses.length} article${incluses.length > 1 ? "s" : ""}`}
        onRetour={onRetour}
      />
      <FormulaireDefilant contentContainerStyle={st.contenu}>
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Ticket {magasin === "marche" ? "Marché" : "Supermarché"}</Text>
          <Text style={T.bodyVariant}>
            Aujourd’hui, {heureCourte()} · Touchez une zone pour la modifier avant de ranger.
          </Text>
        </View>

        {conseil ? (
          <View style={st.conseil}>
            <HugeiconsIcon icon={SnowflakeIcon} size={22} color={C.secondary} strokeWidth={1.8} />
            <View style={{ flex: 1, gap: S.xs }}>
              <Text style={T.titleSm}>Conseil avant rangement</Text>
              <Text style={T.bodyVariant}>
                {conseil.note?.toLowerCase().includes("fractionn")
                  ? `Les ${conseil.nom.toLowerCase()} se conservent mieux si vous les séparez en 2 sachets avant de les congeler.`
                  : `${conseil.nom} : ${conseil.note}`}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={{ gap: S.sm }}>
          <View style={st.ligneTitre}>
            <Text style={st.titreListe}>Articles détectés</Text>
            <Text style={T.labelMd}>Zone suggérée</Text>
          </View>

          <View style={st.liste}>
            {lignesTriees.map((ligne, index) => {
              const inclus = !exclues.includes(ligne.id);
              const zone = zones[ligne.id] ?? ligne.zoneSuggeree;
              return (
                <View
                  key={ligne.id}
                  style={[
                    st.ligne,
                    index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant },
                  ]}
                >
                  <View style={st.zoneGauche}>
                    <Pressable
                      onPress={() => basculer(ligne.id)}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Inclure ${ligne.nom}`}
                      accessibilityState={{ checked: inclus }}
                      hitSlop={10}
                      style={[
                        st.case,
                        inclus
                          ? { backgroundColor: C.primary, borderColor: C.primary }
                          : { borderColor: C.outline, backgroundColor: "transparent" },
                      ]}
                    >
                      {inclus ? (
                        <HugeiconsIcon icon={Tick02Icon} size={14} color={C.onPrimary} strokeWidth={2.2} />
                      ) : null}
                    </Pressable>
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text
                        style={[
                          T.titleSm,
                          !inclus && { color: C.onSurfaceVariant, textDecorationLine: "line-through" },
                        ]}
                      >
                        {ligne.nom}
                        {suffixeQuantite(ligne)}
                      </Text>
                      {ligne.confiance == null || ligne.confiance < 0.8 ? <Text style={[T.labelLg, { color: C.secondary }]}>Lecture à vérifier{ligne.confiance == null ? " · confiance inconnue" : ""}</Text> : null}
                      {!brouillon(ligne).quantite.trim() || !brouillon(ligne).unite.trim() ? <Text style={T.labelMd}>Quantité ou unité non renseignée : l’information restera inconnue.</Text> : null}
                      <Bouton texte={verifiees.includes(ligne.id) ? "Vérifié par vous · retirer" : "Marquer comme vérifié"} secondaire onPress={() => setVerifiees((avant) => avant.includes(ligne.id) ? avant.filter((id) => id !== ligne.id) : [...avant, ligne.id])} />
                      {ligne.note ? <Text style={T.labelMd}>{ligne.note}</Text> : null}
                      <Pressable accessibilityRole="button" onPress={() => setEdition(edition === ligne.id ? null : ligne.id)} style={{ paddingVertical: 10 }}><Text style={[T.labelLg, { color: C.primary }]}>Corriger / répartir les portions</Text></Pressable>
                      {edition === ligne.id ? <View style={{ gap: 10 }}>
                        {([ ["nom", "Nom"], ["quantite", "Quantité totale (facultative)"], ["unite", "Unité"], ["portions", "Nombre total de portions"], ["frigo", "Portions au frigo (reste congelé)"] ] as const).map(([cle, label]) => <View key={cle}>
                          <Text style={T.labelMd}>{label}</Text><TextInput accessibilityLabel={`${label} : ${ligne.nom}`} value={brouillon(ligne)[cle]} onChangeText={(v) => corriger(ligne, cle, v)} keyboardType={cle === "quantite" ? "decimal-pad" : cle === "frigo" || cle === "portions" ? "number-pad" : "default"} style={{ fontSize: 16, padding: 10, borderWidth: 1, borderColor: C.outline, color: C.onSurface, borderRadius: 8 }} />
                        </View>)}
                        {([ ["categorie", "Catégorie"], ["conseilConservation", "Conseil de conservation"], ["dureeFrigoJ", "Jours au frigo"], ["dureeCongelateurJ", "Jours au congélateur"], ["dureePlacardJ", "Jours au placard"], ["dureeOuvertJ", "Jours après ouverture"] ] as const).map(([cle, label]) => {
                          const modifie = conservation[ligne.id];
                          const valeur = modifie?.[cle] !== undefined ? modifie[cle] : ligne.produit?.[cle];
                          return <View key={cle}><Text style={T.labelMd}>{label} (facultatif)</Text><TextInput accessibilityLabel={`${label} : ${ligne.nom}`} value={valeur == null ? "" : String(valeur)} keyboardType={cle.startsWith("duree") ? "number-pad" : "default"} onChangeText={(v) => setConservation((avant) => ({ ...avant, [ligne.id]: { ...avant[ligne.id], [cle]: v } }))} style={{ fontSize: 16, padding: 10, borderWidth: 1, borderColor: C.outline, color: C.onSurface, borderRadius: 8 }} /></View>;
                        })}
                      </View> : null}
                      {ligne.fusion ? (
                        <Pressable
                          onPress={() =>
                            setFusionner((prev) => ({ ...prev, [ligne.id]: prev[ligne.id] === false }))
                          }
                          accessibilityRole="switch"
                          accessibilityState={{ checked: fusionner[ligne.id] !== false }}
                          accessibilityLabel={`Fusionner avec l'achat déjà coché pour ${ligne.nom}`}
                          style={[
                            st.piluleFusion,
                            fusionner[ligne.id] !== false
                              ? { backgroundColor: C.surfaceLow, borderColor: C.primary }
                              : { backgroundColor: "transparent", borderColor: C.outlineVariant },
                          ]}
                        >
                          <Text style={[T.labelMd, { color: fusionner[ligne.id] !== false ? C.primary : C.onSurfaceVariant }]}>
                            {fusionner[ligne.id] !== false
                              ? `Déjà coché il y a ${Math.max(1, Math.round(ligne.fusion.heures))} h · fusionner`
                              : `Déjà coché · créer un lot séparé`}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  <Pressable
                    onPress={() => cyclerZone(ligne.id)}
                    accessibilityLabel={`Zone : ${libelleZone(zone)}`}
                    style={st.piluleZone}
                  >
                    <Text style={[T.labelMd, { color: C.primary }]}>{libelleZone(zone)}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </FormulaireDefilant>

      {/* Barre de validation collante */}
      <KeyboardStickyView offset={{ opened: -50, closed: 0 }}><View style={st.pied}>
        <Text style={T.labelLg}>{incluses.length} articles · {incluses.filter((l) => l.fusion && fusionner[l.id] !== false).length} rapprochements</Text>
        <Text style={T.labelMd}>{incluses.reduce((total, l) => { if (l.fusion && fusionner[l.id] !== false) return total; const p = Number(brouillon(l).portions); const f = Number(brouillon(l).frigo); return total + (Number.isInteger(p) && p > 0 && Number.isInteger(f) && f >= 0 && f < p && (f > 0 || (zones[l.id] ?? l.zoneSuggeree) === "congelateur") ? p - f : 0); }, 0)} portions vers le congélateur</Text>
        {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
        <Pressable
          onPress={valider}
          disabled={envoi || valide || incluses.length === 0}
          style={[st.boutonValider, valide && { backgroundColor: C.success }, incluses.length === 0 && { opacity: 0.5 }]}
        >
          <HugeiconsIcon
            icon={valide ? CheckmarkCircle02Icon : PackageIcon}
            size={20}
            color={C.onPrimary}
            strokeWidth={1.8}
          />
          <Text style={[T.labelLg, { color: C.onPrimary }]}>
            {valide
              ? `${incluses.length} article${incluses.length > 1 ? "s" : ""} rangé${incluses.length > 1 ? "s" : ""} dans le stock`
              : `Tout ranger dans le stock (${incluses.length})`}
          </Text>
        </Pressable>
      </View></KeyboardStickyView>
    </View>
  );
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 110, gap: S.xl },
  conseil: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: S.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.carte,
    padding: S.lg,
  },
  ligneTitre: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.sm },
  titreListe: { fontFamily: F.semibold, fontSize: 14, lineHeight: 20, color: C.onSurfaceVariant },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  zoneGauche: { flexDirection: "row", alignItems: "center", gap: S.md, flex: 1 },
  case: {
    width: 24,
    height: 24,
    borderRadius: R.full,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  piluleZone: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  piluleFusion: {
    alignSelf: "flex-start",
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.full,
    borderWidth: 1,
    marginTop: S.xs,
  },
  pied: {
    backgroundColor: C.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
    paddingHorizontal: S.page,
    paddingVertical: S.md,
  },
  boutonValider: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: S.sm,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
});
