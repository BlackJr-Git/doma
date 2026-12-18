import { useCallback, useEffect, useRef, useState } from "react";

type ModuleDictee = typeof import("expo-speech-recognition");

export interface DicteeVocale {
  /** null tant que la disponibilité n'a pas été testée */
  disponible: boolean | null;
  enEcoute: boolean;
  texte: string;
  erreur: string | null;
  demarrer: () => Promise<void>;
  arreter: () => void;
  reinitialiser: () => void;
  definirTexte: (texte: string) => void;
}

let chargement: Promise<ModuleDictee | null> | null = null;

/**
 * Import paresseux : dans Expo Go, le module natif n'existe pas et l'import
 * lèverait une erreur au démarrage — on préfère désactiver la dictée proprement.
 */
function chargerModule(): Promise<ModuleDictee | null> {
  if (!chargement) {
    chargement = import("expo-speech-recognition")
      .then((m) => (m?.ExpoSpeechRecognitionModule ? m : null))
      .catch(() => null);
  }
  return chargement;
}

function libelleErreur(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Micro refusé ou dictée non autorisée dans les réglages.";
    case "no-speech":
      return "Aucune parole détectée. Réessayez.";
    case "audio-capture":
      return "Aucun microphone détecté.";
    case "network":
      return "La reconnaissance vocale a besoin du réseau.";
    case "language-not-supported":
      return "Français non supporté par la reconnaissance vocale de cet appareil.";
    case "aborted":
      return "";
    default:
      return `Dictée vocale indisponible (${code}).`;
  }
}

/**
 * Dictée vocale cross-platform (expo-speech-recognition) :
 * - iOS/Android : reconnaissance native — nécessite un development build (pas Expo Go) ;
 * - Web : Web Speech API du navigateur ;
 * - ailleurs (Expo Go) : `disponible === false`, la saisie texte reste utilisable.
 */
export function useDictee(langue = "fr-FR"): DicteeVocale {
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [enEcoute, setEnEcoute] = useState(false);
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const moduleRef = useRef<ModuleDictee | null>(null);
  const avantEcoute = useRef("");
  const texteRef = useRef(texte);
  useEffect(() => { texteRef.current = texte; }, [texte]);

  useEffect(() => {
    let actif = true;
    let abonnements: { remove: () => void }[] = [];

    void chargerModule().then((mod) => {
      if (!actif) return;
      if (!mod) {
        setDisponible(false);
        return;
      }
      moduleRef.current = mod;
      const m = mod.ExpoSpeechRecognitionModule;
      try {
        setDisponible(Boolean(m.isRecognitionAvailable()));
      } catch {
        setDisponible(false);
        return;
      }
      abonnements = [
        m.addListener("start", () => {
          if (actif) setEnEcoute(true);
        }),
        m.addListener("end", () => {
          if (actif) setEnEcoute(false);
        }),
        m.addListener("result", (event) => {
          if (!actif) return;
          const transcript = event.results?.[0]?.transcript ?? "";
          if (!transcript) return;
          setTexte(avantEcoute.current ? `${avantEcoute.current} ${transcript}` : transcript);
        }),
        m.addListener("error", (event) => {
          if (!actif) return;
          setEnEcoute(false);
          const message = libelleErreur(event.error);
          if (message) setErreur(message);
        }),
      ];
    });

    return () => {
      actif = false;
      abonnements.forEach((a) => a.remove());
    };
  }, []);

  const demarrer = useCallback(async () => {
    setErreur(null);
    const mod = moduleRef.current ?? (await chargerModule());
    if (!mod) {
      setErreur("Dictée vocale indisponible sur cet appareil — utilisez la saisie texte.");
      return;
    }
    moduleRef.current = mod;
    try {
      if (!mod.ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setErreur("La reconnaissance vocale n'est pas disponible sur cet appareil — utilisez la saisie texte.");
        return;
      }
      const permission = await mod.ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setErreur("Micro refusé — autorisez la dictée vocale dans les réglages.");
        return;
      }
      avantEcoute.current = texteRef.current.trim();
      mod.ExpoSpeechRecognitionModule.start({
        lang: langue,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
      });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Dictée vocale indisponible.");
    }
  }, [langue]);

  const arreter = useCallback(() => {
    try {
      moduleRef.current?.ExpoSpeechRecognitionModule.stop();
    } catch {
      setEnEcoute(false);
    }
  }, []);

  const reinitialiser = useCallback(() => {
    setTexte("");
    avantEcoute.current = "";
    setErreur(null);
  }, []);

  const definirTexte = useCallback((valeur: string) => {
    texteRef.current = valeur;
    setTexte(valeur);
    avantEcoute.current = valeur;
  }, []);

  return { disponible, enEcoute, texte, erreur, demarrer, arreter, reinitialiser, definirTexte };
}
