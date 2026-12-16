import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import Alert01Icon from "@hugeicons/core-free-icons/Alert01Icon";
import CheckmarkSquare02Icon from "@hugeicons/core-free-icons/CheckmarkSquare02Icon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Home01Icon from "@hugeicons/core-free-icons/Home01Icon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import WardrobeIcon from "@hugeicons/core-free-icons/Wardrobe01Icon";

import { getDatabase } from "./src/db/client";
import {
  cocherArticle,
  decocherArticle,
  listerListeOuverte,
} from "./src/db/repositories/courses";
import {
  changerNiveau,
  listerBientotPerimes,
  listerStockActif,
} from "./src/db/repositories/stock";
import type { ListeCourse, Niveau, StockActif, Zone } from "./src/db/types";

type Onglet = "accueil" | "stock" | "liste";

const COULEURS = {
  fond: "#F7F3EC",
  carte: "#FFFFFF",
  encre: "#1F2937",
  discret: "#6B7280",
  accent: "#C4553B",
  accentDoux: "#F3DCD4",
  vert: "#4F6F52",
  vertDoux: "#E3EDE2",
  ambre: "#B7791F",
  ambreDoux: "#FBEDD2",
  bordure: "#E8E1D6",
};

const ZONES: { cle: Zone; label: string; icone: IconSvgElement }[] = [
  { cle: "frigo", label: "Frigo", icone: FridgeIcon },
  { cle: "congelateur", label: "Congélateur", icone: SnowflakeIcon },
  { cle: "placard", label: "Placard", icone: WardrobeIcon },
];

const NIVEAUX: Record<Niveau, { label: string; suivant: Niveau }> = {
  ok: { label: "OK", suivant: "bas" },
  bas: { label: "Presque fini", suivant: "epuise" },
  epuise: { label: "Plus rien", suivant: "ok" },
};

export default function App() {
  const [onglet, setOnglet] = useState<Onglet>("accueil");
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [stock, setStock] = useState<StockActif[]>([]);
  const [bientot, setBientot] = useState<StockActif[]>([]);
  const [liste, setListe] = useState<ListeCourse[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const rafraichir = useCallback(async () => {
    const { db, foyerId } = await getDatabase();
    const [s, b, l] = await Promise.all([
      listerStockActif(db, foyerId),
      listerBientotPerimes(db, foyerId),
      listerListeOuverte(db, foyerId),
    ]);
    setStock(s);
    setBientot(b);
    setListe(l);
  }, []);

  useEffect(() => {
    rafraichir()
      .catch((e) => setErreur(e instanceof Error ? e.message : String(e)))
      .finally(() => setChargement(false));
  }, [rafraichir]);

  const appliquer = async (action: () => Promise<void>) => {
    try {
      await action();
      await rafraichir();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const cyclerNiveau = (item: StockActif) =>
    appliquer(async () => {
      const { db } = await getDatabase();
      await changerNiveau(db, item.id, NIVEAUX[item.niveau].suivant);
    });

  const cocher = (item: ListeCourse) =>
    appliquer(async () => {
      const { db } = await getDatabase();
      await cocherArticle(db, item.id);
      setMessage(
        item.produit_id
          ? `${item.libelle} ajouté au stock.`
          : `${item.libelle} coché (aucun produit associé, pas d'entrée en stock).`,
      );
    });

  const decocher = (item: ListeCourse) =>
    appliquer(async () => {
      const { db } = await getDatabase();
      await decocherArticle(db, item.id);
      setMessage(`${item.libelle} remis dans la liste.`);
    });

  const compterZone = (zone: Zone) => stock.filter((s) => s.zone === zone).length;

  if (chargement) {
    return (
      <SafeAreaView style={[styles.ecran, styles.centre]}>
        <ActivityIndicator color={COULEURS.accent} />
        <Text style={styles.discret}>Préparation du foyer…</Text>
      </SafeAreaView>
    );
  }

  if (erreur) {
    return (
      <SafeAreaView style={[styles.ecran, styles.centre]}>
        <Text style={styles.titre}>Impossible d'ouvrir la base locale</Text>
        <Text style={styles.discret}>{erreur}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.ecran}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.entete}>
        <Text style={styles.marque}>Doma</Text>
        <Text style={styles.dateJour}>
          {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.contenu}>
        {message && (
          <Pressable onPress={() => setMessage(null)} style={styles.bandeau}>
            <Text style={styles.bandeauTexte}>{message} · toucher pour fermer</Text>
          </Pressable>
        )}

        {onglet === "accueil" && (
          <Accueil stock={stock} bientot={bientot} liste={liste} compterZone={compterZone} />
        )}

        {onglet === "stock" && <Stock stock={stock} onCycler={cyclerNiveau} />}

        {onglet === "liste" && <Liste liste={liste} onCocher={cocher} onDecocher={decocher} />}
      </ScrollView>

      <View style={styles.onglets}>
        {(
          [
            { cle: "accueil", label: "Aujourd'hui", icone: Home01Icon },
            { cle: "stock", label: "Stock", icone: FridgeIcon },
            { cle: "liste", label: "Liste", icone: ShoppingCart01Icon },
          ] as { cle: Onglet; label: string; icone: IconSvgElement }[]
        ).map((o) => (
          <Pressable
            key={o.cle}
            onPress={() => setOnglet(o.cle)}
            style={[styles.onglet, onglet === o.cle && styles.ongletActif]}
          >
            <HugeiconsIcon
              icon={o.icone}
              size={20}
              color={onglet === o.cle ? "#FFFFFF" : COULEURS.discret}
              strokeWidth={1.8}
            />
            <Text style={[styles.ongletTexte, onglet === o.cle && styles.ongletTexteActif]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

function Accueil({
  stock,
  bientot,
  liste,
  compterZone,
}: {
  stock: StockActif[];
  bientot: StockActif[];
  liste: ListeCourse[];
  compterZone: (z: Zone) => number;
}) {
  return (
    <>
      <View style={styles.carte}>
        <View style={styles.enteteCarte}>
          <HugeiconsIcon icon={Alert01Icon} size={18} color={COULEURS.ambre} strokeWidth={1.8} />
          <Text style={styles.carteTitre}>À consommer bientôt</Text>
        </View>
        {bientot.length === 0 ? (
          <Text style={styles.discret}>Rien ne périme dans les 2 jours. Profites-en.</Text>
        ) : (
          bientot.map((item) => (
            <View key={item.id} style={styles.ligne}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ligneTitre}>{item.nom}</Text>
                <Text style={styles.discret}>{item.zone === "frigo" ? "Frigo" : item.zone}</Text>
              </View>
              <View style={styles.pastilleAmbre}>
                <Text style={styles.pastilleAmbreTexte}>
                  {item.date_peremption_estimee ? joursRestants(item.date_peremption_estimee) : "—"}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>

      <View style={styles.carte}>
        <View style={styles.enteteCarte}>
          <HugeiconsIcon icon={ShoppingCart01Icon} size={18} color={COULEURS.accent} strokeWidth={1.8} />
          <Text style={styles.carteTitre}>Liste de courses</Text>
        </View>
        {liste.length === 0 ? (
          <Text style={styles.discret}>Liste vide : tout est là.</Text>
        ) : (
          <>
            <Text style={styles.grandNombre}>{liste.length}</Text>
            <Text style={styles.discret}>article{liste.length > 1 ? "s" : ""} à acheter</Text>
            {liste.slice(0, 4).map((item) => (
              <Text key={item.id} style={styles.ligneTitre}>
                • {item.libelle}
              </Text>
            ))}
            {liste.length > 4 && <Text style={styles.discret}>… et {liste.length - 4} autres</Text>}
          </>
        )}
      </View>

      <View style={styles.carte}>
        <View style={styles.enteteCarte}>
          <HugeiconsIcon icon={FridgeIcon} size={18} color={COULEURS.encre} strokeWidth={1.8} />
          <Text style={styles.carteTitre}>Mon stock</Text>
        </View>
        <View style={styles.zones}>
          {ZONES.map((z) => (
            <View key={z.cle} style={styles.zoneCarreau}>
              <HugeiconsIcon icon={z.icone} size={22} color={COULEURS.accent} strokeWidth={1.8} />
              <Text style={styles.grandNombre}>{compterZone(z.cle)}</Text>
              <Text style={styles.discret}>{z.label}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.discret}>
          {stock.length} lot{stock.length > 1 ? "s" : ""} en stock
        </Text>
      </View>
    </>
  );
}

function Stock({ stock, onCycler }: { stock: StockActif[]; onCycler: (item: StockActif) => void }) {
  return (
    <>
      {ZONES.map((z) => {
        const items = stock.filter((s) => s.zone === z.cle);
        return (
          <View key={z.cle} style={styles.carte}>
            <View style={styles.enteteCarte}>
              <HugeiconsIcon icon={z.icone} size={20} color={COULEURS.accent} strokeWidth={1.8} />
              <Text style={styles.carteTitre}>{z.label}</Text>
            </View>
            {items.length === 0 ? (
              <Text style={styles.discret}>Aucun lot dans cette zone.</Text>
            ) : (
              items.map((item) => (
                <Pressable key={item.id} onPress={() => onCycler(item)} style={styles.ligne}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ligneTitre}>{item.nom}</Text>
                    <Text style={styles.discret}>
                      {item.quantite != null ? `${item.quantite} ${item.unite ?? ""}` : "quantité libre"}
                      {item.date_peremption_estimee ? ` · ${joursRestants(item.date_peremption_estimee)}` : ""}
                    </Text>
                  </View>
                  <View style={niveauStyle(item.niveau)}>
                    <Text style={niveauTexteStyle(item.niveau)}>{NIVEAUX[item.niveau].label}</Text>
                  </View>
                </Pressable>
              ))
            )}
            {items.length > 0 && <Text style={styles.aide}>Toucher un lot pour changer son niveau.</Text>}
          </View>
        );
      })}
    </>
  );
}

function Liste({
  liste,
  onCocher,
}: {
  liste: ListeCourse[];
  onCocher: (item: ListeCourse) => void;
  onDecocher: (item: ListeCourse) => void;
}) {
  return (
    <View style={styles.carte}>
      <View style={styles.enteteCarte}>
        <HugeiconsIcon icon={ShoppingCart01Icon} size={18} color={COULEURS.accent} strokeWidth={1.8} />
        <Text style={styles.carteTitre}>À acheter</Text>
      </View>
      {liste.length === 0 ? (
        <Text style={styles.discret}>Rien à acheter pour le moment.</Text>
      ) : (
        liste.map((item) => (
          <Pressable key={item.id} onPress={() => onCocher(item)} style={styles.ligne}>
            <HugeiconsIcon icon={CheckmarkSquare02Icon} size={22} color={COULEURS.accent} strokeWidth={1.8} />
            <View style={{ flex: 1 }}>
              <Text style={styles.ligneTitre}>{item.libelle}</Text>
              <Text style={styles.discret}>
                {item.rayon ?? "Sans rayon"}
                {item.magasin ? ` · ${item.magasin === "marche" ? "Marché" : "Supermarché"}` : ""}
                {` · ${raisonLabel(item.raison)}`}
              </Text>
            </View>
          </Pressable>
        ))
      )}
      <Text style={styles.aide}>Toucher un article le coche et l'entre dans le stock.</Text>
    </View>
  );
}

function joursRestants(peremption: string): string {
  const ms = new Date(peremption).getTime() - Date.now();
  const jours = Math.ceil(ms / (24 * 3600 * 1000));
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  return `dans ${jours} j`;
}

function raisonLabel(raison: ListeCourse["raison"]): string {
  switch (raison) {
    case "fond":
      return "liste de fond";
    case "epuise":
      return "épuisé";
    case "assistant":
      return "assistant";
    case "menu":
      return "menu";
    default:
      return "ajout manuel";
  }
}

function niveauStyle(niveau: Niveau) {
  return [
    styles.pastille,
    niveau === "ok" ? styles.pastilleVerte : niveau === "bas" ? styles.pastilleAmbre : styles.pastilleRouge,
  ];
}

function niveauTexteStyle(niveau: Niveau) {
  return [
    styles.pastilleTexte,
    niveau === "ok" ? styles.texteVert : niveau === "bas" ? styles.texteAmbre : styles.texteRouge,
  ];
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: COULEURS.fond },
  centre: { alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  titre: { fontSize: 18, fontWeight: "700", color: COULEURS.encre, textAlign: "center" },
  entete: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  marque: { fontSize: 30, fontWeight: "800", color: COULEURS.accent, letterSpacing: -0.5 },
  dateJour: { fontSize: 13, color: COULEURS.discret },
  contenu: { padding: 16, paddingBottom: 32, gap: 14 },
  carte: {
    backgroundColor: COULEURS.carte,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COULEURS.bordure,
  },
  carteTitre: { fontSize: 16, fontWeight: "700", color: COULEURS.encre },
  enteteCarte: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  discret: { fontSize: 13, color: COULEURS.discret },
  grandNombre: { fontSize: 34, fontWeight: "800", color: COULEURS.encre, marginTop: 4 },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COULEURS.bordure,
  },
  ligneTitre: { fontSize: 15, fontWeight: "600", color: COULEURS.encre, marginTop: 6 },
  pastille: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pastilleTexte: { fontSize: 12, fontWeight: "700" },
  pastilleVerte: { backgroundColor: COULEURS.vertDoux },
  texteVert: { color: COULEURS.vert },
  texteAmbre: { color: COULEURS.ambre },
  pastilleAmbre: { backgroundColor: COULEURS.ambreDoux, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pastilleAmbreTexte: { color: COULEURS.ambre, fontSize: 12, fontWeight: "700" },
  pastilleRouge: { backgroundColor: COULEURS.accentDoux },
  texteRouge: { color: COULEURS.accent },
  zones: { flexDirection: "row", gap: 10, marginVertical: 10 },
  zoneCarreau: {
    flex: 1,
    alignItems: "center",
    backgroundColor: COULEURS.fond,
    borderRadius: 14,
    paddingVertical: 12,
  },
  aide: { fontSize: 12, color: COULEURS.discret, marginTop: 8, fontStyle: "italic" },
  bandeau: { backgroundColor: COULEURS.vertDoux, borderRadius: 12, padding: 12 },
  bandeauTexte: { color: COULEURS.vert, fontSize: 13, fontWeight: "600" },
  cercle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: COULEURS.accent,
  },
  onglets: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COULEURS.bordure,
    backgroundColor: COULEURS.carte,
  },
  onglet: { flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: "center", gap: 3 },
  ongletActif: { backgroundColor: COULEURS.accent },
  ongletTexte: { fontSize: 14, fontWeight: "600", color: COULEURS.discret },
  ongletTexteActif: { color: "#FFFFFF" },
});
