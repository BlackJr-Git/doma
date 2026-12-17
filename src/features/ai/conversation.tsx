import { createContext, useContext, useRef, useState, type PropsWithChildren } from "react";
import type { ActionIA } from "./client";

export interface Message { id: string; role: "user" | "doma"; texte: string; meta?: string }
function useConversationState() {
  const [messages, setMessages] = useState<Message[]>([{ id: "w", role: "doma", meta: "Doma", texte: "Bonjour ! Demandez-moi ce que vous avez en stock, ou dites « j’ai fini le lait »." }]);
  const [enAttente, setEnAttente] = useState<{ id: string; action: ActionIA }[]>([]);
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const verrouRef = useRef(false);
  const compteRef = useRef(0);
  return { envoi, setEnvoi, verrouRef, compteRef, messages, setMessages, enAttente, setEnAttente, saisie, setSaisie, prete: true };
}
const ConversationContext = createContext<ReturnType<typeof useConversationState> | null>(null);
export function ConversationProvider({ children }: PropsWithChildren) {
  const etat = useConversationState();
  return <ConversationContext.Provider value={etat}>{children}</ConversationContext.Provider>;
}
export function useConversation() {
  const contexte = useContext(ConversationContext);
  if (!contexte) throw new Error("Conversation indisponible.");
  return contexte;
}
