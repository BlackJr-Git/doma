import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";

import type { ListeCourse, StockActif, Zone } from "../db/types";
import type { ListerListeFond } from "../db/repositories/courses";
import { Chip, ChipAction } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";
import { heureCourte, libelleZone } from "../ui/format";

type Filtre = "supermarche" | "marche" | "fond";
type Magasin = "supermarche" | "marche";

interface Props {
  liste: ListeCourse[];
  coches: ListeCourse[];
  fond: ListerListeFond[];
  stock: StockActif[];
  onCocher: (item: ListeCourse, zoneLibre?: Zone) => Promise<void>;
  onDecocher: (item: ListeCourse) => Promise<void>;
  onAjouter: (libelle: string, magasin: Magasin) => Promise<void>;
  onAjouterFond: (nom: string, declencheur: "bas" | "epuise") => Promise<void>;
  onRetirerFond: (fondId: string) => Promise<void>;
  onBasculerDeclencheur: (fond: ListerListeFond) => Promise<void>;
}

const DECLENCHEURS: { cle: "bas" | "epuise"; label: string }[] = [
  { cle: "bas", label: "Quand il en reste peu" },
  { cle: "epuise", label: "Quand il n'y en a plus" },
];

export function CoursesScreen({
  liste,
  coches,
  fond,
  stock,
  onCocher,
  onDecocher,
  onAjouter,
  onAjouterFond,
  onRetirerFond,
  onBasculerDeclencheur,
}: Props) {
  const [filtre, setFiltre] = useState<Filtre>("supermarche");
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [libelleAjout, setLibelleAjout] = useState("");
  const [magasinAjout, setMagasinAjout] = useState<Magasin>("supermarche");
  const [zoneAChoisir, setZoneAChoisir] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const supermarche = liste.filter((l) => l.magasin !== "marche");
  const marche = liste.filter((l) => l.magasin === "marche");

  const restants = liste.length;

  const soumettreAjout = async () => {
    const libelle = libelleAjout.trim();
    if (!libelle || enCours) return;
    setEnCours(true);
    try {
      await onAjouter(libelle, magasinAjout);
      setLibelleAjout("");
      setAjoutOuvert(false);
      setFiltre(magasinAjout);
    } finally {
      setEnCours(false);
    }
  };

  const toucherArticle = (item: ListeCourse) => {
    if (item.produit_id) {
      void onCocher(item);
      return;
    }
    setZoneAChoisir((precedent) => (precedent === item.id ? null : item.id));
  };

  return (
    <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* En-tête */}
      <View style={{ gap: S.xs }}>
        <View style={st.ligneTitre}>
          <Text style={[T.display, { flex: 1 }]}>Liste de courses</Text>
          <Text style={T.monoSm}>{restants} restant{restants > 1 ? "s" : ""}</Text>
        </View>
        <Text style={T.bodyVariant}>
          Cochez en rayon : l'article entre automatiquement dans votre stock.
        </Text>
      </View>

      {/* Filtres par magasin */}
      <View style={st.chips}>
        <Chip
          label={`Supermarché (${supermarche.length})`}
          actif={filtre === "supermarche"}
          onPress={() => setFiltre("supermarche")}
        />
        <Chip label={`Marché (${marche.length})`} actif={filtre === "marche"} onPress={() => setFiltre("marche")} />
        <Chip label="Liste de fond" actif={filtre === "fond"} onPress={() => setFiltre("fond")} />
      </View>

      {filtre !== "fond" ? (
        <>
          <View style={{ flexDirection: "row", gap: S.sm, flexWrap: "wrap" }}>
            <ChipAction
              label="Ajouter un article"
              icone={Add01Icon}
              onPress={() => setAjoutOuvert((v) => !v)}
            />
          </View>

          {ajoutOuvert ? (
            <View style={st.formulaire}>
              <Text style={T.titleSm}>Ajouter à la liste</Text>
              <TextInput
                value={libelleAjout}
                onChangeText={setLibelleAjout}
                placeholder="Nom de l'article (ex. Pain, Papier alu…)"
                placeholderTextColor={C.onSurfaceVariant}
                style={st.champ}
                autoFocus
              />
              <View style={st.chips}>
                <Chip label="Supermarché" actif={magasinAjout === "supermarche"} onPress={() => setMagasinAjout("supermarche")} />
                <Chip label="Marché" actif={magasinAjout === "marche"} onPress={() => setMagasinAjout("marche")} />
              </View>
              <View style={{ flexDirection: "row", gap: S.sm }}>
                <Pressable
                  style={[st.boutonPrincipal, { flex: 1 }, enCours && { opacity: 0.6 }]}
                  onPress={() => void soumettreAjout()}
                >
                  <Text style={[T.labelLg, { color: C.onPrimary }]}>Ajouter</Text>
                </Pressable>
                <Pressable style={st.boutonSecondaire} onPress={() => setAjoutOuvert(false)}>
                  <Text style={T.labelLg}>Annuler</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <Panier
            items={filtre === "supermarche" ? supermarche : marche}
            onToucher={toucherArticle}
            zoneAChoisir={zoneAChoisir}
            onChoisirZone={(item, zone) => {
              setZoneAChoisir(null);
              void onCocher(item, zone);
            }}
            libelleVide={filtre === "supermarche" ? "Rien à acheter au supermarché." : "Rien à acheter au marché."}
          />

          {coches.length > 0 ? (
            <View style={{ gap: S.sm }}>
              <View style={st.ligneTitre}>
                <Text style={st.titreRayon}>Cochés au magasin</Text>
                <Text style={T.labelMd}>Annuler si erreur</Text>
              </View>
              <View style={st.liste}>
                {coches.map((item, index) => (
                  <View
                    key={item.id}
                    style={[st.ligneCoche, index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant }]}
                  >
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text style={T.titleSm}>{item.libelle}</Text>
                      <Text style={T.labelMd}>
                        Coché à {item.date_coche ? heureCourte(new Date(item.date_coche)) : "—"}
                        {item.ajoute_au_stock ? " · rangé dans le stock" : " · pas de produit associé"}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void onDecocher(item)}
                      accessibilityLabel={`Annuler le cochage de ${item.libelle}`}
                      style={({ pressed }) => [st.boutonLigne, pressed && { opacity: 0.8 }]}
                    >
                      <Text style={[T.labelMd, { color: C.primary }]}>Annuler</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      ) : (
        <ListeFond
          fond={fond}
          stock={stock}
          onAjouterFond={onAjouterFond}
          onRetirerFond={onRetirerFond}
          onBasculerDeclencheur={onBasculerDeclencheur}
        />
      )}
    </ScrollView>
  );
}

function Panier({
  items,
  onToucher,
  zoneAChoisir,
  onChoisirZone,
  libelleVide,
}: {
  items: ListeCourse[];
  onToucher: (item: ListeCourse) => void;
  zoneAChoisir: string | null;
  onChoisirZone: (item: ListeCourse, zone: Zone) => void;
  libelleVide: string;
}) {
  if (items.length === 0) {
    return (
      <View style={st.liste}>
        <Text style={[T.bodyVariant, { padding: S.lg }]}>{libelleVide}</Text>
      </View>
    );
  }

  const rayons = new Map<string, ListeCourse[]>();
  for (const item of items) {
    const cle = item.rayon ?? "Autres";
    if (!rayons.has(cle)) rayons.set(cle, []);
    rayons.get(cle)!.push(item);
  }

  return (
    <>
      {[...rayons.entries()].map(([rayon, articles]) => {
        const destination: Zone | null | undefined = articles.find((a) => a.zone_conseillee)?.zone_conseillee;
        return (
          <View key={rayon} style={{ gap: S.sm }}>
            <View style={st.ligneTitre}>
              <Text style={st.titreRayon}>{rayon}</Text>
              {destination ? <Text style={T.labelMd}>→ {libelleZone(destination)}</Text> : null}
            </View>
            <View style={st.liste}>
              {articles.map((item, index) => (
                <View
                  key={item.id}
                  style={[index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant }]}
                >
                  <Pressable
                    onPress={() => onToucher(item)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: false }}
                    accessibilityLabel={`Cocher ${item.libelle}`}
                    style={({ pressed }) => [st.ligne, pressed && { backgroundColor: C.surfaceLow }]}
                  >
                    <View style={st.case} />
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text style={T.titleSm}>
                        {item.libelle}
                        {item.quantite && item.quantite > 1 ? ` (x${item.quantite})` : ""}
                      </Text>
                      <Text style={T.labelMd}>{sousTitreArticle(item)}</Text>
                    </View>
                  </Pressable>
                  {zoneAChoisir === item.id ? (
                    <View style={st.choixZone}>
                      <Text style={T.labelMd}>Ranger dans quelle zone ?</Text>
                      <View style={st.chips}>
                        {(["frigo", "congelateur", "placard"] as Zone[]).map((zone) => (
                          <Chip key={zone} label={libelleZone(zone)} onPress={() => onChoisirZone(item, zone)} />
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

function ListeFond({
  fond,
  stock,
  onAjouterFond,
  onRetirerFond,
  onBasculerDeclencheur,
}: {
  fond: ListerListeFond[];
  stock: StockActif[];
  onAjouterFond: (nom: string, declencheur: "bas" | "epuise") => Promise<void>;
  onRetirerFond: (fondId: string) => Promise<void>;
  onBasculerDeclencheur: (fond: ListerListeFond) => Promise<void>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [declencheur, setDeclencheur] = useState<"bas" | "epuise">("bas");
  const [enCours, setEnCours] = useState(false);

  const niveauProduit = (produitId: string): "ok" | "bas" | "epuise" => {
    const lots = stock.filter((s) => s.produit_id === produitId);
    if (lots.some((l) => l.niveau === "ok")) return "ok";
    if (lots.some((l) => l.niveau === "bas")) return "bas";
    return "epuise";
  };

  const soumettre = async () => {
    const libelle = nom.trim();
    if (!libelle || enCours) return;
    setEnCours(true);
    try {
      await onAjouterFond(libelle, declencheur);
      setNom("");
      setOuvert(false);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <View style={{ gap: S.sm }}>
      <View style={st.ligneTitre}>
        <Text style={st.titreRayon}>Indispensables à toujours avoir</Text>
        <Text style={T.labelMd}>Auto-ajout</Text>
      </View>

      <View style={{ flexDirection: "row" }}>
        <ChipAction label="Ajouter un indispensable" icone={Add01Icon} onPress={() => setOuvert((v) => !v)} />
      </View>

      {ouvert ? (
        <View style={st.formulaire}>
          <Text style={T.titleSm}>Nouveau produit de fond</Text>
          <TextInput
            value={nom}
            onChangeText={setNom}
            placeholder="Nom du produit (ex. Lait, Pain, Café…)"
            placeholderTextColor={C.onSurfaceVariant}
            style={st.champ}
            autoFocus
          />
          <Text style={T.labelMd}>L'ajouter à la liste de courses :</Text>
          <View style={st.chips}>
            {DECLENCHEURS.map((d) => (
              <Chip
                key={d.cle}
                label={d.label}
                actif={declencheur === d.cle}
                onPress={() => setDeclencheur(d.cle)}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: S.sm }}>
            <Pressable
              style={[st.boutonPrincipal, { flex: 1 }, enCours && { opacity: 0.6 }]}
              onPress={() => void soumettre()}
            >
              <Text style={[T.labelLg, { color: C.onPrimary }]}>Ajouter à la liste de fond</Text>
            </Pressable>
            <Pressable style={st.boutonSecondaire} onPress={() => setOuvert(false)}>
              <Text style={T.labelLg}>Annuler</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={st.liste}>
        {fond.length === 0 ? (
          <Text style={[T.bodyVariant, { padding: S.lg }]}>
            Aucun produit dans la liste de fond. Ajoutez vos indispensables : dès qu'ils passent sous le
            déclencheur choisi, ils reviennent tout seuls dans la liste de courses.
          </Text>
        ) : (
          fond.map((f, index) => {
            const niveau = niveauProduit(f.produit_id);
            const statut = f.sur_liste ? "Sur la liste" : niveau === "ok" ? "En stock" : "À racheter";
            return (
              <View
                key={f.id}
                style={[
                  st.ligneFond,
                  index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant },
                ]}
              >
                <View style={{ flex: 1, gap: S.xs }}>
                  <Text style={T.body}>{f.nom}</Text>
                  <Pressable
                    onPress={() => void onBasculerDeclencheur(f)}
                    accessibilityLabel={`Déclencheur de ${f.nom}`}
                    style={st.piluleDeclencheur}
                  >
                    <Text style={[T.labelMd, { color: C.primary }]}>
                      {f.declencheur === "bas" ? "Quand il en reste peu" : "Quand il n'y en a plus"}
                    </Text>
                  </Pressable>
                </View>
                <View style={{ alignItems: "flex-end", gap: S.xs }}>
                  <Text style={[T.labelMd, { color: statut === "En stock" ? C.success : C.secondary }]}>{statut}</Text>
                  <Pressable
                    onPress={() => void onRetirerFond(f.id)}
                    accessibilityLabel={`Retirer ${f.nom} de la liste de fond`}
                    style={({ pressed }) => [st.boutonLigne, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={[T.labelMd, { color: C.onSurfaceVariant }]}>Retirer</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

function sousTitreArticle(item: ListeCourse): string {
  switch (item.raison) {
    case "epuise":
      return "Liste de fond · Plus rien";
    case "fond":
      return "Liste de fond";
    case "assistant":
      return "Ajouté par Doma";
    case "menu":
      return "Pour le menu";
    default:
      return "Ajouté à la main";
  }
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 96, gap: S.xl },
  ligneTitre: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  titreRayon: { fontFamily: F.semibold, fontSize: 14, lineHeight: 20, color: C.onSurfaceVariant },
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
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  ligneFond: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  ligneCoche: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  case: {
    width: 24,
    height: 24,
    borderRadius: R.full,
    borderWidth: 1.5,
    borderColor: C.outline,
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
  choixZone: {
    paddingHorizontal: S.lg,
    paddingBottom: S.md,
    gap: S.sm,
  },
  piluleDeclencheur: {
    alignSelf: "flex-start",
    paddingHorizontal: S.md,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  boutonLigne: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
});
