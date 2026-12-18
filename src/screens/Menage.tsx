import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { generationFoyer, getDatabasePourFoyer } from "../db/client";
import { atomique } from "../db/transaction";
import {
  ajouterMenagersAListe,
  ajouterTachesCourantes,
  creerTache,
  ecrireModeMenage,
  listerHistorique,
  listerProduitsMenagers,
  listerTaches,
  lireModeMenage,
  marquerFaite,
  produitsMenagersManquants,
  reporterTache,
  supprimerTache,
  type LotMenager,
  type MenagerManquant,
} from "../db/repositories/menage";
import {
  TACHES_COURANTES,
  contexteDepuisStock,
  estReportee,
  prioriteMenage,
  proposerSeance,
  type ModeMenage,
} from "../db/rules/menage";
import type { MenageHistorique, Produit, StockActif, TacheMenage } from "../db/types";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip } from "../ui/composants";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { C, R, S, T } from "../ui/theme";

interface Props {
  foyerId: string;
  stock: StockActif[];
  catalogue: Produit[];
  onChangement: () => Promise<void>;
}

const PIECES = ["Cuisine", "Salle de bain", "Chambre", "Salon", "Maison", "Appareils"];

interface Donnees {
  taches: TacheMenage[];
  mode: ModeMenage;
  lots: LotMenager[];
  manquants: MenagerManquant[];
  historique: MenageHistorique[];
}

export function MenageScreen({ foyerId, stock, catalogue, onChangement }: Props) {
  const [donnees, setDonnees] = useState<Donnees>({ taches: [], mode: "normal", lots: [], manquants: [], historique: [] });
  const [maintenant, setMaintenant] = useState(() => new Date());
  const [pret, setPret] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const [nom, setNom] = useState("");
  const [piece, setPiece] = useState("Cuisine");
  const [frequence, setFrequence] = useState("7");
  const [duree, setDuree] = useState("15");
  const [essentielle, setEssentielle] = useState(false);
  const [produitId, setProduitId] = useState<string | null>(null);
  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  const [courantesOuvertes, setCourantesOuvertes] = useState(false);

  const charger = useCallback(async () => {
    const generation = generationFoyer;
    const { db } = await getDatabasePourFoyer(foyerId);
    const resultat = await atomique(db, async (tx) => {
      const [taches, mode, lots, manquants, historique] = await Promise.all([
        listerTaches(tx, foyerId),
        lireModeMenage(tx, foyerId),
        listerProduitsMenagers(tx, foyerId),
        produitsMenagersManquants(tx, foyerId),
        listerHistorique(tx, foyerId, undefined, 5),
      ]);
      return { taches, mode, lots, manquants, historique };
    });
    if (generation === generationFoyer) {
      setDonnees(resultat);
      setMaintenant(new Date());
      setPret(true);
      setErreur(null);
    }
  }, [foyerId]);

  useEffect(() => {
    let actif = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger().catch(() => {
      if (actif) setErreur("Lecture du ménage impossible. Vos données sont conservées ; réessayez.");
    });
    return () => {
      actif = false;
    };
  }, [charger]);

  const contexte = useMemo(() => contexteDepuisStock(stock), [stock]);
  const seance = useMemo(() => proposerSeance(donnees.taches, maintenant, donnees.mode, contexte), [donnees.taches, donnees.mode, maintenant, contexte]);
  const classees = useMemo(
    () => donnees.taches.map((t) => ({ t, p: prioriteMenage(t, maintenant) })).sort((a, b) => b.p.score - a.p.score || a.t.duree_min - b.t.duree_min || a.t.nom.localeCompare(b.t.nom)),
    [donnees.taches, maintenant],
  );
  const menagers = useMemo(() => catalogue.filter((p) => p.type === "menager" && !p.deleted_at), [catalogue]);
  const nomDuProduit = (id: string | null) => (id ? catalogue.find((p) => p.id === id)?.nom ?? "Produit retiré" : null);
  const dejaPresentes = useMemo(() => new Set(donnees.taches.map((t) => `${t.piece}|${t.nom}`)), [donnees.taches]);

  const executer = async (action: (db: Awaited<ReturnType<typeof getDatabasePourFoyer>>["db"]) => Promise<string | null>) => {
    if (occupe) return;
    setOccupe(true);
    setErreur(null);
    setMessage(null);
    try {
      const { db } = await getDatabasePourFoyer(foyerId);
      const texte = await action(db);
      await charger();
      await onChangement();
      if (texte) setMessage(texte);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Action impossible. Réessayez.");
    } finally {
      setOccupe(false);
    }
  };

  const fait = (t: TacheMenage) =>
    void executer(async (db) => {
      const r = await marquerFaite(db, foyerId, t.id);
      return r.frequenceAjustee !== null ? `« ${t.nom} » faite. Fréquence ajustée à ${r.frequenceAjustee} j selon vos réalisations.` : `« ${t.nom} » faite.`;
    });

  const reporter = (t: TacheMenage) => void executer(async (db) => { await reporterTache(db, foyerId, t.id, 1); return `« ${t.nom} » reportée à demain.`; });

  const supprimer = (t: TacheMenage) => void executer(async (db) => { await supprimerTache(db, foyerId, t.id, t.revision); return `« ${t.nom} » retirée.`; });

  const basculerMode = (mode: ModeMenage) =>
    void executer(async (db) => {
      await ecrireModeMenage(db, foyerId, mode);
      return mode === "minimum" ? "Mode minimum activé pour les semaines chargées." : "Mode normal rétabli.";
    });

  const ajouter = () => {
    const f = Number(frequence);
    const d = Number(duree);
    if (!nom.trim()) {
      setErreur("Indiquez le nom de la tâche.");
      return;
    }
    if (!Number.isInteger(f) || f < 1 || f > 180) {
      setErreur("Fréquence : un nombre entier de jours entre 1 et 180.");
      return;
    }
    if (!Number.isInteger(d) || d < 1 || d > 240) {
      setErreur("Durée : un nombre entier de minutes entre 1 et 240.");
      return;
    }
    void executer(async (db) => {
      await creerTache(db, foyerId, { nom: nom.trim(), piece: piece.trim() || "Maison", frequenceJours: f, dureeMin: d, essentielle, produitId });
      setNom("");
      setEssentielle(false);
      setProduitId(null);
      setFormulaireOuvert(false);
      return "Tâche ajoutée au ménage.";
    });
  };

  const ajouterCourante = (c: (typeof TACHES_COURANTES)[number]) =>
    void executer(async (db) => {
      const n = await ajouterTachesCourantes(db, foyerId, [c.nom]);
      return n ? `« ${c.nom} » ajoutée.` : `« ${c.nom} » est déjà dans votre ménage.`;
    });

  const ajouterMenagers = () => void executer(async (db) => {
    const n = await ajouterMenagersAListe(db, foyerId);
    return n ? `${n} produit${n > 1 ? "s" : ""} ménager${n > 1 ? "s" : ""} ajouté${n > 1 ? "s" : ""} à la liste de courses.` : "Les produits ménagers manquants sont déjà sur la liste.";
  });

  if (!pret) return <View style={{ padding: S.page, gap: S.sm }}><ActivityIndicator color={C.primary} /><Text style={T.bodyVariant}>Lecture du ménage…</Text></View>;

  const libelleSeance = seance.weekEnd ? "Ce week-end" : "Ce soir";
  const lotsParProduit = new Map<string, LotMenager[]>();
  for (const l of donnees.lots) {
    const groupe = lotsParProduit.get(l.produit_id) ?? [];
    groupe.push(l);
    lotsParProduit.set(l.produit_id, groupe);
  }
  const pireNiveau = (lots: LotMenager[]) => (lots.some((l) => l.niveau === "ok") ? "ok" : lots.some((l) => l.niveau === "bas") ? "bas" : "epuise") as "ok" | "bas" | "epuise";

  return (
    <FormulaireDefilant contentContainerStyle={st.page}>
      <Text accessibilityRole="header" style={T.display}>Ménage</Text>
      <Text style={T.bodyVariant}>Des gestes courts en semaine, une séance plus longue le week-end. Si vous sautez une tâche, elle glisse simplement.</Text>

      <View style={st.chips}>
        <Chip label="Normal" actif={donnees.mode === "normal"} onPress={() => (donnees.mode !== "normal" ? basculerMode("normal") : undefined)} />
        <Chip label="Semaine chargée (minimum)" actif={donnees.mode === "minimum"} onPress={() => (donnees.mode !== "minimum" ? basculerMode("minimum") : undefined)} />
      </View>

      {contexte.frigoPresqueVide || contexte.congelateurBas ? (
        <View style={st.encart}>
          <Text style={T.titleSm}>Liens avec le stock</Text>
          {contexte.frigoPresqueVide ? <Text style={T.bodyVariant}>Le frigo est presque vide : c’est le bon moment pour le nettoyer avant les courses.</Text> : null}
          {contexte.congelateurBas ? <Text style={T.bodyVariant}>Le congélateur est peu rempli : une séance de dégivrage est plus simple maintenant.</Text> : null}
        </View>
      ) : null}

      <MessageErreur texte={erreur} />
      {message ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.success }]}>{message}</Text> : null}

      <View style={st.section}>
        <Text accessibilityRole="header" style={T.headline}>{libelleSeance} · {seance.minutes} min</Text>
        <Text style={T.bodyVariant}>{seance.mode === "minimum" ? "Mode minimum : l’essentiel seulement." : seance.weekEnd ? "Séance du week-end : jusqu’à une heure, en plusieurs tâches." : "Micro-tâches de 5 à 15 minutes, sans dépasser un quart d’heure."}</Text>
        {seance.taches.length ? seance.taches.map((t) => {
          const p = prioriteMenage(t, maintenant);
          return (
            <View key={t.id} style={st.ligne}>
              <Text style={T.titleMd}>{t.nom}</Text>
              <Text style={T.bodyVariant}>{t.piece} · {t.duree_min} min · {p.libelle}{t.essentielle ? " · essentielle" : ""}</Text>
              <View style={st.actions}>
                <View style={st.flex}><Bouton texte={occupe ? "…" : "Fait"} disabled={occupe} onPress={() => fait(t)} label={`Marquer faite : ${t.nom}`} /></View>
                <View style={st.flex}><Bouton texte="Reporter à demain" secondaire disabled={occupe} onPress={() => reporter(t)} /></View>
              </View>
            </View>
          );
        }) : (
          <Text style={T.bodyVariant}>
            {donnees.taches.length
              ? "Rien à faire en priorité sur ce créneau. Tout peut attendre tranquillement."
              : "Votre liste de ménage est vide. Ajoutez vos tâches ou partez des tâches courantes."}
          </Text>
        )}
      </View>

      <View style={st.actions}>
        <View style={st.flex}><Bouton texte={formulaireOuvert ? "Fermer le formulaire" : "Ajouter une tâche"} secondaire disabled={occupe} onPress={() => setFormulaireOuvert((v) => !v)} /></View>
        <View style={st.flex}><Bouton texte={courantesOuvertes ? "Masquer les tâches courantes" : "Tâches courantes"} secondaire disabled={occupe} onPress={() => setCourantesOuvertes((v) => !v)} /></View>
      </View>

      {formulaireOuvert ? (
        <View style={st.section}>
          <Text accessibilityRole="header" style={T.headline}>Nouvelle tâche</Text>
          <Champ label="Nom de la tâche" value={nom} onChangeText={setNom} maxLength={100} editable={!occupe} />
          <Champ label="Pièce" value={piece} onChangeText={setPiece} maxLength={60} editable={!occupe} />
          <View style={st.chips}>{PIECES.map((p) => <Chip key={p} label={p} actif={piece === p} onPress={() => setPiece(p)} />)}</View>
          <Champ label="Fréquence souhaitée (jours)" value={frequence} onChangeText={setFrequence} keyboardType="number-pad" editable={!occupe} />
          <Champ label="Durée estimée (minutes)" value={duree} onChangeText={setDuree} keyboardType="number-pad" editable={!occupe} />
          <View style={st.chips}>
            <Chip label="Essentielle (mode minimum)" actif={essentielle} onPress={() => setEssentielle((v) => !v)} />
            {produitId ? <Chip label={`Produit : ${nomDuProduit(produitId)}`} actif onPress={() => setProduitId(null)} /> : null}
          </View>
          {menagers.length ? (
            <>
              <Text style={T.labelMd}>Produit ménager associé (facultatif)</Text>
              <View style={st.chips}>{menagers.map((p) => <Chip key={p.id} label={p.nom} actif={produitId === p.id} onPress={() => setProduitId(produitId === p.id ? null : p.id)} />)}</View>
            </>
          ) : null}
          <Bouton texte={occupe ? "Enregistrement…" : "Enregistrer la tâche"} disabled={occupe} onPress={ajouter} />
        </View>
      ) : null}

      {courantesOuvertes ? (
        <View style={st.section}>
          <Text accessibilityRole="header" style={T.headline}>Tâches courantes</Text>
          <Text style={T.bodyVariant}>Ajoutez seulement celles qui vous concernent, avec leur fréquence de départ. Elle s’ajustera ensuite selon votre rythme réel.</Text>
          {TACHES_COURANTES.map((c) => {
            const present = dejaPresentes.has(`${c.piece}|${c.nom}`);
            return (
              <View key={`${c.piece}|${c.nom}`} style={st.ligne}>
                <Text style={T.titleSm}>{c.nom}</Text>
                <Text style={T.bodyVariant}>{c.piece} · {c.frequenceJours} j · {c.dureeMin} min{c.essentielle ? " · essentielle" : ""}</Text>
                <Bouton texte={present ? "Déjà dans votre ménage" : "Ajouter"} secondaire disabled={occupe || present} onPress={() => ajouterCourante(c)} label={`Ajouter la tâche courante ${c.nom}`} />
              </View>
            );
          })}
        </View>
      ) : null}

      {classees.length ? (
        <View style={st.section}>
          <Text accessibilityRole="header" style={T.headline}>Toutes les tâches</Text>
          <Text style={T.bodyVariant}>Classées par priorité selon le retard. Reportée = mise de côté pour aujourd’hui, sans reproche.</Text>
          {classees.map(({ t, p }) => (
            <View key={t.id} style={st.ligne}>
              <Text style={T.titleMd}>{t.nom}</Text>
              <Text style={T.bodyVariant}>{t.piece} · {t.duree_min} min · tous les {t.frequence_jours} j · {p.libelle}{t.reportee_jusqua && estReportee(t, maintenant) ? " (aujourd’hui)" : ""}</Text>
              <Text style={T.labelMd}>{t.dernier_fait_le ? `Dernière fois : ${new Date(t.dernier_fait_le).toLocaleDateString("fr-FR")}` : "Jamais faite depuis l’ajout"}{nomDuProduit(t.produit_id) ? ` · produit : ${nomDuProduit(t.produit_id)}` : ""}</Text>
              <View style={st.actions}>
                <View style={st.flex}><Bouton texte="Fait" secondaire disabled={occupe} onPress={() => fait(t)} label={`Marquer faite : ${t.nom}`} /></View>
                <View style={st.flex}><Bouton texte="Reporter" secondaire disabled={occupe || estReportee(t, maintenant)} onPress={() => reporter(t)} /></View>
                <View style={st.flex}><Bouton texte="Retirer" secondaire disabled={occupe} onPress={() => supprimer(t)} label={`Retirer la tâche ${t.nom}`} /></View>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={st.section}>
        <Text accessibilityRole="header" style={T.headline}>Produits ménagers</Text>
        <Text style={T.bodyVariant}>Suivis dans votre stock (type ménager). Quand leur niveau est bas ou épuisé, ils rejoignent la liste de courses.</Text>
        {lotsParProduit.size ? Array.from(lotsParProduit.entries()).map(([id, lots]) => {
          const niveau = pireNiveau(lots);
          const manquant = donnees.manquants.find((m) => m.produit_id === id);
          return (
            <View key={id} style={st.ligne}>
              <Text style={T.titleMd}>{lots[0].nom}</Text>
              <Text style={T.bodyVariant}>Niveau : {niveau === "ok" ? "OK" : niveau === "bas" ? "Il en reste un peu" : "Plus rien"}{lots[0].quantite != null ? ` · ${lots[0].quantite}${lots[0].unite ? ` ${lots[0].unite}` : ""}` : ""}{manquant?.sur_liste ? " · déjà sur la liste" : ""}</Text>
            </View>
          );
        }) : <Text style={T.bodyVariant}>Aucun produit ménager dans le stock pour l’instant. Ajoutez-en via le stock (type « ménager »).</Text>}
        {donnees.manquants.length ? (
          <Bouton texte={occupe ? "Ajout…" : `Ajouter les produits ménagers manquants (${donnees.manquants.length}) à la liste`} disabled={occupe} onPress={ajouterMenagers} />
        ) : null}
      </View>

      {donnees.historique.length ? (
        <View style={st.section}>
          <Text accessibilityRole="header" style={T.headline}>Dernières réalisations</Text>
          {donnees.historique.map((h) => (
            <Text key={h.id} style={T.bodyVariant}>{new Date(h.fait_le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · {donnees.taches.find((t) => t.id === h.tache_id)?.nom ?? "Tâche retirée"}</Text>
          ))}
        </View>
      ) : null}
    </FormulaireDefilant>
  );
}

const st = StyleSheet.create({
  page: { padding: S.page, gap: S.lg, paddingBottom: S.section },
  section: { gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  flex: { flex: 1, minWidth: 110 },
  ligne: { gap: S.xs, paddingVertical: S.md, borderBottomWidth: 1, borderBottomColor: C.outlineVariant },
  encart: { backgroundColor: C.primaryTint, borderWidth: 1, borderColor: C.zoneFrigoBord, borderRadius: R.md, padding: S.md, gap: S.xs },
});
