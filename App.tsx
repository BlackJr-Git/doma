import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import type { Session } from "@supabase/supabase-js";
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { Newsreader_600SemiBold } from "@expo-google-fonts/newsreader";
import { IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono";

import { getDatabase } from "./src/db/client";
import {
  ajouterArticle,
  ajouterListeFond,
  autoCompleterListe,
  changerDeclencheurFond,
  cocherArticle,
  decocherArticle,
  listerCochesRecents,
  listerListeFond,
  listerListeOuverte,
  retirerListeFond,
  type ListerListeFond,
} from "./src/db/repositories/courses";
import { enregistrerCorrectionsIA, journaliserReponseIA } from "./src/db/repositories/journal";
import { listProduits, upsertProduit } from "./src/db/repositories/produits";
import {
  changerNiveau,
  entrerLot,
  listerBientotPerimes,
  listerGaspillage,
  listerStockActif,
  transferer,
  type Jete,
} from "./src/db/repositories/stock";
import type { ListeCourse, Niveau, StockActif, Zone } from "./src/db/types";
import { appliquerActionsIA } from "./src/features/ai/actions";
import { supabase, supabaseConfigure } from "./src/features/auth/supabase";
import {
  analyserTicket,
  demanderAssistant,
  interpreterDictee,
  santeIA,
  type ActionIA,
  type ContexteIA,
} from "./src/features/ai/client";
import {
  trouverFusionTicket,
  validerTicket as validerLignesTicket,
  type LigneTicket,
} from "./src/features/ticket/ticket";
import { AccueilScreen } from "./src/screens/Accueil";
import { AssistantScreen } from "./src/screens/Assistant";
import { ConnexionScreen } from "./src/screens/Connexion";
import { CoursesScreen } from "./src/screens/Courses";
import { GaspillageScreen } from "./src/screens/Gaspillage";
import { StockScreen } from "./src/screens/Stock";
import { TicketTexteScreen } from "./src/screens/TicketTexte";
import { ValidationTicketScreen } from "./src/screens/ValidationTicket";
import { Banniere, Entete, NavBas, type Onglet } from "./src/ui/composants";
import { C, F } from "./src/ui/theme";
import { heureCourte, libelleZone } from "./src/ui/format";

type Route =
  | { nom: "accueil" | "stock" | "courses" | "assistant"; zone?: Zone }
  | { nom: "ticket"; etape: "saisie" | "validation" }
  | { nom: "gaspillage" };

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
  const [coches, setCoches] = useState<ListeCourse[]>([]);
  const [fond, setFond] = useState<ListerListeFond[]>([]);
  const [gaspillage, setGaspillage] = useState<Jete[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [iaPrete, setIaPrete] = useState(false);
  const [nomsProduits, setNomsProduits] = useState<string[]>([]);
  const [lignesTicket, setLignesTicket] = useState<LigneTicket[]>([]);
  const [ticketMagasin, setTicketMagasin] = useState<"supermarche" | "marche">("supermarche");
  const journalTicketId = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authPrete, setAuthPrete] = useState(!supabaseConfigure);

  // Session Supabase (Auth e-mail obligatoire pour les fonctions IA, brief §5).
  useEffect(() => {
    if (!supabase) return;
    let actif = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!actif) return;
      setSession(data.session ?? null);
      setAuthPrete(true);
    });
    const { data: abonnement } = supabase.auth.onAuthStateChange((_evenement, nouvelle) => setSession(nouvelle));
    return () => {
      actif = false;
      abonnement.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let actif = true;
    if (supabaseConfigure && !session) {
      setIaPrete(false);
      return;
    }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token]);

  const rafraichir = useCallback(async () => {
    const { db, foyerId } = await getDatabase();
    const [s, b, l, c, f, p, g] = await Promise.all([
      listerStockActif(db, foyerId),
      listerBientotPerimes(db, foyerId),
      listerListeOuverte(db, foyerId),
      listerCochesRecents(db, foyerId),
      listerListeFond(db, foyerId),
      listProduits(db, foyerId),
      listerGaspillage(db, foyerId),
    ]);
    setStock(s);
    setBientot(b);
    setListe(l);
    setCoches(c);
    setFond(f);
    setNomsProduits(p.map((produit) => produit.nom));
    setGaspillage(g);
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

  /** Exécute une écriture puis relance la règle de liste automatique (brief §9). */
  const appliquer = async (action: () => Promise<void>) => {
    try {
      await action();
      const { db, foyerId } = await getDatabase();
      await autoCompleterListe(db, foyerId);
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

  const cocher = async (item: ListeCourse, zoneLibre?: Zone) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      await cocherArticle(db, item.id, new Date(), zoneLibre ? { zoneLibre } : {});
      setMessage(
        item.produit_id || zoneLibre
          ? `${item.libelle} ajouté au stock${zoneLibre && !item.produit_id ? ` (${libelleZone(zoneLibre).toLowerCase()})` : ""}.`
          : `${item.libelle} coché (aucun produit associé, pas d'entrée en stock).`,
      );
    });
  };

  const decocher = async (item: ListeCourse) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      const resultat = await decocherArticle(db, item.id);
      setMessage(
        resultat === "lot_annule"
          ? `${item.libelle} remis sur la liste (lot annulé).`
          : resultat === "lot_conserve"
            ? `${item.libelle} remis sur la liste (le lot déjà modifié est conservé).`
            : `${item.libelle} remis sur la liste.`,
      );
    });
  };

  const ajouterArticleListe = async (libelle: string, magasin: "supermarche" | "marche") => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      await ajouterArticle(db, { foyerId, libelleLibre: libelle, magasin, raison: "manuel" });
      setMessage(`${libelle} ajouté à la liste de courses.`);
    });
  };

  const ajouterFond = async (nom: string, declencheur: "bas" | "epuise") => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      const produitId = await upsertProduit(db, foyerId, { nom });
      await ajouterListeFond(db, foyerId, produitId, declencheur);
      setMessage(`${nom} ajouté à la liste de fond.`);
    });
  };

  const retirerFond = async (fondId: string) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      await retirerListeFond(db, fondId);
      setMessage("Produit retiré de la liste de fond.");
    });
  };

  const basculerFond = async (f: ListerListeFond) => {
    await appliquer(async () => {
      const { db } = await getDatabase();
      await changerDeclencheurFond(db, f.id, f.declencheur === "bas" ? "epuise" : "bas");
    });
  };

  const validerTicket = async (lignes: LigneTicket[]) => {
    await appliquer(async () => {
      const { db, foyerId } = await getDatabase();
      // Corrections de l'utilisateur par rapport à la proposition du modèle (journal_ia).
      const journalId = journalTicketId.current;
      if (journalId) {
        const parId = new Map(lignesTicket.map((l) => [l.id, l]));
        const supprimees = lignesTicket.filter((l) => !lignes.some((v) => v.id === l.id)).map((l) => l.nom);
        const zonesChangees = lignes
          .filter((l) => parId.get(l.id) && parId.get(l.id)!.zoneSuggeree !== l.zoneSuggeree)
          .map((l) => ({ nom: l.nom, de: parId.get(l.id)!.zoneSuggeree, vers: l.zoneSuggeree }));
        const fusions = lignes.filter((l) => l.fusion).map((l) => l.nom);
        if (supprimees.length > 0 || zonesChangees.length > 0 || fusions.length > 0) {
          await enregistrerCorrectionsIA(db, journalId, { supprimees, zonesChangees, fusions });
        }
        journalTicketId.current = null;
      }
      const nb = await validerLignesTicket(db, foyerId, lignes);
      setMessage(`${nb} article${nb > 1 ? "s" : ""} rangé${nb > 1 ? "s" : ""} dans le stock.`);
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
    produits_connus: nomsProduits,
  };

  /** Applique localement les actions proposées par le modèle (jamais de SQL dans l'IA). */
  const appliquerActions = async (
    actions: ActionIA[],
    source: "assistant" | "dictee" = "assistant",
  ): Promise<string[]> => {
    const { db, foyerId } = await getDatabase();
    const faits = await appliquerActionsIA(db, foyerId, actions, { source });
    if (faits.length > 0) await rafraichir();
    return faits;
  };

  /** Dictée : texte → actions → application locale (les actions à confirmer restent à l'Assistant). */
  const dicter = async (texteDit: string): Promise<string> => {
    if (!iaPrete) return "Le moteur IA local n'est pas joignable (npm run ai).";
    try {
      const reponse = await interpreterDictee(texteDit, contexteIA.produits_connus, contexteIA);
      const { db, foyerId } = await getDatabase();
      await journaliserReponseIA(db, foyerId, "dictee", texteDit, reponse);
      const directes = reponse.actions.filter((a) => !a.confirmation_requise);
      const faits = await appliquerActions(directes, "dictee");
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

  /** Ouvre l'entrée du ticket (texte collé par l'utilisateur, en attendant l'OCR photo). */
  const ouvrirTicket = () => setRoute({ nom: "ticket", etape: "saisie" });

  /** Analyse le texte réel du ticket avec le modèle, puis ouvre l'écran de validation. */
  const analyserTexteTicket = async (texteTicket: string): Promise<string | null> => {
    if (!iaPrete) return "Le moteur IA local n'est pas joignable. Lancez « npm run ai » puis réessayez.";
    try {
      const reponse = await analyserTicket(texteTicket, nomsProduits);
      if (reponse.articles.length === 0) return "Aucun article reconnu dans ce texte.";
      const { db, foyerId } = await getDatabase();
      journalTicketId.current = await journaliserReponseIA(db, foyerId, "ticket", texteTicket, reponse);

      // Doublons avec le ticket (brief §9) : un article déjà coché ces dernières heures propose la fusion.
      const lignes: LigneTicket[] = [];
      for (let i = 0; i < reponse.articles.length; i++) {
        const a = reponse.articles[i];
        const fusion = await trouverFusionTicket(db, foyerId, a.nom);
        lignes.push({
          id: `ia-${Date.now()}-${i}`,
          nom: a.nom,
          quantite: a.quantite ?? null,
          unite: a.unite ?? null,
          note: a.note ?? a.conseil ?? null,
          portions: a.portions_suggerees ?? null,
          zoneSuggeree: a.zone_conseillee,
          fusion,
        });
      }
      setLignesTicket(lignes);
      setTicketMagasin(reponse.magasin === "marche" ? "marche" : "supermarche");
      setRoute({ nom: "ticket", etape: "validation" });
      return null;
    } catch (e) {
      return `Analyse impossible : ${e instanceof Error ? e.message : String(e)}`;
    }
  };

  /** Journalise chaque réponse de l'assistant (journal_ia). */
  const journaliserAssistant = async (entree: string, reponse: unknown) => {
    const { db, foyerId } = await getDatabase();
    await journaliserReponseIA(db, foyerId, "assistant", entree, reponse);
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

  if (supabaseConfigure && !authPrete) {
    return (
      <SafeAreaView style={[st.ecran, st.centre]}>
        <ActivityIndicator color={C.primary} />
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.onSurfaceVariant }}>
          Connexion…
        </Text>
      </SafeAreaView>
    );
  }

  if (supabaseConfigure && !session) {
    return (
      <SafeAreaView style={st.ecran}>
        <StatusBar style="dark" />
        <View style={st.cadre}>
          <ConnexionScreen />
        </View>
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

  const onglet: Onglet = route.nom === "ticket" || route.nom === "gaspillage" ? "stock" : route.nom;

  return (
    <SafeAreaView style={st.ecran}>
      <StatusBar style="dark" />
      <View style={st.cadre}>
        {route.nom === "ticket" ? (
          route.etape === "saisie" ? (
            <TicketTexteScreen
              iaDisponible={iaPrete}
              onRetour={() => setRoute({ nom: "stock" })}
              onAnalyser={analyserTexteTicket}
            />
          ) : (
            <ValidationTicketScreen
              lignes={lignesTicket}
              magasin={ticketMagasin}
              onRetour={() => setRoute({ nom: "stock" })}
              onValider={validerTicket}
            />
          )
        ) : route.nom === "gaspillage" ? (
          <GaspillageScreen jetes={gaspillage} onRetour={() => setRoute({ nom: "accueil" })} />
        ) : (
          <>
            <Entete
              statut={`${heureCourte()} · Maison`}
              onDeconnexion={supabaseConfigure ? () => void supabase?.auth.signOut() : undefined}
            />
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
                gaspillage={gaspillage.length}
                onOuvrirGaspillage={() => setRoute({ nom: "gaspillage" })}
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
              <CoursesScreen
                liste={liste}
                coches={coches}
                fond={fond}
                stock={stock}
                onCocher={cocher}
                onDecocher={decocher}
                onAjouter={ajouterArticleListe}
                onAjouterFond={ajouterFond}
                onRetirerFond={retirerFond}
                onBasculerDeclencheur={basculerFond}
              />
            )}

            {route.nom === "assistant" && (
              <AssistantScreen
                contexte={contexteIA}
                iaDisponible={iaPrete}
                onAppliquerActions={appliquerActions}
                onReponseIA={journaliserAssistant}
              />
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
