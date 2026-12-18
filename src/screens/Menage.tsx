import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import CheckListIcon from "@hugeicons/core-free-icons/CheckListIcon";
import CleaningBucketIcon from "@hugeicons/core-free-icons/CleaningBucketIcon";
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import TaskAdd01Icon from "@hugeicons/core-free-icons/TaskAdd01Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";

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
import { Chip, ChipAction } from "../ui/composants";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";

interface Props {
  foyerId: string;
  stock: StockActif[];
  catalogue: Produit[];
  onChangement: () => Promise<void>;
}

const PIECES = ["Cuisine", "Salle de bain", "Chambre", "Salon", "Maison", "Appareils"];

const MODES: { cle: ModeMenage; label: string; aide: string }[] = [
  { cle: "normal", label: "Normal", aide: "Rythme habituel" },
  { cle: "minimum", label: "Semaine chargée", aide: "L’essentiel seulement" },
];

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
  const lotsEntries = Array.from(lotsParProduit.entries());

  return (
    <FormulaireDefilant contentContainerStyle={st.page}>
      {/* En-tête */}
      <View style={{ gap: S.sm }}>
        <View style={st.entete}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: S.md, flex: 1 }}>
            <View style={st.medaillonTitre}>
              <HugeiconsIcon icon={CleaningBucketIcon} size={22} color={C.primary} strokeWidth={1.9} />
            </View>
            <Text accessibilityRole="header" style={[T.display, { flex: 1 }]}>Ménage</Text>
          </View>
          <View style={st.pastilleNb}>
            <Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>
              {donnees.taches.length} tâche{donnees.taches.length > 1 ? "s" : ""}
            </Text>
          </View>
        </View>
        <Text style={T.bodyVariant}>Des gestes courts en semaine, une séance plus longue le week-end. Si vous sautez une tâche, elle glisse simplement.</Text>
      </View>

      {/* Mode : Normal / Semaine chargée */}
      <View style={st.segmente} accessibilityRole="tablist">
        {MODES.map((m) => {
          const actif = donnees.mode === m.cle;
          return (
            <Pressable
              key={m.cle}
              accessibilityRole="tab"
              accessibilityState={{ selected: actif }}
              accessibilityLabel={`Mode ${m.label}${actif ? ", actif" : ""}`}
              onPress={() => (actif ? undefined : basculerMode(m.cle))}
              style={[st.segment, actif && st.segmentActif]}
            >
              <Text style={[T.labelLg, { color: actif ? C.onPrimary : C.onSurface }]}>{m.label}</Text>
              <Text style={[T.labelMd, { color: actif ? C.primaryTint : C.onSurfaceVariant }]}>{m.aide}</Text>
            </Pressable>
          );
        })}
      </View>

      {contexte.frigoPresqueVide || contexte.congelateurBas ? (
        <View style={st.encart}>
          <View style={st.medaillonEncart}>
            <HugeiconsIcon icon={FridgeIcon} size={18} color={C.primary} strokeWidth={1.9} />
          </View>
          <View style={{ flex: 1, gap: S.xs }}>
            <Text style={[T.titleSm, { color: C.primary }]}>Liens avec le stock</Text>
            {contexte.frigoPresqueVide ? <Text style={T.bodyVariant}>Le frigo est presque vide : c’est le bon moment pour le nettoyer avant les courses.</Text> : null}
            {contexte.congelateurBas ? <Text style={T.bodyVariant}>Le congélateur est peu rempli : une séance de dégivrage est plus simple maintenant.</Text> : null}
          </View>
        </View>
      ) : null}

      <MessageErreur texte={erreur} />
      {message ? (
        <View style={st.feedback} accessibilityLiveRegion="polite">
          <HugeiconsIcon icon={Tick02Icon} size={18} color={C.success} strokeWidth={2} />
          <Text style={[T.labelLg, { color: C.success, flex: 1 }]}>{message}</Text>
        </View>
      ) : null}

      {/* Séance proposée */}
      <View style={{ gap: S.md }}>
        <View style={st.heroSeance}>
          <View pointerEvents="none" style={st.filigraneHero}>
            <HugeiconsIcon icon={CleaningBucketIcon} size={140} color={C.onPrimary} strokeWidth={1} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm, flexWrap: "wrap" }}>
            <View style={st.pastilleHero}>
              <Text style={[T.labelMd, { color: C.onPrimary, fontFamily: F.semibold }]}>
                {seance.weekEnd ? "Séance du week-end" : "Séance du soir"}
              </Text>
            </View>
            <Text style={[T.labelMd, { color: C.primaryTint, fontFamily: F.semibold }]}>
              {seance.mode === "minimum" ? "Mode minimum" : `${seance.taches.length} tâche${seance.taches.length > 1 ? "s" : ""}`}
            </Text>
          </View>
          <Text style={st.heroTitre}>{libelleSeance} · {seance.minutes} min</Text>
          <Text style={[T.bodyVariant, { color: C.primaryTint }]}>
            {seance.mode === "minimum"
              ? "Mode minimum : l’essentiel seulement."
              : seance.weekEnd
                ? "Séance du week-end : jusqu’à une heure, en plusieurs tâches."
                : "Micro-tâches de 5 à 15 minutes, sans dépasser un quart d’heure."}
          </Text>
        </View>

        {seance.taches.length ? seance.taches.map((t) => {
          const p = prioriteMenage(t, maintenant);
          return (
            <View key={t.id} style={st.carteTache}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: S.md }}>
                <View style={st.medaillonPiece}>
                  <Text style={st.lettrePiece}>{t.piece.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, gap: S.xs }}>
                  <Text style={T.titleMd}>{t.nom}</Text>
                  <View style={st.metaLigne}>
                    <View style={st.tagMeta}>
                      <Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>{t.piece}</Text>
                    </View>
                    <View style={[st.tagMeta, { backgroundColor: C.secondaryTint, borderColor: C.zonePlacardBord }]}>
                      <HugeiconsIcon icon={Clock01Icon} size={12} color={C.secondary} strokeWidth={2} />
                      <Text style={[T.labelMd, { color: C.secondary, fontFamily: F.semibold }]}>{t.duree_min} min</Text>
                    </View>
                    {t.essentielle ? (
                      <View style={[st.tagMeta, { backgroundColor: C.successTint, borderColor: "#C6E2CF" }]}>
                        <Text style={[T.labelMd, { color: C.success, fontFamily: F.semibold }]}>Essentielle</Text>
                      </View>
                    ) : null}
                    <View style={st.tagMeta}>
                      <Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>{p.libelle}</Text>
                    </View>
                  </View>
                </View>
              </View>
              <View style={st.actions}>
                <View style={st.flex}>
                  <Bouton texte={occupe ? "…" : "Fait"} icone={Tick02Icon} disabled={occupe} onPress={() => fait(t)} label={`Marquer faite : ${t.nom}`} />
                </View>
                <View style={st.flex}>
                  <Bouton texte="Reporter à demain" secondaire disabled={occupe} onPress={() => reporter(t)} />
                </View>
              </View>
            </View>
          );
        }) : (
          <View style={st.vide}>
            <View style={[st.medaillonVide, { backgroundColor: C.successTint }]}>
              <HugeiconsIcon icon={SparklesIcon} size={22} color={C.success} strokeWidth={1.9} />
            </View>
            <Text style={[T.bodyVariant, { textAlign: "center" }]}>
              {donnees.taches.length
                ? "Rien à faire en priorité sur ce créneau. Tout peut attendre tranquillement."
                : "Votre liste de ménage est vide. Ajoutez vos tâches ou partez des tâches courantes."}
            </Text>
          </View>
        )}
      </View>

      {/* Actions */}
      <View style={st.chips}>
        <ChipAction
          label={formulaireOuvert ? "Fermer le formulaire" : "Ajouter une tâche"}
          icone={formulaireOuvert ? Cancel01Icon : TaskAdd01Icon}
          prioritaire={!formulaireOuvert}
          onPress={() => setFormulaireOuvert((v) => !v)}
        />
        <ChipAction
          label={courantesOuvertes ? "Masquer les tâches courantes" : "Tâches courantes"}
          icone={CheckListIcon}
          onPress={() => setCourantesOuvertes((v) => !v)}
        />
      </View>

      {formulaireOuvert ? (
        <View style={st.carteFormulaire}>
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
          <Bouton texte={occupe ? "Enregistrement…" : "Enregistrer la tâche"} icone={Tick02Icon} disabled={occupe} onPress={ajouter} />
        </View>
      ) : null}

      {courantesOuvertes ? (
        <View style={{ gap: S.md }}>
          <View style={{ gap: S.xs }}>
            <Text accessibilityRole="header" style={T.headline}>Tâches courantes</Text>
            <Text style={T.bodyVariant}>Ajoutez seulement celles qui vous concernent, avec leur fréquence de départ. Elle s’ajustera ensuite selon votre rythme réel.</Text>
          </View>
          <View style={st.liste}>
            {TACHES_COURANTES.map((c, index) => {
              const present = dejaPresentes.has(`${c.piece}|${c.nom}`);
              return (
                <View key={`${c.piece}|${c.nom}`} style={[st.ligneListe, index > 0 && st.separateur]}>
                  <View style={[st.medaillonPiece, { backgroundColor: C.surfaceLow }]}>
                    <Text style={[st.lettrePiece, { color: C.onSurfaceVariant }]}>{c.piece.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={T.titleSm}>{c.nom}</Text>
                    <Text style={T.labelMd}>{c.piece} · {c.frequenceJours} j · {c.dureeMin} min{c.essentielle ? " · essentielle" : ""}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ajouter la tâche courante ${c.nom}`}
                    disabled={occupe || present}
                    onPress={() => ajouterCourante(c)}
                    style={({ pressed }) => [st.boutonCompact, present && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[T.labelMd, { color: C.primary, fontFamily: F.semibold }]}>{present ? "Ajoutée" : "Ajouter"}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {classees.length ? (
        <View style={{ gap: S.md }}>
          <View style={{ gap: S.xs }}>
            <View style={st.enteteSection}>
              <Text accessibilityRole="header" style={T.headline}>Toutes les tâches</Text>
              <View style={st.pastilleNb}><Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>{classees.length}</Text></View>
            </View>
            <Text style={T.bodyVariant}>Classées par priorité selon le retard. Reportée = mise de côté pour aujourd’hui, sans reproche.</Text>
          </View>
          <View style={st.liste}>
            {classees.map(({ t, p }, index) => (
              <View key={t.id} style={[st.ligneListeColonne, index > 0 && st.separateur]}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: S.md }}>
                  <View style={[st.medaillonPiece, { backgroundColor: C.surfaceLow }]}>
                    <Text style={[st.lettrePiece, { color: C.onSurfaceVariant }]}>{t.piece.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1, gap: S.xs }}>
                    <Text style={T.titleMd}>{t.nom}</Text>
                    <Text style={T.labelMd}>
                      {t.piece} · {t.duree_min} min · tous les {t.frequence_jours} j · {p.libelle}
                      {t.reportee_jusqua && estReportee(t, maintenant) ? " (aujourd’hui)" : ""}
                    </Text>
                    <Text style={T.labelMd}>
                      {t.dernier_fait_le ? `Dernière fois : ${new Date(t.dernier_fait_le).toLocaleDateString("fr-FR")}` : "Jamais faite depuis l’ajout"}
                      {nomDuProduit(t.produit_id) ? ` · produit : ${nomDuProduit(t.produit_id)}` : ""}
                    </Text>
                  </View>
                </View>
                <View style={st.actionsCompactes}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Marquer faite : ${t.nom}`} disabled={occupe} onPress={() => fait(t)} style={({ pressed }) => [st.boutonCompact, st.boutonCompactPrimaire, pressed && { opacity: 0.8 }]}>
                    <Text style={[T.labelMd, { color: C.onPrimary, fontFamily: F.semibold }]}>Fait</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Reporter : ${t.nom}`} disabled={occupe || estReportee(t, maintenant)} onPress={() => reporter(t)} style={({ pressed }) => [st.boutonCompact, (occupe || estReportee(t, maintenant)) && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}>
                    <Text style={[T.labelMd, { color: C.primary, fontFamily: F.semibold }]}>Reporter</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Retirer la tâche ${t.nom}`} disabled={occupe} onPress={() => supprimer(t)} style={({ pressed }) => [st.boutonCompact, pressed && { opacity: 0.7 }]}>
                    <Text style={[T.labelMd, { color: C.error, fontFamily: F.semibold }]}>Retirer</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: S.md }}>
        <View style={{ gap: S.xs }}>
          <Text accessibilityRole="header" style={T.headline}>Produits ménagers</Text>
          <Text style={T.bodyVariant}>Suivis dans votre stock (type ménager). Quand leur niveau est bas ou épuisé, ils rejoignent la liste de courses.</Text>
        </View>
        <View style={st.liste}>
          {lotsEntries.length ? lotsEntries.map(([id, lots], index) => {
            const niveau = pireNiveau(lots);
            const manquant = donnees.manquants.find((m) => m.produit_id === id);
            const teinte = niveau === "ok"
              ? { fond: C.successTint, encre: C.success }
              : niveau === "bas"
                ? { fond: C.secondaryTint, encre: C.secondary }
                : { fond: C.errorTint, encre: C.error };
            return (
              <View key={id} style={[st.ligneListe, index > 0 && st.separateur]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={T.titleSm}>{lots[0].nom}</Text>
                  <Text style={T.labelMd}>
                    {lots[0].quantite != null ? `${lots[0].quantite}${lots[0].unite ? ` ${lots[0].unite}` : ""}` : "Quantité non précisée"}
                    {manquant?.sur_liste ? " · déjà sur la liste" : ""}
                  </Text>
                </View>
                <View style={[st.pastilleNiveau, { backgroundColor: teinte.fond }]}>
                  <Text style={[T.labelMd, { color: teinte.encre, fontFamily: F.semibold }]}>
                    {niveau === "ok" ? "OK" : niveau === "bas" ? "Il en reste peu" : "Plus rien"}
                  </Text>
                </View>
              </View>
            );
          }) : (
            <Text style={[T.bodyVariant, { padding: S.lg }]}>Aucun produit ménager dans le stock pour l’instant. Ajoutez-en via le stock (type « ménager »).</Text>
          )}
        </View>
        {donnees.manquants.length ? (
          <Bouton
            texte={occupe ? "Ajout…" : `Ajouter les produits ménagers manquants (${donnees.manquants.length}) à la liste`}
            icone={ShoppingCart01Icon}
            disabled={occupe}
            onPress={ajouterMenagers}
          />
        ) : null}
      </View>

      {donnees.historique.length ? (
        <View style={{ gap: S.md }}>
          <Text accessibilityRole="header" style={T.headline}>Dernières réalisations</Text>
          <View style={st.liste}>
            {donnees.historique.map((h, index) => (
              <View key={h.id} style={[st.ligneListe, index > 0 && st.separateur]}>
                <View style={st.medaillonOk}>
                  <HugeiconsIcon icon={Tick02Icon} size={15} color={C.success} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={T.titleSm}>{donnees.taches.find((t) => t.id === h.tache_id)?.nom ?? "Tâche retirée"}</Text>
                  <Text style={T.labelMd}>{new Date(h.fait_le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </FormulaireDefilant>
  );
}

const st = StyleSheet.create({
  page: { padding: S.page, gap: S.lg, paddingBottom: S.section },
  entete: { flexDirection: "row", alignItems: "center", gap: S.sm },
  enteteSection: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.sm },
  medaillonTitre: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: C.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  pastilleNb: {
    minWidth: 28,
    alignItems: "center",
    paddingHorizontal: S.sm,
    paddingVertical: 3,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    ...O.carte,
  },
  segmente: { flexDirection: "row", gap: S.xs, backgroundColor: C.surfaceContainer, borderRadius: R.lg, padding: S.xs },
  segment: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: R.md, paddingVertical: S.xs },
  segmentActif: { backgroundColor: C.primary, ...O.carte },
  encart: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: S.md,
    backgroundColor: C.primaryTint,
    borderWidth: 1,
    borderColor: C.zoneFrigoBord,
    borderRadius: R.carte,
    padding: S.md,
  },
  medaillonEncart: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: C.surfaceLowest,
    alignItems: "center",
    justifyContent: "center",
  },
  feedback: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.successTint,
    borderWidth: 1,
    borderColor: "#C6E2CF",
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
  heroSeance: {
    backgroundColor: C.primary,
    borderRadius: R.carte,
    padding: S.lg,
    gap: S.sm,
    overflow: "hidden",
    ...O.carteFort,
  },
  filigraneHero: { position: "absolute", right: -28, bottom: -34, opacity: 0.12 },
  pastilleHero: {
    paddingHorizontal: S.md,
    paddingVertical: 3,
    borderRadius: R.full,
    backgroundColor: C.primaryContainer,
  },
  heroTitre: { fontFamily: F.display, fontSize: 26, lineHeight: 31, color: C.onPrimary },
  carteTache: {
    gap: S.md,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.lg,
    ...O.carte,
  },
  medaillonPiece: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: C.primaryTint },
  lettrePiece: { fontFamily: F.display, fontSize: 19, lineHeight: 22, color: C.primary },
  metaLigne: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: S.xs },
  tagMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: S.sm,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  actionsCompactes: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  flex: { flex: 1, minWidth: 110 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  vide: {
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.xl,
    ...O.carte,
  },
  medaillonVide: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  carteFormulaire: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.lg,
    gap: S.md,
    ...O.carte,
  },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  separateur: { borderTopWidth: 1, borderTopColor: C.hairline },
  ligneListe: { flexDirection: "row", alignItems: "center", gap: S.md, paddingHorizontal: S.lg, paddingVertical: S.md },
  ligneListeColonne: { gap: S.md, paddingHorizontal: S.lg, paddingVertical: S.md },
  boutonCompact: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 36,
    paddingHorizontal: S.md,
    paddingVertical: 6,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  boutonCompactPrimaire: { backgroundColor: C.primary, borderColor: C.primary },
  pastilleNiveau: { paddingHorizontal: S.sm, paddingVertical: 4, borderRadius: R.full },
  medaillonOk: { width: 34, height: 34, borderRadius: 12, backgroundColor: C.successTint, alignItems: "center", justifyContent: "center" },
});
