import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";

import type { Zone } from "../db/types";
import type { LigneTicket } from "../features/ticket/ticket";
import { EnteteRetour } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";
import { heureCourte, libelleZone } from "../ui/format";

export type { LigneTicket };

interface Props {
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

export function ValidationTicketScreen({ lignes, magasin = "supermarche", onRetour, onValider }: Props) {
  const [exclues, setExclues] = useState<string[]>([]);
  const [zones, setZones] = useState<Record<string, Zone>>(() =>
    Object.fromEntries(lignes.map((l) => [l.id, l.zoneSuggeree])),
  );
  const [fusionner, setFusionner] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(lignes.filter((l) => l.fusion).map((l) => [l.id, true])),
  );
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
      const idx = ORDRE_ZONES.indexOf(prev[id]);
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
          zoneSuggeree: zones[l.id] ?? l.zoneSuggeree,
          fusion: fusionner[l.id] === false ? null : (l.fusion ?? null),
        })),
      );
      setValide(true);
      setTimeout(onRetour, 1400);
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
      <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Ticket {magasin === "marche" ? "Marché" : "Supermarché"}</Text>
          <Text style={T.bodyVariant}>
            Aujourd'hui, {heureCourte()} · Touchez une zone pour la modifier avant de ranger.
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
            {lignes.map((ligne, index) => {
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
                  <Pressable
                    onPress={() => basculer(ligne.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: inclus }}
                    style={st.zoneGauche}
                  >
                    <View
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
                    </View>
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
                      {ligne.note ? <Text style={T.labelMd}>{ligne.note}</Text> : null}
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
                  </Pressable>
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
      </ScrollView>

      {/* Barre de validation collante */}
      <View style={st.pied}>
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
      </View>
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
    borderRadius: R.lg,
    padding: S.lg,
  },
  ligneTitre: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.sm },
  titreListe: { fontFamily: F.semibold, fontSize: 14, lineHeight: 20, color: C.onSurfaceVariant },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    overflow: "hidden",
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
    borderTopColor: C.outlineVariant,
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
