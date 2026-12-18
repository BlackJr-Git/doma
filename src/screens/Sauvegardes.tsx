import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { getDatabase } from "../db/client";
import { exporterFoyer, lireSauvegarde, restaurerCopie, type Sauvegarde } from "../db/repositories/sauvegardes";
import { listerArchives } from "../db/repositories/archives";
import { ecrireParametre, lireParametre } from "../db/repositories/parametres";
import { choisirFichier, creerFichier, partagerFichier } from "../features/sauvegarde/fichiers";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { S, T } from "../ui/theme";

export function SauvegardesScreen({ foyerId, onActiver }: { foyerId: string; onActiver: (id: string) => Promise<void> }) {
  const [copie, setCopie] = useState<Sauvegarde | null>(null);
  const [archives, setArchives] = useState<Awaited<ReturnType<typeof listerArchives>>>([]);
  const [derniere, setDerniere] = useState<string | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const verrouRef = useRef(false);
  useEffect(() => {
    void getDatabase().then(async ({ db }) => {
      setArchives(await listerArchives(db));
      setDerniere(await lireParametre<string>(db, foyerId, "sauvegarde:derniere"));
    }).catch(() => setErreur("Lecture des sauvegardes impossible. Réessayez en rouvrant cet écran."));
  }, [foyerId]);
  const executer = async (action: () => Promise<void>) => {
    if (verrouRef.current) return;
    verrouRef.current = true; setOccupe(true); setErreur(null); setMessage(null);
    try { await action(); } catch (e) { setErreur(e instanceof Error ? e.message : "Opération impossible. Le foyer actuel est conservé."); }
    finally { verrouRef.current = false; setOccupe(false); }
  };
  const exporter = () => executer(async () => {
    const { db } = await getDatabase();
    const s = await exporterFoyer(db, foyerId);
    const uri = await creerFichier(JSON.stringify(s), `doma-${Date.now()}.json`);
    await ecrireParametre(db, foyerId, "sauvegarde:derniere", s.exporteLe); setDerniere(s.exporteLe);
    setMessage("Copie créée. Conservez-la hors de l’application ; le partage ne garantit pas son enregistrement ailleurs.");
    await partagerFichier(uri);
  });
  return <View style={{ flex: 1 }}><EnteteRetour titre="Sauvegardes" onRetour={() => router.navigate("/parametres")} /><FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg, paddingBottom: 80 }}>
    <Text style={T.headline}>Votre foyer vous appartient</Text>
    <Text style={T.bodyVariant}>Une copie locale disparaît si vous désinstallez Doma. Exportez-la vers un emplacement que vous contrôlez. Le fichier n’est pas chiffré : ne le partagez qu’avec une personne de confiance.</Text>
    <Text style={T.labelMd}>{derniere ? `Dernier fichier créé : ${new Date(derniere).toLocaleString("fr-FR")}` : "Aucune sauvegarde créée pour ce foyer."}</Text>
    <Text style={T.bodyVariant}>Stock, catalogue, courses, recettes, planning, réservations, brouillons, historique et préférences sont inclus, y compris les allergies renseignées. Aucun jeton, photo, journal IA brut ou confirmation à exécuter n’est exporté.</Text>
    <Bouton texte="Créer et exporter une sauvegarde" onPress={() => void exporter()} disabled={occupe} />
    <Bouton texte="Choisir une sauvegarde à restaurer" secondaire onPress={() => void executer(async () => { const texte = await choisirFichier(); if (texte !== null) { setCopie(lireSauvegarde(texte)); setSelection(null); } })} disabled={occupe} />
    {copie ? <View style={{ gap: S.md }}><Text style={T.titleSm}>Vérifier avant de restaurer</Text><Text style={T.bodyVariant}>{copie.foyer.nom} · {new Date(copie.exporteLe).toLocaleString("fr-FR")} : {copie.donnees.produits.length} produits, {copie.donnees.recettes.length} recettes, {copie.donnees.repas_planifies.filter((r) => r.statut === "prevu").length} soirs prévus, {copie.donnees.stock_items.length} lots et {copie.donnees.liste_courses.filter((l) => !l.coche && !l.deleted_at).length} courses ouvertes.</Text><Text style={T.bodyVariant}>Une copie distincte sera créée. Votre foyer actuel restera accessible ci-dessous. Les notifications seront recalculées.</Text><Bouton texte="Restaurer et ouvrir une copie" disabled={occupe} onPress={() => void executer(async () => { const { db } = await getDatabase(); const id = await restaurerCopie(db, copie); await onActiver(id); })} /><Bouton texte="Annuler l’import" secondaire onPress={() => setCopie(null)} disabled={occupe} /></View> : null}
    <Text style={T.titleSm}>Foyers conservés sur ce téléphone</Text>
    {archives.map((a) => <View key={a.id} style={{ gap: S.sm }}><Text style={T.bodyVariant}>{a.nom}{a.id === foyerId ? " · actif" : ""}</Text><Text style={T.labelMd}>Créé le {new Date(a.created_at).toLocaleString("fr-FR")}{a.origine_sauvegarde ? ` · sauvegarde du ${new Date(a.origine_sauvegarde).toLocaleString("fr-FR")}` : ""}</Text>{a.id !== foyerId ? <Bouton texte="Revenir à ce foyer" secondaire disabled={occupe} onPress={() => { setSelection(a.id); setCopie(null); }} /> : null}</View>)}
    {selection ? <View style={{ gap: S.sm }}><Text style={T.bodyVariant}>Ouvrir ce foyer conservé ? Les données actuelles restent intactes ; les demandes IA en attente seront annulées.</Text><Bouton texte="Confirmer le changement de foyer" disabled={occupe} onPress={() => void executer(() => onActiver(selection))} /><Bouton texte="Rester ici" secondaire disabled={occupe} onPress={() => setSelection(null)} /></View> : null}
    {message ? <Text accessibilityRole="alert" style={T.bodyVariant}>{message}</Text> : null}<MessageErreur texte={erreur} />
  </FormulaireDefilant></View>;
}
