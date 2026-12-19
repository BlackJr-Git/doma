import { useEffect, useRef } from "react";
import { EviterClavier } from "../ui/clavier";
import { useConversation } from "../features/ai/conversation";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import ArrowUp02Icon from "@hugeicons/core-free-icons/ArrowUp02Icon";
import CottageIcon from "@hugeicons/core-free-icons/CottageIcon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import StopIcon from "@hugeicons/core-free-icons/StopIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";

import { Chip } from "../ui/composants";
import { C, F, O, R, S, T } from "../ui/theme";
import {
  demanderAssistant,
  type ActionIA,
  type ContexteIA,
  type MessageIA,
} from "../features/ai/client";
import { useDictee } from "../features/voice/useDictee";

interface Message {
  id: string;
  role: "user" | "doma";
  texte: string;
  meta?: string;
}

interface ActionEnAttente {
  id: string;
  action: ActionIA;
}

interface Props {
  contexte: ContexteIA;
  iaDisponible: boolean;
  onAppliquerActions: (actions: ActionIA[]) => Promise<string[]>;
  /** Journalise la réponse brute du modèle (journal_ia). */
  onReponseIA?: (entree: string, reponse: unknown) => void | Promise<void>;
}

const SUGGESTIONS = ["Qu'est-ce que j'ai au congélateur ?", "J'ai fini le lait", "Ajoute du café à la liste", "Qu'est-ce que je peux faire ce soir ?"];

function decrireAction(action: ActionIA): { titre: string; texte: string } {
  const p: Record<string, unknown> = action.params;
  const nom = String(p.produit ?? p.produit_ou_libelle ?? "ce produit");
  const tache = String(p.tache ?? p.nom ?? "cette tâche");
  switch (action.outil) {
    case "reporter_tache":
      return { titre: `Reporter ${tache}`, texte: `Reporter « ${tache} » de ${String(p.jours ?? 1)} jour(s) ?` };
    case "marquer_tache_faite":
      return { titre: `Terminer ${tache}`, texte: `Marquer « ${tache} » comme faite ?` };
    case "ajouter_tache":
      return { titre: "Ajouter une tâche", texte: `Ajouter « ${tache} » au ménage ?` };
    case "proposer_seance_menage":
      return { titre: "Proposer une séance", texte: "Proposer une séance de ménage adaptée ?" };
    case "retirer_stock":
      return {
        titre: p.raison === "jete" ? `Jeter ${nom}` : `Retirer ${nom}`,
        texte:
          p.raison === "jete"
            ? `Marquer « ${nom} » comme jeté ?`
            : `Marquer « ${nom} » comme consommé et le sortir du stock ?`,
      };
    case "transferer":
      return {
        titre: `Déplacer ${nom}`,
        texte: `Transférer « ${nom} » vers ${String(p.zone_vers ?? "une autre zone")} ?`,
      };
    case "retirer_liste":
      return { titre: "Retirer de la liste", texte: `Retirer « ${nom} » de la liste de courses ?` };
    default:
      return { titre: nom, texte: action.outil };
  }
}

/** Écran Assistant — fil réel branché sur le moteur IA local (server/). */
export function AssistantScreen({ contexte, iaDisponible, onAppliquerActions, onReponseIA }: Props) {
  const { messages, setMessages, enAttente, setEnAttente, saisie, setSaisie, prete, envoi, setEnvoi, verrouRef, compteRef } = useConversation();
  const historiqueRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const procheDuBas = useRef(true);


  const dictee = useDictee("fr-FR");

  const ajouter = (m: Message) => setMessages((prev) => [...prev, m]);

  // Le transcript (intermédiaire puis final) alimente le champ de saisie.
  useEffect(() => {
    if (dictee.texte) setSaisie(dictee.texte);
  }, [dictee.texte, setSaisie]);

  const basculerDictee = () => {
    if (dictee.enEcoute) {
      dictee.arreter();
    } else {
      dictee.reinitialiser();
      void dictee.demarrer();
    }
  };

  const envoyer = async () => {
    const texte = saisie.trim();
    if (!texte || verrouRef.current || !prete) return;
    verrouRef.current = true;
    const compteDepart = compteRef.current;
    if (dictee.enEcoute) dictee.arreter();
    dictee.reinitialiser();
    setEnvoi(true);
    const base = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const historique: MessageIA[] = messages
      .filter((m) => m.id !== "w")
      .slice(-8)
      .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.texte }));

    ajouter({ id: `u-${base}`, role: "user", texte });

    if (!iaDisponible) {
      ajouter({
        id: `d-${base}`,
        role: "doma",
        meta: "Doma · hors ligne",
        texte: "L’assistant nécessite une connexion Internet et une session active. Le stock et les courses restent disponibles hors ligne.",
      });
      setEnvoi(false);
      verrouRef.current = false;
      return;
    }

    try {
      const reponse = await demanderAssistant(texte, historique, contexte);
      if (compteDepart !== compteRef.current) throw new Error("Compte changé pendant la demande. Aucune action n’a été appliquée.");
      await onReponseIA?.(texte, reponse);
      if (compteDepart !== compteRef.current) throw new Error("Compte changé pendant la demande. Aucune action n’a été appliquée.");
      ajouter({ id: `d-${base}`, role: "doma", meta: "Doma", texte: reponse.reponse });

      const directes = reponse.actions.filter((a) => !a.confirmation_requise);
      const aConfirmer = reponse.actions.filter((a) => a.confirmation_requise);

      if (aConfirmer.length > 0) setEnAttente((prev) => [...prev, ...aConfirmer.map((action, i) => ({ id: `p-${base}-${i}`, action }))]);
      if (directes.length > 0) {
        const faits = await onAppliquerActions(directes);
        if (faits.length > 0) ajouter({ id: `f-${base}`, role: "doma", meta: "Doma · résultat", texte: faits.join("\n") });
      }
      setSaisie((avant) => avant === texte ? "" : avant);
    } catch (e) {
      ajouter({
        id: `e-${base}`,
        role: "doma",
        meta: "Doma · erreur",
        texte: e instanceof Error ? e.message : "L’action a échoué. Votre saisie est conservée.",
      });
    } finally {
      verrouRef.current = false;
      setEnvoi(false);
    }
  };

  const confirmer = async (item: ActionEnAttente) => {
    if (verrouRef.current) return;
    verrouRef.current = true;
    setEnvoi(true);
    try {
      const faits = await onAppliquerActions([item.action]);
      setEnAttente((prev) => prev.filter((p) => p.id !== item.id));
      ajouter({ id: `c-${item.id}`, role: "doma", meta: "Doma · action appliquée", texte: faits.length > 0 ? faits.join("\n") : "Aucun changement nécessaire." });
    } catch (e) {
      ajouter({ id: `e-${item.id}`, role: "doma", texte: e instanceof Error ? e.message : "Action impossible. Vous pouvez réessayer." });
    } finally { verrouRef.current = false; setEnvoi(false); }
  };

  const annuler = (item: ActionEnAttente) => {
    setEnAttente((prev) => prev.filter((p) => p.id !== item.id));
    ajouter({ id: `a-${item.id}`, role: "doma", meta: "Doma", texte: "Aucune modification effectuée." });
  };

  return (
    <EviterClavier>
      <ScrollView ref={historiqueRef} contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={({ nativeEvent: e }) => { procheDuBas.current = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 80; }}
        scrollEventThrottle={100}
        onContentSizeChange={() => { if (procheDuBas.current) historiqueRef.current?.scrollToEnd({ animated: true }); }}
        onLayout={() => { if (procheDuBas.current) historiqueRef.current?.scrollToEnd({ animated: false }); }}
      >
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Assistant Doma</Text>
          <Text style={T.bodyVariant}>Dictez un changement ou posez une question sur votre stock, vos courses ou votre ménage.</Text>
          {!iaDisponible ? (
            <Text style={[T.labelMd, { color: C.warning }]}>
              Moteur IA local hors ligne — lancez « npm run ai » dans le projet.
            </Text>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingBottom: S.xs }}>
          {SUGGESTIONS.map((s) => (
            <Chip key={s} label={`« ${s} »`} onPress={() => setSaisie(s)} />
          ))}
        </ScrollView>

        <View style={{ gap: S.md }}>
          {messages.map((m) =>
            m.role === "user" ? (
              <View key={m.id} style={st.bulleUtilisateur}>
                <Text style={st.texteUtilisateur}>{m.texte}</Text>
              </View>
            ) : (
              <View key={m.id} style={st.ligneDoma}>
                <View style={st.avatarDoma}>
                  <HugeiconsIcon icon={CottageIcon} size={15} color={C.onPrimary} strokeWidth={1.9} />
                </View>
                <View style={st.bulleDoma}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: S.xs }}>
                    <HugeiconsIcon icon={SparklesIcon} size={15} color={C.primary} strokeWidth={1.9} />
                    <Text style={st.metaDoma}>{m.meta ?? "Doma"}</Text>
                  </View>
                  <Text style={st.texteDoma}>{m.texte}</Text>
                </View>
              </View>
            ),
          )}

          {enAttente.map((item) => {
            const description = decrireAction(item.action);
            return (
              <View key={item.id} style={st.carteAction}>
                <View style={st.capAction}>
                  <View style={st.medaillonAction}>
                    <HugeiconsIcon icon={FridgeIcon} size={20} color={C.onPrimary} strokeWidth={1.9} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={st.labelAction}>Action proposée</Text>
                    <Text style={T.titleMd}>{description.titre}</Text>
                  </View>
                </View>
                <View style={st.corpsAction}>
                <Text style={T.bodyVariant}>{description.texte}</Text>
                <View style={st.actions}>
                  <Pressable
                    disabled={envoi}
                    onPress={() => void confirmer(item)}
                    style={({ pressed }) => [st.bouton, st.boutonPrimaire, pressed && { opacity: 0.85 }]}
                  >
                    <HugeiconsIcon icon={Tick02Icon} size={18} color={C.onPrimary} strokeWidth={1.8} />
                    <Text style={[T.labelLg, { color: C.onPrimary }]}>Valider</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => annuler(item)}
                    style={({ pressed }) => [st.bouton, st.boutonSecondaire, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={[T.labelLg, { color: C.onSurface }]}>Annuler</Text>
                  </Pressable>
                </View>
                </View>
              </View>
            );
          })}

          {envoi ? (
            <View style={st.ligneDoma}>
              <View style={st.avatarDoma}>
                <HugeiconsIcon icon={CottageIcon} size={15} color={C.onPrimary} strokeWidth={1.9} />
              </View>
              <View style={st.bulleDoma}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: S.xs }}>
                  <HugeiconsIcon icon={SparklesIcon} size={15} color={C.primary} strokeWidth={1.9} />
                  <Text style={st.metaDoma}>Doma · réflexion…</Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Composeur texte + dictée vocale */}
      <View style={st.barreComposeur}>
        {dictee.erreur ? <Text style={st.erreurDictee}>{dictee.erreur}</Text> : null}
        {dictee.enEcoute ? <Text style={st.ecouteDictee}>● Écoute en cours — parlez maintenant…</Text> : null}
        <View style={st.pilule}>
          <TextInput
            value={saisie}
            onChangeText={(valeur) => {
              setSaisie(valeur);
              dictee.definirTexte(valeur);
            }}
            submitBehavior="submit"
            onSubmitEditing={() => void envoyer()}
            placeholder={dictee.enEcoute ? "Écoute…" : "Dire ou écrire une action…"}
            placeholderTextColor={C.onSurfaceVariant}
            style={st.champ}
            returnKeyType="send"
          />
          <Pressable
            style={[st.iconeClair, dictee.enEcoute && st.iconeStop]}
            accessibilityLabel={dictee.enEcoute ? "Arrêter la dictée" : "Dictée vocale"}
            onPress={basculerDictee}
          >
            <HugeiconsIcon
              icon={dictee.enEcoute ? StopIcon : Mic01Icon}
              size={18}
              color={dictee.enEcoute ? C.onPrimary : C.primary}
              strokeWidth={1.8}
            />
          </Pressable>
          <Pressable style={st.iconePrimaire} accessibilityLabel="Envoyer le message" onPress={() => void envoyer()}>
            <HugeiconsIcon icon={ArrowUp02Icon} size={18} color={C.onPrimary} strokeWidth={1.8} />
          </Pressable>
        </View>
      </View>
    </EviterClavier>
  );
}

const st = StyleSheet.create({
  ecran: { flex: 1 },
  contenu: { paddingHorizontal: S.page, paddingTop: S.lg, paddingBottom: S.xl, gap: S.lg },
  bulleUtilisateur: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: C.primary,
    borderRadius: R.lg,
    borderBottomRightRadius: R.sm,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  texteUtilisateur: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.onPrimary },
  ligneDoma: { flexDirection: "row", alignItems: "flex-start", gap: S.sm, alignSelf: "flex-start", maxWidth: "96%" },
  avatarDoma: {
    width: 30,
    height: 30,
    borderRadius: 11,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    ...O.carte,
  },
  bulleDoma: {
    flexShrink: 1,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    borderTopLeftRadius: R.sm,
    padding: S.lg,
    gap: S.sm,
    ...O.carte,
  },
  metaDoma: { ...T.labelMd, color: C.primary },
  texteDoma: { ...T.body },
  carteAction: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  capAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    backgroundColor: C.primaryTint,
    borderBottomWidth: 1,
    borderBottomColor: C.zoneFrigoBord,
  },
  medaillonAction: { width: 42, height: 42, borderRadius: 14, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  corpsAction: { padding: S.lg, gap: S.md },
  labelAction: { ...T.labelMd, color: C.primary, fontFamily: F.semibold },
  actions: { flexDirection: "row", alignItems: "center", gap: S.sm },
  bouton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: S.xs,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm + 2,
  },
  boutonPrimaire: { backgroundColor: C.primary, flex: 1 },
  boutonSecondaire: { backgroundColor: C.surfaceLow, borderWidth: 1, borderColor: C.outlineVariant },
  barreComposeur: {
    borderTopWidth: 1,
    borderTopColor: C.outlineVariant,
    backgroundColor: C.surface,
    paddingHorizontal: S.page,
    paddingVertical: S.sm,
  },
  pilule: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.full,
    padding: S.xs,
    paddingLeft: S.md,
    ...O.carte,
  },
  champ: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.onSurface, paddingVertical: 4 },
  iconeClair: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceLow,
  },
  iconeStop: { backgroundColor: C.error },
  erreurDictee: { ...T.labelMd, color: C.error, marginBottom: S.xs, paddingHorizontal: S.xs },
  ecouteDictee: { ...T.labelMd, color: C.primary, marginBottom: S.xs, paddingHorizontal: S.xs },
  iconePrimaire: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.primary,
  },
});
