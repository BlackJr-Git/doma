import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { getDatabasePourFoyer } from "../db/client";
import type { Produit, RetourRepas, StockActif } from "../db/types";
import { lirePreferences, preferencesDefaut, type Preferences } from "../db/repositories/parametres";
import { lirePreferencesCuisine, preferencesCuisineDefaut, type PreferencesCuisine } from "../db/repositories/preferencesCuisine";
import { listerRetours } from "../db/repositories/finitionsMenus";
import { sauverRecette } from "../db/repositories/recettes";
import { normaliserNom } from "../db/repositories/produits";
import { lotsUrgents } from "../db/rules/priorites";
import { proposerRecettes, type PropositionRecetteIA } from "../features/ai/client";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";

interface ResumeRecette { id: string; titre: string; portions: number; preparationMin: number | null; cuissonMin: number | null; revision: number }

interface Props {
  foyerId: string;
  stock: StockActif[];
  catalogue: Produit[];
  recettes: ResumeRecette[];
  iaDisponible: boolean;
  signaler: (texte: string) => void;
  onChangement: () => Promise<void>;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function IdeesRecettesScreen({ foyerId, stock, catalogue, recettes, iaDisponible, signaler, onChangement }: Props) {
  const [preferences, setPreferences] = useState<Preferences>(preferencesDefaut);
  const [cuisine, setCuisine] = useState<PreferencesCuisine>(preferencesCuisineDefaut);
  const [retours, setRetours] = useState<RetourRepas[]>([]);
  const [pret, setPret] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [ajout, setAjout] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [propositions, setPropositions] = useState<PropositionRecetteIA[] | null>(null);
  const [ouvert, setOuvert] = useState<number | null>(null);

  useEffect(() => {
    let actif = true;
    void (async () => {
      const { db } = await getDatabasePourFoyer(foyerId);
      const [p, c, r] = await Promise.all([lirePreferences(db, foyerId), lirePreferencesCuisine(db, foyerId), listerRetours(db, foyerId)]);
      if (actif) {
        setPreferences(p);
        setCuisine(c);
        setRetours(r);
        setPret(true);
      }
    })().catch(() => {
      if (actif) {
        setPret(true);
        setErreur("Lecture de vos préférences impossible ; les idées utiliseront les réglages par défaut.");
      }
    });
    return () => {
      actif = false;
    };
  }, [foyerId]);

  const produitsAlimentaires = useMemo(() => catalogue.filter((p) => p.type === "alimentaire" && !p.deleted_at), [catalogue]);

  const contexte = useCallback((): Record<string, unknown> => {
    const maintenant = new Date();
    const urgents = lotsUrgents(stock, maintenant);
    const disponibles = stock
      .filter((s) => s.statut === "actif" && !s.deleted_at && s.type === "alimentaire" && s.niveau !== "epuise")
      .map((s) => s.nom);
    return {
      date: maintenant.toISOString().slice(0, 10),
      mois: MOIS[maintenant.getMonth()],
      localisation: preferences.localisation,
      devise: preferences.devise,
      equipements: cuisine.equipements,
      allergies: cuisine.allergies,
      exclusions: cuisine.exclusions,
      regime: cuisine.regime,
      portions: cuisine.portions,
      tempsSemaineMin: cuisine.tempsSemaineMin,
      plats_habituels: recettes.slice(0, 10).map((r) => r.titre),
      retours_recents: retours.slice(0, 10).map((r) => ({ plat: r.titre, avis: r.avis })),
      stock_urgent: urgents.slice(0, 10).map((u) => ({ nom: u.lot.nom, zone: u.lot.zone, jours_restants: u.joursRestants, urgence: u.libelle })),
      stock_disponible: [...new Set(disponibles)].slice(0, 40),
      produits_connus: produitsAlimentaires.slice(0, 100).map((p) => ({ id: p.id, nom: p.nom })),
    };
  }, [stock, cuisine, preferences, recettes, retours, produitsAlimentaires]);

  const demander = async () => {
    if (enCours || !iaDisponible) return;
    setEnCours(true);
    setErreur(null);
    try {
      const reponse = await proposerRecettes(contexte());
      setPropositions(reponse.propositions);
      setOuvert(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Les idées n’ont pas pu être générées. Réessayez.");
    } finally {
      setEnCours(false);
    }
  };

  const trouverProduit = (libelle: string, produitId: string | null | undefined): string | null => {
    if (produitId && produitsAlimentaires.some((p) => p.id === produitId)) return produitId;
    const mot = normaliserNom(libelle);
    if (!mot) return null;
    const exact = produitsAlimentaires.find((p) => normaliserNom(p.nom) === mot);
    if (exact) return exact.id;
    const proche = produitsAlimentaires.find((p) => normaliserNom(p.nom).includes(mot) || mot.includes(normaliserNom(p.nom)));
    return proche ? proche.id : null;
  };

  const ajouter = async (p: PropositionRecetteIA) => {
    if (ajout) return;
    setAjout(p.titre);
    setErreur(null);
    try {
      const { db } = await getDatabasePourFoyer(foyerId);
      const id = await sauverRecette(db, foyerId, {
        titre: p.titre,
        portions: p.portions,
        preparationMin: p.preparationMin,
        cuissonMin: p.cuissonMin,
        equipements: p.equipements,
        source: "ia",
        ingredients: p.ingredients.map((i) => ({
          libelle: i.libelle,
          produitId: trouverProduit(i.libelle, i.produitId),
          quantite: i.quantite ?? null,
          unite: i.unite ?? null,
          confiance: 0.9,
        })),
        etapes: p.etapes,
      });
      await onChangement();
      signaler(`Recette « ${p.titre} » ajoutée à votre répertoire. Vérifiez les quantités et les ingrédients.`);
      router.replace({ pathname: "/recette", params: { id } });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Ajout de la recette impossible. Réessayez.");
    } finally {
      setAjout(null);
    }
  };

  if (!pret) return <View style={{ padding: S.page }}><ActivityIndicator color={C.primary} /><Text style={T.bodyVariant}>Lecture de vos préférences…</Text></View>;

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Idées de plats" onRetour={() => router.navigate("/recettes")} />
      <FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg, paddingBottom: 60 }}>
        <Text style={T.bodyVariant}>
          Doma compose des plats simples à partir de votre stock (en priorité ce qui va périmer), de votre équipement ({cuisine.equipements.join(", ") || "aucun renseigné"}), de vos préférences et de vos plats habituels. Chaque idée reste une proposition : rien n’est ajouté sans votre accord.
        </Text>
        {!iaDisponible ? <Text style={[T.bodyVariant, { color: C.error }]}>Connectez-vous dans les paramètres pour demander des idées à l’IA. Votre répertoire et vos suggestions locales restent disponibles.</Text> : null}
        <MessageErreur texte={erreur} />
        <Bouton
          texte={enCours ? "Doma réfléchit…" : propositions ? "Proposer d’autres idées" : "Proposer 3 idées avec l’IA"}
          disabled={enCours || !iaDisponible}
          onPress={() => void demander()}
        />
        {enCours && propositions === null ? (
          <View style={{ gap: S.md }} accessibilityLabel="Génération des idées en cours">
            {[0, 1, 2].map((i) => (
              <View key={i} style={st.carte}>
                <View style={[st.squelette, { width: "70%", height: 20 }]} />
                <View style={[st.squelette, { width: "90%", height: 12 }]} />
                <View style={[st.squelette, { width: "50%", height: 12 }]} />
              </View>
            ))}
            <Text style={T.bodyVariant}>Doma compose vos idées à partir du stock et de vos préférences…</Text>
          </View>
        ) : null}
        {propositions?.map((p, index) => {
          const open = ouvert === index;
          const minutes = (p.preparationMin ?? 0) + (p.cuissonMin ?? 0);
          return (
            <View key={`${p.titre}-${index}`} style={st.carte}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: S.md }}>
                <View style={st.medaillonIdee}>
                  <Text style={st.numIdee}>{index + 1}</Text>
                </View>
                <View style={{ flex: 1, gap: S.xs }}>
                  <Text accessibilityRole="header" style={T.headline}>{p.titre}</Text>
                  <Text style={T.bodyVariant}>{p.description}</Text>
                </View>
              </View>
              <View style={st.meta}>
                <Text style={T.labelMd}>{p.portions} portion{p.portions > 1 ? "s" : ""}</Text>
                <Text style={T.labelMd}>·</Text>
                <Text style={T.labelMd}>{p.preparationMin === null && p.cuissonMin === null ? "temps à préciser" : `${minutes} min`}</Text>
                <Text style={T.labelMd}>·</Text>
                <Text style={T.labelMd}>{p.ingredients.length} ingrédient{p.ingredients.length > 1 ? "s" : ""}</Text>
                {p.equipements.length ? <><Text style={T.labelMd}>·</Text><Text style={T.labelMd}>{p.equipements[0]}{p.equipements.length > 1 ? ` +${p.equipements.length - 1}` : ""}</Text></> : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={open ? `Masquer la préparation de ${p.titre}` : `Voir la préparation de ${p.titre}`}
                onPress={() => setOuvert(open ? null : index)}
                style={st.detail}
              >
                <Text style={[T.labelLg, { color: C.primary }]}>{open ? "Masquer la préparation" : "Voir ingrédients et préparation"}</Text>
              </Pressable>
              {open ? (
                <>
                  <Text style={T.titleSm}>Ingrédients</Text>
                  {p.ingredients.map((i, n) => (
                    <Text key={n} style={T.bodyVariant}>• {i.libelle}{i.quantite != null ? ` : ${i.quantite}${i.unite ? ` ${i.unite}` : ""}` : i.unite ? ` (${i.unite})` : ""}</Text>
                  ))}
                  <Text style={T.titleSm}>Préparation</Text>
                  {p.etapes.map((e, n) => (
                    <Text key={n} style={T.bodyVariant}>{n + 1}. {e}</Text>
                  ))}
                </>
              ) : null}
              <Bouton
                texte={ajout === p.titre ? "Ajout…" : "Ajouter à mes recettes"}
                secondaire={open}
                disabled={ajout !== null}
                label={`Ajouter la recette ${p.titre} à mes recettes`}
                onPress={() => void ajouter(p)}
              />
            </View>
          );
        })}
        {propositions === null ? <Text style={T.bodyVariant}>Aucune idée pour l’instant. Touchez le bouton ci-dessus : vous pourrez relire chaque proposition avant de l’enregistrer.</Text> : null}
      </FormulaireDefilant>
    </View>
  );
}

const st = StyleSheet.create({
  carte: { gap: S.md, backgroundColor: C.surfaceLowest, borderRadius: R.carte, borderWidth: 1, borderColor: C.hairline, padding: S.lg, ...O.carte },
  medaillonIdee: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.primaryTint, alignItems: "center", justifyContent: "center" },
  numIdee: { fontFamily: F.display, fontSize: 19, lineHeight: 22, color: C.primary },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  detail: { minHeight: 44, justifyContent: "center" },
  squelette: { backgroundColor: C.surfaceContainer, borderRadius: R.sm },
});
