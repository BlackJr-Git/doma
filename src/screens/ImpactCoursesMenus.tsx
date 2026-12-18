import { Text, View } from "react-native";
import type { ImpactCoursesMenus as Impact } from "../db/repositories/besoinsMenus";
import { S, T } from "../ui/theme";

export function quantiteMenu(v: number | null, unite: string | null) {
  if (v === null) return "quantité à préciser";
  return `${new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 6, notation: v !== 0 && (v < 0.0001 || v > 1000000) ? "scientific" : "standard" }).format(v)}${unite ? ` ${unite}` : " (unité à préciser)"}`;
}
export function ImpactCoursesMenus({ impact }: { impact: Impact }) {
  return <View style={{ gap: S.md }}>
    <Text style={T.bodyVariant}>Les besoins des menus s’ajoutent aux quantités existantes. Vos corrections explicites restent prioritaires ; les achats déjà cochés sont conservés.</Text>
    {impact.lignes.map((l, index) => <View key={l.id ?? `nouveau:${index}`} style={{ gap: S.xs }}>
      <Text style={T.titleSm}>{l.libelle} · {quantiteMenu(l.quantite, l.unite)}</Text>
      <Text style={T.bodyVariant}>{l.besoins.length ? `${l.besoins.length} besoin${l.besoins.length > 1 ? "s" : ""} de menu` : "Besoin existant conservé"}{l.prioritaire ? " · total corrigé par vous, conservé" : ""}</Text>
      {l.besoins.map((b) => <Text key={b.cle} style={T.labelMd}>{b.titreRepas} · {quantiteMenu(b.quantite, b.unite)} à prévoir</Text>)}
      {l.deficit !== null && l.deficit > 0 ? <Text style={T.bodyVariant}>Ce total laisse encore {quantiteMenu(l.deficit, l.unite)} manquant pour les menus.</Text> : null}
      {l.prioritaire && l.deficit === null && l.besoins.length ? <Text style={T.bodyVariant}>Vérifiez que votre quantité couvre les menus : la comparaison n’est pas possible.</Text> : null}
    </View>)}
    {impact.retirer.length ? <Text style={T.bodyVariant}>Besoins non achetés retirés : {impact.retirer.map((l) => l.libelle).join(", ")}. Les autres origines restent sur la liste.</Text> : null}
    {impact.aConfirmer.length ? <><Text style={T.titleSm}>À confirmer avant de compléter</Text>{impact.aConfirmer.map((b) => <Text key={b.cle} style={T.bodyVariant}>{b.libelle} · produit, unité ou quantité à vérifier. Aucun ajout automatique pour ce besoin.</Text>)}</> : null}
    {impact.ignores.length ? <><Text style={T.titleSm}>Retirés manuellement, non réajoutés</Text>{impact.ignores.map((b) => <Text key={b.cle} style={T.bodyVariant}>{b.libelle} · {quantiteMenu(b.quantite, b.unite)}</Text>)}</> : null}
    {!impact.lignes.length && !impact.retirer.length && !impact.aConfirmer.length && !impact.ignores.length ? <Text style={T.bodyVariant}>Aucun manquant à ajouter pour cette période.</Text> : null}
  </View>;
}
