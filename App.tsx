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
  retirerArticle,
  type ListerListeFond,
} from "./src/db/repositories/courses";
import { listProduits, normaliserNom, upsertProduit } from "./src/db/repositories/produits";
import {
  changerNiveau,
  entrerLot,
  listerBientotPerimes,
  listerStockActif,
  retirer,
  transferer,
} from "./src/db/repositories/stock";
import type { ListeCourse, Niveau, StockActif, Zone } from "./src/db/types";
import { TICKET_DEMO, TICKET_DEMO_TEXTE } from "./src/data/ticketDemo";
import {
  analyserTicket,
  demanderAssistant,
  interpreterDictee,
  santeIA,
  type ActionIA,
  type ContexteIA,
} from "./src/features/ai/client";
import { AccueilScreen } from "./src/screens/Accueil";
import { AssistantScreen } from "./src/screens/Assistant";
import { CoursesScreen } from "./src/screens/Courses";
import { StockScreen } from "./src/screens/Stock";
import { ValidationTicketScreen, type LigneTicket } from "./src/screens/ValidationTicket";
import { Banniere, Entete, NavBas, type Onglet } from "./src/ui/composants";
import { C, F } from "./src/ui/theme";
import { heureCourte, libelleZone } from "./src/ui/format";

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
  const [iaPrete, setIaPrete] = useState(false);
  const [lignesTicket, setLignesTicket] = useState<LigneTicket[]>(TICKET_DEMO);
  const [ticketIA, setTicketIA] = useState(false);
  const [chargementTicket, setChargementTicket] = useState(false);

  useEffect(() => {
    let actif = true;
    santeIA()
      .then((s) => {
        if (actif) setIaPrete(Boolean(s.ok && s.cleConfiguree));
      })
      .catch(() => {
        if (actif) setIaPrete(false);
      });
    return () => {
      actif = false;
    };
  }, []);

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

  // --- Moteur IA -----------------------------------------------------------

  const contexteIA: ContexteIA = {
    stock: stock.map((s) => ({
      nom: s.nom,
      zone: s.zone,
      niveau: s.niveau,
      quantite: s.quantite,
      unite: s.unite,
    })),
    liste: liste.map((l) => ({ libelle: l.libelle, magasin: l.magasin, rayon: l.rayon })),
    produits_connus: [...new Set([...stock.map((s) => s.nom), ...liste.map((l) => l.libelle)])],
  };

  /** Applique localement les actions proposées par le modèle (jamais de SQL dans l'IA). */
  const appliquerActions = async (actions: ActionIA[]): Promise<string[]> => {
    const { db, foyerId } = await getDatabase();
    const faits: string[] = [];
    const produits = await listProduits(db, foyerId);
    const lots = await listerStockActif(db, foyerId);

    const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const zoneValide = (v: unknown): Zone | null =>
      v === "frigo" || v === "congelateur" || v === "placard" ? v : null;
    const trouverProduit = (nom: string) => produits.find((p) => normaliserNom(p.nom) === normaliserNom(nom));
    const trouverLot = (nom: string) =>
      lots.find((l) => normaliserNom(l.nom) === normaliserNom(nom)) ??
      lots.find(
        (l) => normaliserNom(l.nom).includes(normaliserNom(nom)) || normaliserNom(nom).includes(normaliserNom(l.nom)),
      );

    for (const action of actions) {
      const p = action.params ?? {};
      const nom = texte(p.produit) || texte(p.produit_ou_libelle);
      switch (action.outil) {
        case "ajouter_stock": {
          if (!nom) break;
          const zone = zoneValide(p.zone) ?? "frigo";
          const existant = trouverProduit(nom);
          const produitId = existant?.id ?? (await upsertProduit(db, foyerId, { nom, zoneConseillee: zone }));
          await entrerLot(db, {
            foyerId,
            produitId,
            zone,
            quantite: typeof p.quantite === "number" ? p.quantite : null,
            unite: texte(p.unite) || null,
            source: "assistant",
          });
          faits.push(`${nom} ajouté au ${libelleZone(zone).toLowerCase()}`);
          break;
        }
        case "changer_niveau": {
          const niveau =
            p.niveau === "ok" || p.niveau === "bas" || p.niveau === "epuise" ? (p.niveau as Niveau) : null;
          const lot = nom ? trouverLot(nom) : undefined;
          if (niveau && lot) {
            await changerNiveau(db, lot.id, niveau);
            const libelle = niveau === "epuise" ? "Plus rien" : niveau === "bas" ? "Il en reste peu" : "J'en ai";
            faits.push(`${lot.nom} → « ${libelle} »`);
          }
          break;
        }
        case "retirer_stock": {
          const lot = nom ? trouverLot(nom) : undefined;
          if (lot) {
            const raison = p.raison === "jete" ? "jete" : "consomme";
            await retirer(db, lot.id, raison);
            faits.push(`${lot.nom} ${raison === "jete" ? "jeté" : "consommé"}`);
          }
          break;
        }
        case "transferer": {
          const zoneVers = zoneValide(p.zone_vers);
          const lot = nom ? trouverLot(nom) : undefined;
          if (lot && zoneVers) {
            await transferer(db, lot.id, zoneVers);
            faits.push(`${lot.nom} transféré vers ${libelleZone(zoneVers).toLowerCase()}`);
          }
          break;
        }
        case "ajouter_liste": {
          if (!nom) break;
          const produit = trouverProduit(nom);
          await ajouterArticle(db, {
            foyerId,
            produitId: produit?.id ?? null,
            libelleLibre: produit ? null : nom,
            quantite: typeof p.quantite === "number" ? p.quantite : null,
            unite: texte(p.unite) || null,
            magasin: p.magasin === "marche" ? "marche" : p.magasin === "supermarche" ? "supermarche" : null,
            raison: "assistant",
          });
          faits.push(`${nom} ajouté à la liste de courses`);
          break;
        }
        case "retirer_liste": {
          if (!nom) break;
          const item = liste.find(
            (l) =>
              normaliserNom(l.libelle).includes(normaliserNom(nom)) ||
              normaliserNom(nom).includes(normaliserNom(l.libelle)),
          );
          if (item) {
            await retirerArticle(db, item.id);
            faits.push(`${item.libelle} retiré de la liste`);
          }
          break;
        }
        default:
          break;
      }
    }

    if (faits.length > 0) await rafraichir();
    return faits;
  };

  /** Dictée : texte → actions → application locale (les actions à confirmer restent à l'Assistant). */
  const dicter = async (texteDit: string): Promise<string> => {
    if (!iaPrete) return "Le moteur IA local n'est pas joignable (npm run ai).";
    try {
      const reponse = await interpreterDictee(texteDit, contexteIA.produits_connus, contexteIA);
      const directes = reponse.actions.filter((a) => !a.confirmation_requise);
      const faits = await appliquerActions(directes);
      const bloques = reponse.actions.length - directes.length;
      const detail = faits.length > 0 ? ` (${faits.join(", ")})` : "";
      const suite = bloques > 0 ? ` — ${bloques} action(s) à confirmer dans l'Assistant.` : "";
      const msg = `${reponse.reponse || "C'est noté."}${detail}${suite}`;
      setMessage(msg);
      return msg;
    } catch (e) {
      const msg = `Dictée : ${e instanceof Error ? e.message : String(e)}`;
      setMessage(msg);
      return msg;
    }
  };

  /** Photo ticket : texte du ticket → structuré par le modèle → écran de validation. */
  const ouvrirTicket = async () => {
    if (chargementTicket) return;
    if (!iaPrete) {
      setLignesTicket(TICKET_DEMO);
      setTicketIA(false);
      setRoute({ nom: "ticket" });
      return;
    }
    setChargementTicket(true);
    try {
      const reponse = await analyserTicket(TICKET_DEMO_TEXTE, contexteIA.produits_connus);
      setLignesTicket(
        reponse.articles.map((a, i) => ({
          id: `ia-${i}`,
          nom: a.nom,
          quantite: a.quantite ?? null,
          unite: a.unite ?? null,
          note: a.note ?? a.conseil ?? null,
          zoneSuggeree: a.zone_conseillee,
        })),
      );
      setTicketIA(true);
    } catch {
      setLignesTicket(TICKET_DEMO);
      setTicketIA(false);
      setMessage("IA indisponible : ticket de démonstration utilisé.");
    } finally {
      setChargementTicket(false);
    }
    setRoute({ nom: "ticket" });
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
            lignes={lignesTicket}
            estDemo={!ticketIA}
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
                onScan={() => void ouvrirTicket()}
              />
            )}

            {route.nom === "stock" && (
              <StockScreen
                stock={stock}
                zoneInitiale={route.zone ?? null}
                onCycler={cyclerNiveau}
                onPhotoTicket={() => void ouvrirTicket()}
                onAjouter={creerAuStock}
                onDicter={dicter}
              />
            )}

            {route.nom === "courses" && (
              <CoursesScreen liste={liste} fond={fond} stock={stock} onCocher={cocher} />
            )}

            {route.nom === "assistant" && (
              <AssistantScreen contexte={contexteIA} iaDisponible={iaPrete} onAppliquerActions={appliquerActions} />
            )}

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
