import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, Slot, useLocalSearchParams, usePathname } from "expo-router";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView, KeyboardProvider, KeyboardToolbar } from "react-native-keyboard-controller";
import { useClavierVisible } from "./src/ui/clavier";
import type { VueStock } from "./src/db/rules/recherche";
import { useDonneesFoyer } from "./src/features/foyer/donnees";
import { creerCommandesFoyer } from "./src/features/foyer/commandes";
import { useBrouillon } from "./src/features/ticket/useBrouillon";
import { editionVide, sauverBrouillon, type BrouillonTicket } from "./src/db/repositories/brouillons";
import { newId } from "./src/lib/uuid";
import { ConversationProvider, useConversation } from "./src/features/ai/conversation";
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { EcranChargement } from "./src/ui/EcranChargement";
import { useFonts } from "expo-font";
import type { Session } from "@supabase/supabase-js";
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { Newsreader_600SemiBold } from "@expo-google-fonts/newsreader";
import { IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono";

import { changerFoyer, exporterBaseBloquee, generationFoyer, getDatabase, getDatabasePourFoyer } from "./src/db/client";
import { actionAnnulable, annulerAction, type Annulation } from "./src/db/repositories/annulations";
import { sauverDemarrage, terminerDemarrage } from "./src/db/repositories/demarrage";
import { DemarrageScreen } from "./src/screens/Demarrage";
import { GestionRappels } from "./src/screens/GestionRappels";
import { changerException } from "./src/db/repositories/rappels";
import { SauvegardesScreen } from "./src/screens/Sauvegardes";
import { atomique } from "./src/db/transaction";
import { sauverPreferences, sauverRayons, type Rayon, type Preferences } from "./src/db/repositories/parametres";
import { calculerRappels, calculerRappelsMenage } from "./src/db/rules/rappels";
import { contexteDepuisStock, prioriteMenage } from "./src/db/rules/menage";
import { reconcilierNotifications } from "./src/features/notifications";
import { ParametresScreen } from "./src/screens/Parametres";
import { ProduitScreen } from "./src/screens/Produit";
import { autoCompleterListe } from "./src/db/repositories/courses";
import { enregistrerCorrectionsIA, journaliserReponseIA } from "./src/db/repositories/journal";
import { modifierProduit, type ProduitInput } from "./src/db/repositories/produits";
import {
  modifierLot,
  ouvrirLot,
} from "./src/db/repositories/stock";
import type { Zone } from "./src/db/types";
import { appliquerActionsIA } from "./src/features/ai/actions";
import { supabase, supabaseConfigure } from "./src/features/auth/supabase";
import {
  analyserTicket,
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
import { Entete, NavBas, Toast, type Onglet } from "./src/ui/composants";
import { C, F, O, T } from "./src/ui/theme";
import { heureCourte } from "./src/ui/format";
import { RepasScreen } from "./src/screens/Repas";

type Route =
  | { nom: "accueil" | "stock" | "courses" | "repas" | "assistant"; zone?: Zone }
  | { nom: "ticket"; etape: "saisie" | "validation" }
  | { nom: "gaspillage" };


function useDomaState() {
  const conversation = useConversation();
  const { setEnAttente, setMessages, setSaisie, compteRef } = conversation;
  const { originesCourses, menus, demarrage, exceptions, foyerId: foyerCourant, preferences, rayons, stock, bientot, liste, coches, fond, catalogue, gaspillage, nomsProduits, chargement, erreur, rafraichir, tachesMenage, modeMenage } = useDonneesFoyer();
  const [policesPretes, erreurPolice] = useFonts({
    Newsreader_600SemiBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    IBMPlexMono_500Medium,
  });

  const chemin = usePathname();
  const params = useLocalSearchParams<{ zone?: Zone }>();
  const [vueStock, setVueStock] = useState<VueStock>({ zone: params.zone === "congelateur" || params.zone === "placard" ? params.zone : "frigo", recherche: "", filtre: "tous" });
  const route: Route = chemin === "/ticket" ? { nom: "ticket", etape: "saisie" }
    : chemin === "/validation" ? { nom: "ticket", etape: "validation" }
    : chemin === "/gaspillage" ? { nom: "gaspillage" }
    : ["/menus", "/menage", "/courses-menus", "/recettes", "/recette", "/edition-recette", "/preferences-cuisine", "/idees-recettes"].includes(chemin) ? { nom: "repas" }
    : { nom: chemin === "/stock" ? "stock" : chemin === "/courses" ? "courses" : chemin === "/assistant" ? "assistant" : "accueil", zone: params.zone };
  const setRoute = useCallback((cible: Route) => {
    if (cible.nom === "stock" && cible.zone) setVueStock((vue) => ({ ...vue, zone: cible.zone! }));
    if (cible.nom === "ticket") router.push(cible.etape === "validation" ? "/validation" : "/ticket");
    else if (cible.nom === "stock" && cible.zone) router.navigate({ pathname: "/stock", params: { zone: cible.zone } });
    else router.navigate(cible.nom === "accueil" ? "/" : cible.nom === "repas" ? "/menus" : `/${cible.nom}`);
  }, []);
  const [message, setMessage] = useState<string | null>(null);
  const [annulation, setAnnulation] = useState<Annulation | null>(null);
  const [iaPrete, setIaPrete] = useState(false);
  const { brouillon, pret: brouillonPret, erreurBrouillon, modifierBrouillon, flushBrouillon, terminerBrouillon } = useBrouillon(foyerCourant);
  const lignesTicket = brouillon?.lignes ?? [];
  const ticketMagasin = brouillon?.magasin ?? "supermarche";
  const [session, setSession] = useState<Session | null>(null);
  const [authPrete, setAuthPrete] = useState(!supabaseConfigure);

  // Session Supabase (Auth e-mail obligatoire pour les fonctions IA, brief §5).
  useEffect(() => {
    if (!supabase) return;
    let actif = true;
    let compte: string | null | undefined;
    const actualiser = (nouvelle: Session | null) => {
      if (!actif) return;
      if (compte !== undefined && compte !== (nouvelle?.user.id ?? null)) {
        compteRef.current++;
        setEnAttente([]);
        setMessages([]);
        setSaisie("");
        setMessage("Compte IA modifié. Le foyer local reste celui de ce téléphone ; les confirmations précédentes ont été annulées.");
      }
      compte = nouvelle?.user.id ?? null;
      setSession(nouvelle);
      setAuthPrete(true);
    };
    void supabase.auth.getSession().then(({ data }) => { if (compte === undefined) actualiser(data.session ?? null); }).catch(() => { actualiser(null); setMessage("Session indisponible. Vous pouvez continuer hors ligne."); });
    const { data: abonnement } = supabase.auth.onAuthStateChange((_evenement, nouvelle) => actualiser(nouvelle));
    return () => {
      actif = false;
      abonnement.subscription.unsubscribe();
    };
  }, [setEnAttente, setMessages, setSaisie, compteRef]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token]);


  const sauverReglages = async (p: Preferences, r: Rayon[]) => {
    const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
    await atomique(db, async (tx) => { await sauverPreferences(tx, foyerId, p); await sauverRayons(tx, foyerId, r); });
    await rafraichir();
  };

  useEffect(() => {
    const abonnement = AppState.addEventListener("change", (etat) => {
      if (etat === "active") {
        void rafraichir().catch((e) => setMessage(e instanceof Error ? e.message : "Actualisation impossible."));
        void santeIA().then((s) => setIaPrete(Boolean(s.ok))).catch(() => setIaPrete(false));
      }
    });
    return () => abonnement.remove();
  }, [rafraichir]);

  useEffect(() => {
    if (chargement || erreur) return;
    const rappels = [
      ...calculerRappels(stock, liste, preferences, new Date(), null, exceptions, menus.repas),
      ...calculerRappelsMenage(tachesMenage, preferences, modeMenage, contexteDepuisStock(stock), new Date()),
    ];
    void reconcilierNotifications(rappels).catch((e) => setMessage(e instanceof Error ? e.message : "Planification des rappels impossible."));
  }, [stock, liste, preferences, exceptions, chargement, erreur, tachesMenage, modeMenage, menus.repas]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let nettoyer: (() => void) | undefined;
    let actif = true;
    void import("expo-notifications").then(async (n) => {
      const ouvrir = (reponse: import("expo-notifications").NotificationResponse) => {
        const destination = reponse.notification.request.content.data?.destination;
        if (destination === "/stock" || destination === "/courses" || destination === "/menus" || destination === "/menage") router.navigate(destination);
      };
      if (!actif) return;
      const abonnement = n.addNotificationResponseReceivedListener(ouvrir);
      nettoyer = () => abonnement.remove();
      const initiale = await n.getLastNotificationResponseAsync();
      if (actif && initiale) { ouvrir(initiale); await n.clearLastNotificationResponseAsync(); }
    }).catch(() => undefined);
    return () => { actif = false; nettoyer?.(); };
  }, []);


  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  /** Exécute une écriture puis relance la règle de liste automatique (brief §9). */
  const appliquer = async (action: () => Promise<void>) => {
    try {
      await action();
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      await autoCompleterListe(db, foyerId);
      await rafraichir();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
      throw e;
    }
  };

  const { modifierCourses, retirerArticleListe, modifierFond, cyclerNiveau, congeler, ajouterCourses, creerAuStock, cocher, decocher, ajouterArticleListe, ajouterFond, retirerFond, basculerFond } = useMemo(() => creerCommandesFoyer(rafraichir, setMessage, setAnnulation, foyerCourant), [rafraichir, foyerCourant]);

  const validerTicket = async (lignes: LigneTicket[]) => {
    await flushBrouillon();
    await appliquer(async () => {
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      // Corrections de l'utilisateur par rapport à la proposition du modèle (journal_ia).
      const journalId = brouillon?.journalId;
      const nb = await atomique(db, async (tx) => {
        if (journalId) await enregistrerCorrectionsIA(tx, journalId, { avant: lignesTicket, apres: lignes });
        const nombre = await validerLignesTicket(tx, foyerId, lignes);
        if (brouillon) await sauverBrouillon(tx, foyerId, { ...brouillon, etape: "importe" });
        return nombre;
      });
      terminerBrouillon();
      setMessage(`${nb} article${nb > 1 ? "s" : ""} rangé${nb > 1 ? "s" : ""} dans le stock.`);
    });
  };

  // --- Moteur IA -----------------------------------------------------------

  const contexteIA: ContexteIA = {
    parametres: { localisation: preferences.localisation, devise: preferences.devise },
    stock: stock.map((s) => ({
      id: s.id,
      nom: s.nom,
      zone: s.zone,
      niveau: s.niveau,
      quantite: s.quantite,
      unite: s.unite,
    })),
    liste: liste.map((l) => ({ libelle: l.libelle, magasin: l.magasin, rayon: l.rayon })),
    produits_connus: nomsProduits,
    menage: (() => {
      const maintenant = new Date();
      return {
        mode: modeMenage,
        taches: tachesMenage
          .filter((t) => !t.deleted_at)
          .map((t) => {
            const priorite = prioriteMenage(t, maintenant);
            return {
              id: t.id,
              nom: t.nom,
              piece: t.piece,
              frequence_jours: t.frequence_jours,
              duree_min: t.duree_min,
              essentielle: t.essentielle === 1,
              dernier_fait_le: t.dernier_fait_le,
              reportee_jusqua: t.reportee_jusqua,
              etat: priorite.niveau,
              libelle: priorite.libelle,
            };
          }),
      };
    })(),
  };

  /** Applique localement les actions proposées par le modèle (jamais de SQL dans l'IA). */
  const appliquerActions = async (
    actions: ActionIA[],
    source: "assistant" | "dictee" = "assistant",
  ): Promise<string[]> => {
    const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
    const faits = await appliquerActionsIA(db, foyerId, actions, { source });
    if (faits.length > 0) await rafraichir();
    return faits;
  };

  /** Dictée : texte → actions → application locale (les actions à confirmer restent à l'Assistant). */
  const dicter = async (texteDit: string): Promise<string> => {
    if (supabaseConfigure && !session) throw new Error("Connectez-vous dans les paramètres pour utiliser l’assistant.");
    try {
      const compteDepart = compteRef.current;
      const reponse = await interpreterDictee(texteDit, contexteIA.produits_connus, contexteIA);
      if (compteDepart !== compteRef.current) throw new Error("Compte changé pendant la dictée. Aucune action appliquée.");
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      await journaliserReponseIA(db, foyerId, "dictee", texteDit, reponse);
      if (compteDepart !== compteRef.current) throw new Error("Compte changé pendant la dictée. Aucune action appliquée.");
      const directes = reponse.actions.filter((a) => !a.confirmation_requise);
      const aConfirmer = reponse.actions.filter((a) => a.confirmation_requise);
      conversation.setEnAttente((avant) => [...avant, ...aConfirmer.map((action, i) => ({ id: `dictee-${Date.now()}-${i}`, action }))]);
      const faits = await appliquerActions(directes, "dictee");
      const bloques = aConfirmer.length;
      const detail = faits.length > 0 ? ` (${faits.join(", ")})` : "";
      const suite = bloques > 0 ? ` — ${bloques} action(s) à confirmer dans l'Assistant.` : "";
      const msg = `${reponse.reponse || "C'est noté."}${detail}${suite}`;
      setMessage(msg);
      return msg;
    } catch (e) {
      const msg = `Dictée : ${e instanceof Error ? e.message : String(e)}`;
      setMessage(msg);
      throw e;
    }
  };

  /** Ouvre l'entrée du ticket (texte collé par l'utilisateur, en attendant l'OCR photo). */
  const ouvrirTicket = () => setRoute({ nom: "ticket", etape: "saisie" });

  /** Analyse le texte réel du ticket avec le modèle, puis ouvre l'écran de validation. */
  const analyserTexteTicket = async (texteTicket: string, magasin: "supermarche" | "marche" = "supermarche"): Promise<string | null> => {
    if (supabaseConfigure && !session) return "Connectez-vous dans les paramètres pour analyser un ticket.";
    try {
      const generation = generationFoyer;
      const reponse = await analyserTicket(texteTicket, nomsProduits, { ...preferences, magasin });
      if (generation !== generationFoyer) throw new Error("Le foyer a changé pendant l’analyse. Aucun article n’a été importé.");
      if (reponse.articles.length === 0) return "Aucun article reconnu dans ce texte.";
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      const journalId = await journaliserReponseIA(db, foyerId, "ticket", texteTicket, reponse);
      const ticketId = newId();

      // Doublons avec le ticket (brief §9) : un article déjà coché ces dernières heures propose la fusion.
      const lignes: LigneTicket[] = [];
      for (let i = 0; i < reponse.articles.length; i++) {
        const a = reponse.articles[i];
        const fusion = await trouverFusionTicket(db, foyerId, a.nom);
        lignes.push({
          id: `${ticketId}:${i}`,
          confiance: a.confiance,
          nom: a.nom,
          quantite: a.quantite ?? null,
          unite: a.unite ?? null,
          note: a.note ?? a.conseil ?? null,
          portions: a.portions_suggerees ?? null,
          zoneSuggeree: a.zone_conseillee,
          produit: { categorie: a.categorie, dureeFrigoJ: a.duree_vie_frigo_j, dureeCongelateurJ: a.duree_vie_congelateur_j, dureePlacardJ: a.duree_vie_placard_j, dureeOuvertJ: a.duree_vie_ouvert_j, conseilConservation: a.conseil },
          fusion,
        });
      }
      if (generation !== generationFoyer) throw new Error("Le foyer a changé. Analyse interrompue sans import.");
      const suivant: BrouillonTicket = { version: 1, id: ticketId, texte: texteTicket, magasin, etape: "validation", lignes, journalId, edition: editionVide() };
      await sauverBrouillon(db, foyerId, suivant);
      modifierBrouillon(suivant);
      setRoute({ nom: "ticket", etape: "validation" });
      return null;
    } catch (e) {
      return `Analyse impossible : ${e instanceof Error ? e.message : String(e)}`;
    }
  };

  /** Journalise chaque réponse de l'assistant (journal_ia). */
  const journaliserAssistant = async (entree: string, reponse: unknown) => {
    const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
    await journaliserReponseIA(db, foyerId, "assistant", entree, reponse);
  };

  const activerFoyer = async (id: string) => {
    await flushBrouillon();
    await changerFoyer(id);
    compteRef.current++;
    setEnAttente([]); setMessages([]); setSaisie("");
    setMessage(null); setAnnulation(null);
    setVueStock({ zone: "frigo", recherche: "", filtre: "tous" });
    await reconcilierNotifications([]).catch(() => setMessage("Foyer changé. La programmation des rappels n’a pas pu être réinitialisée ; vérifiez-la dans les paramètres."));
    try { await rafraichir(); }
    catch { await changerFoyer(foyerCourant); await rafraichir(); throw new Error("La copie est conservée, mais son ouverture a échoué. Le foyer précédent a été réactivé."); }
    router.replace("/");
  };
  return { originesCourses, menus, demarrage, exceptions, brouillon, brouillonPret, erreurBrouillon, modifierBrouillon, flushBrouillon, modifierCourses, retirerArticleListe, modifierFond, vueStock, setVueStock, annulation, setAnnulation, foyerCourant, activerFoyer, catalogue, rafraichir, preferences, rayons, sauverReglages, tachesMenage, modeMenage, route, setRoute, policesPretes, erreurPolice, chargement, erreur, stock, bientot, liste, coches, fond, gaspillage, message, setMessage, iaPrete, lignesTicket, ticketMagasin, session, authPrete, contexteIA, cyclerNiveau, congeler, ajouterCourses, creerAuStock, cocher, decocher, ajouterArticleListe, ajouterFond, retirerFond, basculerFond, validerTicket, appliquerActions, dicter, ouvrirTicket, analyserTexteTicket, journaliserAssistant };
}

// Le splash natif (bleu nuit + logo) reste affiché jusqu’au premier rendu React,
// puis laisse place à l’écran de préparation animé (même fond, même logo).
void SplashScreen.preventAutoHideAsync().catch(() => {});

const DomaContext = createContext<ReturnType<typeof useDomaState> | null>(null);

export function useDoma() {
  const contexte = useContext(DomaContext);
  if (!contexte) throw new Error("Foyer non initialisé.");
  return contexte;
}

export default function App() {
  useEffect(() => {
    const tache = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => {});
    });
    return () => cancelAnimationFrame(tache);
  }, []);
  return <SafeAreaProvider><KeyboardProvider><ConversationProvider><FoyerProvider /></ConversationProvider></KeyboardProvider></SafeAreaProvider>;
}

function FoyerProvider() {
  const etat = useDomaState();
  return (
    <DomaContext.Provider value={etat}>
      {Platform.OS === "android" ? (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Slot key={etat.foyerCourant} />
        </KeyboardAvoidingView>
      ) : (
        <Slot key={etat.foyerCourant} />
      )}
      <AnnulationCourante />
      {Platform.OS === "ios" ? <KeyboardToolbar><KeyboardToolbar.Prev /><KeyboardToolbar.Next /><KeyboardToolbar.Done text="Terminé" /></KeyboardToolbar> : null}
    </DomaContext.Provider>
  );
}

function AnnulationCourante() {
  const { annulation, setAnnulation, foyerCourant, rafraichir, setMessage } = useDoma();
  const insets = useSafeAreaInsets();
  const [occupe, setOccupe] = useState(false);
  const verrouRef = useRef(false);
  useEffect(() => {
    if (!annulation) return;
    const timer = setTimeout(() => setAnnulation(null), Math.max(0, Date.parse(annulation.expireLe) - Date.now()));
    return () => clearTimeout(timer);
  }, [annulation, setAnnulation]);
  if (!annulation) return null;
  return <View accessibilityLiveRegion="polite" style={{ position: "absolute", left: 16, right: 16, top: insets.top + 12, padding: 16, gap: 8, borderRadius: 12, backgroundColor: C.primary, ...O.flottant }}><Text style={[T.labelLg, { color: C.onPrimary }]}>Action enregistrée</Text><Pressable accessibilityRole="button" disabled={occupe} onPress={() => { if (verrouRef.current) return; verrouRef.current = true; setOccupe(true); void getDatabase().then(({ db }) => annulerAction(db, foyerCourant, annulation.id)).then(rafraichir).then(() => setMessage("Action annulée.")).catch((e) => setMessage(e instanceof Error ? e.message : "Annulation impossible.")).finally(() => { verrouRef.current = false; setOccupe(false); setAnnulation(null); }); }} style={{ paddingVertical: 12 }}><Text style={[T.labelLg, { color: C.onPrimary }]}>{occupe ? "Annulation…" : "Annuler"}</Text></Pressable></View>;
}

export function DomaPage() {
  const conversation = useConversation();
  const { originesCourses, menus, demarrage, exceptions, brouillon, brouillonPret, erreurBrouillon, modifierBrouillon, flushBrouillon, modifierCourses, retirerArticleListe, modifierFond, vueStock, setVueStock, setAnnulation, foyerCourant, activerFoyer, catalogue, rafraichir, preferences, rayons, sauverReglages, tachesMenage, modeMenage, route, setRoute, policesPretes, erreurPolice, chargement, erreur, stock, bientot, liste, coches, fond, gaspillage, message, setMessage, iaPrete, lignesTicket, ticketMagasin, session, authPrete, contexteIA, cyclerNiveau, congeler, ajouterCourses, creerAuStock, cocher, decocher, ajouterArticleListe, ajouterFond, retirerFond, basculerFond, validerTicket, appliquerActions, dicter, ouvrirTicket, analyserTexteTicket, journaliserAssistant } = useDoma();
  const clavierVisible = useClavierVisible();
  const chemin = usePathname();
  const { id: lotId, action: premiereAction } = useLocalSearchParams<{ id?: string; action?: string }>();
  useEffect(() => { if (chemin === "/connexion" && session) router.replace("/"); }, [chemin, session]);
  useEffect(() => { if (!chargement && !erreur && !demarrage.termine && chemin !== "/demarrage" && chemin !== "/connexion") router.replace("/demarrage"); }, [chargement, erreur, demarrage.termine, chemin]);
  const securiser = <A extends unknown[],>(action: (...args: A) => Promise<unknown>) => async (...args: A): Promise<void> => { await action(...args).catch(() => undefined); };
  if ((!policesPretes && !erreurPolice) || chargement) {
    return <EcranChargement message="Préparation du foyer…" />;
  }

  if (chemin === "/connexion" && supabaseConfigure && !authPrete) {
    return <EcranChargement message="Connexion…" />;
  }

  if (chemin === "/connexion") {
    return (
      <SafeAreaView style={st.ecran}>
        <StatusBar style="dark" />
        <View style={st.cadre}>
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/")} style={{ padding: 16 }}><Text style={[T.labelLg, { color: C.primary }]}>Revenir au foyer hors ligne</Text></Pressable>
          <ConnexionScreen />
        </View>
      </SafeAreaView>
    );
  }

  if (erreur) {
    return (
      <SafeAreaView style={[st.ecran, st.centre]}>
        <Text style={{ fontFamily: F.semibold, fontSize: 16, color: C.onSurface, textAlign: "center" }}>
          Impossible d’ouvrir la base locale
        </Text>
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.onSurfaceVariant, textAlign: "center" }}>
          {erreur}
        </Text>
        <Text style={[T.bodyVariant, { textAlign: "center" }]}>La copie technique contient toute la base, y compris le journal IA. Elle n’est pas chiffrée : conservez-la dans un emplacement privé.</Text>
        <Pressable accessibilityRole="button" onPress={() => void exporterBaseBloquee().then(() => setMessage("Copie de récupération créée. Gardez-la dans un emplacement sûr.")).catch((e) => setMessage(e instanceof Error ? e.message : "Export impossible."))} style={{ padding: 16 }}><Text style={T.labelLg}>Exporter la base sans la modifier</Text></Pressable>
        {message ? <Text accessibilityRole="alert" style={T.bodyVariant}>{message}</Text> : null}
      </SafeAreaView>
    );
  }

  if (chemin === "/demarrage") return <SafeAreaView style={st.ecran}><DemarrageScreen key={foyerCourant} progression={demarrage} onProgression={async (etat) => { const { db, foyerId } = await getDatabasePourFoyer(foyerCourant); await sauverDemarrage(db, foyerId, { ...etat, termine: demarrage.termine }); }} onTerminer={async (selection, action) => { const { db, foyerId } = await getDatabasePourFoyer(foyerCourant); await terminerDemarrage(db, foyerId, selection); await rafraichir(); if (action === "ticket") router.replace("/ticket"); else if (action === "restaurer") router.replace("/sauvegardes"); else if (action === "plus-tard") router.replace("/"); else router.replace({ pathname: "/stock", params: { action } }); }} /></SafeAreaView>;
  if (!demarrage.termine) return <SafeAreaView style={st.ecran}><ActivityIndicator color={C.primary} /></SafeAreaView>;
  if (route.nom === "ticket" && !brouillonPret) return <SafeAreaView style={st.ecran}><ActivityIndicator color={C.primary} /><Text style={T.bodyVariant}>Lecture du brouillon…</Text></SafeAreaView>;
  if (chemin === "/produit") {
    const lot = stock.find((s) => s.id === lotId);
    const produit = catalogue.find((p) => p.id === lot?.produit_id);
    if (!lot || !produit) return <SafeAreaView style={st.ecran}><Text style={T.bodyVariant}>Ce lot n’est plus disponible.</Text><Pressable onPress={() => router.navigate("/stock")}><Text style={T.labelLg}>Revenir au stock</Text></Pressable></SafeAreaView>;
    return <SafeAreaView style={st.ecran}><ProduitScreen key={lot.id} planning={menus} lot={lot} produit={produit} rayons={rayons} onSauver={async (p: ProduitInput, valeurs) => {
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      await atomique(db, async (tx) => { await modifierProduit(tx, foyerId, produit.id, p); await modifierLot(tx, lot.id, valeurs); });
      await rafraichir();
    }} onAction={async (action) => {
      const { db, foyerId } = await getDatabasePourFoyer(foyerCourant);
      const trace = await atomique(db, async (tx) => {
        if (action === "ouvert") { await ouvrirLot(tx, lot.id); await autoCompleterListe(tx, foyerId); return null; }
        return actionAnnulable(tx, foyerId, lot.id, action === "consomme" || action === "jete" ? { type: action } : { type: "transfert", zone: action });
      });
      await rafraichir();
      if (trace) setAnnulation(trace);
    }} /></SafeAreaView>;
  }
  if (chemin === "/sauvegardes") return <SafeAreaView style={st.ecran}><SauvegardesScreen foyerId={foyerCourant} onActiver={activerFoyer} /></SafeAreaView>;
  if (chemin === "/parametres") return <SafeAreaView style={st.ecran}><ParametresScreen foyerId={foyerCourant} onChangement={rafraichir} rappels={<GestionRappels stock={stock} liste={liste} preferences={preferences} exceptions={exceptions} onException={async (e) => { const { db, foyerId } = await getDatabasePourFoyer(foyerCourant); await changerException(db, foyerId, e); await rafraichir(); }} />} preferences={preferences} rayons={rayons} connecte={Boolean(session)} onSauver={sauverReglages} /></SafeAreaView>;

  const onglet: Onglet = route.nom === "ticket" || route.nom === "gaspillage" ? "stock" : route.nom;

  return (
    <SafeAreaView style={st.ecran}>
      <StatusBar style="dark" />
      <View style={st.cadre}>
        {erreurBrouillon ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error, padding: 16 }]}>{erreurBrouillon}</Text> : null}
        {route.nom === "ticket" ? (
          route.etape === "saisie" ? (
            <TicketTexteScreen
              brouillon={brouillon}
              onReprendre={() => setRoute({ nom: "ticket", etape: "validation" })}
              onAbandonner={async () => { modifierBrouillon(null); await flushBrouillon(); }}
              onFlush={flushBrouillon}
              onTexte={(texte, magasin) => { if (brouillon?.etape === "validation" || (!brouillon && !texte.trim())) return; if (brouillon?.texte === texte && brouillon.magasin === magasin) return; modifierBrouillon({ version: 1, id: brouillon?.id ?? newId(), texte, magasin, etape: "texte", lignes: [], journalId: null, edition: editionVide() }); }}
              iaDisponible={!supabaseConfigure || Boolean(session)}
              onRetour={() => setRoute({ nom: "stock" })}
              onAnalyser={analyserTexteTicket}
            />
          ) : (
            <ValidationTicketScreen
              key={brouillon?.id ?? "vide"}
              edition={brouillon?.edition ?? editionVide()}
              onEdition={(edition) => { if (brouillon && JSON.stringify(brouillon.edition) !== JSON.stringify(edition)) modifierBrouillon({ ...brouillon, edition }); }}
              onFlush={flushBrouillon}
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
              onParametres={() => router.push("/parametres")}
              onDeconnexion={supabaseConfigure ? () => void supabase?.auth.signOut() : undefined}
            />

            {route.nom === "accueil" && (
              <AccueilScreen
                stock={stock}
                catalogue={catalogue}
                onOuvrirLot={(id) => router.push({ pathname: "/produit", params: { id } })}
                onAssistant={(message) => { if (message) conversation.setSaisie(message); router.navigate("/assistant"); }}
                bientot={bientot}
                liste={liste}
                onCongeler={securiser(congeler)}
                onAjouterCourses={securiser(ajouterCourses)}
                onOuvrirCourses={() => setRoute({ nom: "courses" })}
                onOuvrirStock={(zone) => setRoute({ nom: "stock", zone })}
                onScan={() => void ouvrirTicket()}
                gaspillage={gaspillage.length}
                onOuvrirGaspillage={() => setRoute({ nom: "gaspillage" })}
              />
            )}

            {route.nom === "stock" && (
              <StockScreen
                foyerId={foyerCourant}
                iaDisponible={!supabaseConfigure || Boolean(session)}
                planning={menus}
                key={route.zone ?? "stock"}
                stock={stock}
                premiereAction={premiereAction}
                vue={vueStock}
                onVueChange={setVueStock}
                onCycler={securiser(cyclerNiveau)}
                onPhotoTicket={() => void ouvrirTicket()}
                onAjouter={creerAuStock}
                onDicter={dicter}
              />
            )}

            {route.nom === "courses" && (
              <CoursesScreen
          origines={originesCourses}
                liste={liste}
                coches={coches}
                fond={fond}
                stock={stock}
                onCocher={cocher}
                onDecocher={decocher}
                onModifier={modifierCourses}
                onRetirer={securiser(retirerArticleListe)}
                onModifierFond={modifierFond}
                onAjouter={ajouterArticleListe}
                onAjouterFond={ajouterFond}
                onRetirerFond={securiser(retirerFond)}
                onBasculerDeclencheur={securiser(basculerFond)}
              />
            )}

            {route.nom === "repas" && <RepasScreen key={foyerCourant} foyerId={foyerCourant} planning={menus} stock={stock} catalogue={catalogue} iaDisponible={!supabaseConfigure || Boolean(session)} signaler={setMessage} onChangement={rafraichir} />}

            {route.nom === "assistant" && (
              <AssistantScreen
                contexte={contexteIA}
                iaDisponible={!supabaseConfigure || Boolean(session)}
                onAppliquerActions={appliquerActions}
                onReponseIA={journaliserAssistant}
              />
            )}

            {!clavierVisible ? <NavBas onglet={onglet} onChange={(o) => setRoute({ nom: o })} /> : null}
            <Toast texte={message} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: C.surfaceLowest },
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
