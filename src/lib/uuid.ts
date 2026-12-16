import * as Crypto from "expo-crypto";

/** UUID généré côté appli (expo-crypto), cf. brief §5. */
export function newId(): string {
  return Crypto.randomUUID();
}
