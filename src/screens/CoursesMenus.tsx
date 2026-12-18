import { useState } from "react";
import { Text, View } from "react-native";
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import { router } from "expo-router";
import { getDatabasePourFoyer } from "../db/client";
import { dateSoirSchema, semaineDu, type FenetreMenus } from "../db/menus";
import { jourLocal } from "../db/rules/reservations";
import { confirmerCoursesMenus, preparerCoursesMenus, type ApercuCoursesMenus } from "../db/repositories/besoinsMenus";
import type { Planning } from "../db/repositories/menus";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { S, T } from "../ui/theme";
import { ImpactCoursesMenus } from "./ImpactCoursesMenus";

const date = (v: string) => new Date(`${v}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
export function CoursesMenusScreen({ foyerId, planning, debut, onChangement }: { foyerId: string; planning: Planning; debut?: string; onChangement: () => Promise<void> }) {
  const aujourdHui = jourLocal(new Date().toISOString())!;
  const [semaine, setSemaine] = useState(() => semaineDu(dateSoirSchema.safeParse(debut).success ? debut! : aujourdHui));
  const [apercu, setApercu] = useState<ApercuCoursesMenus | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const operation = useOperation("Vérifiez la période de courses : dates valides, 31 jours maximum.");
  const deplacer = (jours: number) => { const d = new Date(`${semaine[0]}T12:00:00`); d.setDate(d.getDate() + jours); setSemaine(semaineDu(jourLocal(d.toISOString())!)); setApercu(null); setSucces(null); };
  const preparer = (fenetre: FenetreMenus | null, reintegrer = false) => void operation.executer(async (verifier) => {
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    const p = await preparerCoursesMenus(db, foyerId, fenetre, reintegrer); verifier(); setApercu(p); setSucces(null);
  });
  const valider = () => void operation.executer(async (verifier) => {
    if (!apercu) return;
    const { db } = await getDatabasePourFoyer(foyerId); verifier();
    await confirmerCoursesMenus(db, foyerId, apercu); verifier(); await onChangement(); verifier();
    setSucces(apercu.fenetre ? "Les courses sont liées à cette période. Les changements de stock et de planning recalculeront ces besoins." : "Les courses des menus sont désactivées. Vos ajouts indépendants et vos achats sont conservés."); setApercu(null);
  });
  return <FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg }}>
    <Bouton texte="Revenir au planning" secondaire disabled={operation.occupe} onPress={() => router.replace({ pathname: "/menus", params: { debut: semaine[0] } })} />
    <Text accessibilityRole="header" style={T.display}>Les courses des menus</Text>
    <Text style={T.bodyVariant}>Une période explicite, un seul calcul partagé du stock. Les quantités inconnues restent à vérifier.</Text>
    <Text accessibilityRole="header" style={T.headline}>{date(semaine[0])} – {date(semaine[6])}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm }}><View style={{ flex: 1, minWidth: 120 }}><Bouton texte="Précédente" label="Semaine précédente" secondaire icone={ArrowLeft01Icon} disabled={operation.occupe} onPress={() => deplacer(-7)} /></View><View style={{ flex: 1, minWidth: 120 }}><Bouton texte="Suivante" label="Semaine suivante" secondaire icone={ArrowRight01Icon} iconeDroite disabled={operation.occupe} onPress={() => deplacer(7)} /></View></View>
    <Text style={T.bodyVariant}>{planning.fenetreCourses ? `Période liée actuellement : ${date(planning.fenetreCourses.debut)} – ${date(planning.fenetreCourses.fin)}.` : "Aucune période n’est encore liée à vos courses."}</Text>
    {semaine[6] < aujourdHui ? <Text style={T.bodyVariant}>Cette semaine est passée. Choisissez une période encore à venir pour préparer les courses.</Text> : <Bouton texte="Vérifier les besoins de cette semaine" disabled={operation.occupe} onPress={() => preparer({ debut: semaine[0], fin: semaine[6] })} />}
    <MessageErreur texte={operation.erreur} />
    {apercu ? <View style={{ gap: S.md }}>
      <Text accessibilityRole="header" style={T.headline}>{apercu.fenetre ? "À vérifier avant de compléter" : "Retirer les seuls besoins des menus"}</Text>
      <ImpactCoursesMenus impact={apercu} />
      {apercu.reintegrer ? <Text style={T.bodyVariant}>Les besoins que vous aviez retirés manuellement seront réintégrés.</Text> : null}
      {apercu.ignores.length ? <Bouton texte="Réintégrer les besoins retirés et revérifier" secondaire disabled={operation.occupe} onPress={() => preparer(apercu.fenetre, true)} /> : null}
      <Bouton texte={operation.occupe ? "Enregistrement…" : apercu.fenetre ? "Valider les courses liées" : "Confirmer le retrait des besoins menus"} disabled={operation.occupe} onPress={valider} />
      <Bouton texte="Refaire le calcul" secondaire disabled={operation.occupe} onPress={() => preparer(apercu.fenetre, apercu.reintegrer)} />
    </View> : null}
    {succes ? <Text accessibilityRole="alert" style={T.bodyVariant}>{succes}</Text> : null}
    <Bouton texte="Voir ma liste de courses" secondaire disabled={operation.occupe} onPress={() => router.navigate("/courses")} />
    {planning.fenetreCourses ? <Bouton texte="Arrêter les courses automatiques des menus" secondaire disabled={operation.occupe} onPress={() => preparer(null)} /> : null}
  </FormulaireDefilant>;
}
