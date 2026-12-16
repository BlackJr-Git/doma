import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { Newsreader_600SemiBold } from "@expo-google-fonts/newsreader";
import { IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono";

import { getDatabase } from "./src/db/client";
import {
  ajouterArticle,
  cocherArticle,
  listerListeFond,
  listerListeOuverte,
  marquerAcheteApresTicket,
  type ListerListeFond,
} from "./src/db/repositories/courses";
import { upsertProduit } from "./src/db/repositories/produits";
import {
  changerNiveau,
  entrerLot,
  listerBientotPerimes,
  listerStockActif,
  transferer,
} from "./src/db/repositories/stock";
import type { ListeCourse, Niveau, StockActif, Zone } from "./src/db/types";
import { TICKET_DEMO } from "./src/data/ticketDemo";
import { AccueilScreen } from "./src/screens/Accueil";
import { AssistantScreen } from "./src/screens/Assistant";
import { CoursesScreen } from "./src/screens/Courses";
import { StockScreen } from "./src/screens/Stock";
import { ValidationTicketScreen, type LigneTicket } from "./src/screens/ValidationTicket";
import { Banniere, Entete, NavBas, type Onglet } from "./src/ui/composants";
import { C, F } from "./src/ui/theme";
import { heureCourte } from "./src/ui/format";

type Route = { nom: Onglet; zone?: Zone } | { nom: "ticket" };

const NIVEAU_SUIVANT: Record<Niveau, Niveau> = { ok: "bas", bas: "epuise", epuise: "ok" };

export default function App() {
  const [policesPretes, erreurPolice] = useFonts({
    Newsreader_600SemiBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    IBMPlexMono_500Medium,
  });

  const [route, setRoute] = useState<Route>({ nom: "accueil" });
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [stock, setStock] = useState<StockActif[]>([]);
  const [bientot, setBientot] = useState<StockActif[]>([]);
  const [liste, setListe] = useState<ListeCourse[]>([]);
  const [fond, setFond] = useState<ListerListeFond[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const rafraichir = useCallback(async () => {
    const { db, foyerId } = await getDatabase();
    const [s, b, l, f] = await Promise.all([
      listerStockActif(db, foyerId),
      listerBientotPerimes(db, foyerId),
      listerListeOuverte(db, foyerId),
      listerListeFond(db, foyerId),
    ]);
    setStock(s);
    setBientot(b);
    setListe(l);
    setFond(f);
  }, []);

  useEffect(() => {
    rafraichir()
      .catch((e) => setErreur(e instanceof Error ? e.message : String(e)))
      .finally(() => setChargement(false));
  }, [rafraichir]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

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
      await changerNiveau(db, item.id, NIVEAU_SUIVANT[item.niveau]);
    });

  const congeler = async (item: StockActif) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      await transferer(db, item.id, "congelateur");
      setMessage(`${item.nom} déplacé au congélateur.`);
    });
  };

  const ajouterCourses = async (item: StockActif) => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      await ajouterArticle(db, { foyerId, produitId: item.produit_id, raison: "assistant" });
      setMessage(`${item.nom} ajouté à la liste de courses.`);
    });
  };

  const creerAuStock = async (nom: string, zone: Zone) => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      const produitId = await upsertProduit(db, foyerId, { nom, zoneConseillee: zone });
      await entrerLot(db, { foyerId, produitId, zone, source: "manuel" });
    });
  };

  const cocher = async (item: ListeCourse) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      await cocherArticle(db, item.id);
      setMessage(
        item.produit_id
          ? `${item.libelle} ajouté au stock.`
          : `${item.libelle} coché (aucun produit associé, pas d'entrée en stock).`,
      );
    });
  };

  const validerTicket = async (lignes: LigneTicket[]) => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      for (const l of lignes) {
        const produitId = await upsertProduit(db, foyerId, {
          nom: l.nom,
          zoneConseillee: l.zoneSuggeree,
          dureeFrigoJ: l.zoneSuggeree === "frigo" ? 7 : null,
          dureeCongelateurJ: l.zoneSuggeree === "congelateur" ? 180 : null,
          dureePlacardJ: l.zoneSuggeree === "placard" ? 365 : null,
          uniteDefaut: l.unite ?? null,
        });
        await entrerLot(db, {
          foyerId,
          produitId,
          zone: l.zoneSuggeree,
          quantite: l.quantite ?? null,
          unite: l.unite ?? null,
          source: "ticket",
        });
        await marquerAcheteApresTicket(db, foyerId, produitId);
      }
      setMessage(`${lignes.length} article${lignes.length > 1 ? "s" : ""} rangé${lignes.length > 1 ? "s" : ""} dans le stock.`);
    });
  };

  if ((!policesPretes && !erreurPolice) || chargement) {
    return (
      <SafeAreaView style={[st.ecran, st.centre]}>
        <ActivityIndicator color={C.primary} />
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.onSurfaceVariant }}>
          Préparation du foyer…
        </Text>
      </SafeAreaView>
    );
  }

  if (erreur) {
    return (
      <SafeAreaView style={[st.ecran, st.centre]}>
        <Text style={{ fontFamily: F.semibold, fontSize: 16, color: C.onSurface, textAlign: "center" }}>
          Impossible d'ouvrir la base locale
        </Text>
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.onSurfaceVariant, textAlign: "center" }}>
          {erreur}
        </Text>
      </SafeAreaView>
    );
  }

  const onglet: Onglet = route.nom === "ticket" ? "stock" : route.nom;

  return (
    <SafeAreaView style={st.ecran}>
      <StatusBar style="dark" />
      <View style={st.cadre}>
        {route.nom === "ticket" ? (
          <ValidationTicketScreen
            lignes={TICKET_DEMO}
            estDemo
            onRetour={() => setRoute({ nom: "stock" })}
            onValider={validerTicket}
          />
        ) : (
          <>
            <Entete statut={`${heureCourte()} · Maison`} />
            {message ? (
              <View style={st.zoneBanniere}>
                <Banniere texte={message} onFermer={() => setMessage(null)} />
              </View>
            ) : null}

            {route.nom === "accueil" && (
              <AccueilScreen
                stock={stock}
                bientot={bientot}
                liste={liste}
                onCongeler={congeler}
                onAjouterCourses={ajouterCourses}
                onOuvrirCourses={() => setRoute({ nom: "courses" })}
                onOuvrirStock={(zone) => setRoute({ nom: "stock", zone })}
                onScan={() => setRoute({ nom: "ticket" })}
              />
            )}

            {route.nom === "stock" && (
              <StockScreen
                stock={stock}
                zoneInitiale={route.zone ?? null}
                onCycler={cyclerNiveau}
                onPhotoTicket={() => setRoute({ nom: "ticket" })}
                onAjouter={creerAuStock}
              />
            )}

            {route.nom === "courses" && (
              <CoursesScreen liste={liste} fond={fond} stock={stock} onCocher={cocher} />
            )}

            {route.nom === "assistant" && <AssistantScreen />}

            <NavBas onglet={onglet} onChange={(o) => setRoute({ nom: o })} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: C.surface },
  centre: { alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  cadre: {
    flex: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
    backgroundColor: C.surface,
    overflow: "hidden",
  },
  zoneBanniere: { paddingHorizontal: 16, paddingTop: 8 },
});
