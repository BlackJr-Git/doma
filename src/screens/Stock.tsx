import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import ReceiptTextIcon from "@hugeicons/core-free-icons/ReceiptTextIcon";
import TipsIcon from "@hugeicons/core-free-icons/TipsIcon";

import type { Niveau, StockActif, Zone } from "../db/types";
import { Chip, ChipAction } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";
import { echeanceConsommation, joursAvant, libelleQuantite, libelleZone } from "../ui/format";

interface Props {
  stock: StockActif[];
  zoneInitiale?: Zone | null;
  onCycler: (item: StockActif) => void;
  onPhotoTicket: () => void;
  onAjouter: (nom: string, zone: Zone) => Promise<void>;
  onDicter: (texte: string) => Promise<string>;
}

const ZONES: { cle: Zone; label: string; sousTitre: string }[] = [
  { cle: "frigo", label: "Frigo", sousTitre: "Touchez le niveau pour ajuster" },
  { cle: "congelateur", label: "Congélateur", sousTitre: "Portions & surgelés" },
  { cle: "placard", label: "Placard", sousTitre: "Épicerie sèche" },
];

const NIVEAUX: Record<Niveau, { label: string; couleur: string; fond: string }> = {
  ok: { label: "J'en ai", couleur: C.success, fond: C.surfaceLow },
  bas: { label: "Il en reste peu", couleur: C.secondary, fond: C.surfaceLow },
  epuise: { label: "Plus rien", couleur: C.onSurfaceVariant, fond: C.surfaceContainer },
};

export function StockScreen({ stock, zoneInitiale, onCycler, onPhotoTicket, onAjouter, onDicter }: Props) {
  const [zone, setZone] = useState<Zone>(zoneInitiale ?? "frigo");
  const [info, setInfo] = useState<string | null>(null);
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [nomAjout, setNomAjout] = useState("");
  const [zoneAjout, setZoneAjout] = useState<Zone>("frigo");
  const [dicteeOuverte, setDicteeOuverte] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [dicteeEnCours, setDicteeEnCours] = useState(false);

  useEffect(() => {
    if (zoneInitiale) setZone(zoneInitiale);
  }, [zoneInitiale]);

  const compter = (z: Zone) => stock.filter((s) => s.zone === z).length;
  const items = stock.filter((s) => s.zone === zone);
  const zoneCourante = ZONES.find((z) => z.cle === zone)!;

  const soumettreDictee = async () => {
    const texte = phrase.trim();
    if (!texte || dicteeEnCours) return;
    setDicteeEnCours(true);
    try {
      const reponse = await onDicter(texte);
      setInfo(reponse);
      setPhrase("");
      setDicteeOuverte(false);
    } finally {
      setDicteeEnCours(false);
    }
  };

  const soumettreAjout = async () => {
    const nom = nomAjout.trim();
    if (!nom) return;
    await onAjouter(nom, zoneAjout);
    setNomAjout("");
    setAjoutOuvert(false);
    setZone(zoneAjout);
    setInfo(`${nom} ajouté au stock.`);
  };

  return (
    <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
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
              <Pressable style={[st.boutonPrincipal, { flex: 1 }]} onPress={soumettreAjout}>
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
              Sur mobile, la dictée vocale remplira ce champ. Ici, tapez ce que vous diriez.
            </Text>
            <TextInput
              value={phrase}
              onChangeText={setPhrase}
              placeholder="« J'ai acheté des tomates, des oignons et du poisson »"
              placeholderTextColor={C.onSurfaceVariant}
              style={st.champ}
              autoFocus
            />
            <View style={{ flexDirection: "row", gap: S.sm }}>
              <Pressable
                style={[st.boutonPrincipal, { flex: 1 }, dicteeEnCours && { opacity: 0.6 }]}
                onPress={() => void soumettreDictee()}
              >
                <Text style={[T.labelLg, { color: C.onPrimary }]}>
                  {dicteeEnCours ? "Interprétation…" : "Interpréter"}
                </Text>
              </Pressable>
              <Pressable style={st.boutonSecondaire} onPress={() => setDicteeOuverte(false)}>
                <Text style={T.labelLg}>Annuler</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {/* Filtre par zone */}
      <View style={st.chips}>
        {ZONES.map((z) => (
          <Chip
            key={z.cle}
            label={`${z.label} (${compter(z.cle)})`}
            actif={zone === z.cle}
            onPress={() => setZone(z.cle)}
          />
        ))}
      </View>

      {/* Astuce rangement */}
      <View style={st.astuce}>
        <HugeiconsIcon icon={TipsIcon} size={20} color={C.primary} strokeWidth={1.8} />
        <Text style={[T.bodyVariant, { flex: 1, color: C.onSurfaceVariant }]}>
          <Text style={[T.titleSm, { color: C.onSurface }]}>Astuce rangement : </Text>
          gardez la coriandre et le persil dans un verre d'eau au frigo pour qu'ils tiennent plus longtemps.
        </Text>
      </View>

      {/* Zone courante */}
      <View style={{ gap: S.md }}>
        <View style={st.ligneTitre}>
          <Text style={T.headline}>{zoneCourante.label}</Text>
          <Text style={T.labelMd}>{zoneCourante.sousTitre}</Text>
        </View>

        <View style={st.liste}>
          {items.length === 0 ? (
            <Text style={[T.bodyVariant, { padding: S.lg }]}>Aucun article dans cette zone.</Text>
          ) : (
            items.map((item, index) => {
              const niveau = NIVEAUX[item.niveau];
              return (
                <View
                  key={item.id}
                  style={[st.ligne, index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant }]}
                >
                  <View style={{ flex: 1, gap: S.xs }}>
                    <Text style={T.titleSm}>{item.nom}</Text>
                    <SousTitreStock item={item} />
                  </View>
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
    </ScrollView>
  );
}

function SousTitreStock({ item }: { item: StockActif }) {
  if (item.zone !== "congelateur" && item.date_peremption_estimee && joursAvant(item.date_peremption_estimee) <= 2) {
    return (
      <Text style={[T.labelMd, { color: C.secondary }]}>
        {echeanceConsommation(item.date_peremption_estimee)}
      </Text>
    );
  }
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
  info: {
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
  formulaire: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    padding: S.lg,
    gap: S.md,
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
    backgroundColor: C.surface,
  },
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
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    padding: S.md,
  },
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
  pastilleNiveau: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.full,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
});
