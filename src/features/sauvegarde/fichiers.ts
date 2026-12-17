import { Directory, File, Paths } from "expo-file-system";

export async function creerFichier(contenu: string | Uint8Array, nom: string): Promise<string> {
  const dossier = new Directory(Paths.document, "Sauvegardes");
  dossier.create({ intermediates: true, idempotent: true });
  const fichier = new File(dossier, nom);
  fichier.create({ overwrite: false });
  await fichier.write(contenu);
  return fichier.uri;
}
export async function partagerFichier(uri: string): Promise<void> {
  const Sharing = await import("expo-sharing");
  if (!await Sharing.isAvailableAsync()) throw new Error("La copie locale est créée, mais le partage est indisponible sur cet appareil.");
  await Sharing.shareAsync(uri, { dialogTitle: "Conserver votre sauvegarde hors de Doma" });
}
export async function choisirFichier(): Promise<string | null> {
  const DocumentPicker = await import("expo-document-picker");
  const resultat = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain"], copyToCacheDirectory: true, multiple: false });
  if (resultat.canceled) return null;
  const fichier = new File(resultat.assets[0].uri);
  if (fichier.size > 10 * 1024 * 1024) throw new Error("Fichier trop volumineux (10 Mo maximum).");
  return fichier.text();
}
export async function conserverSecurite(contenu: Uint8Array, version: number): Promise<void> {
  await creerFichier(contenu, `doma-securite-v${version}-${Date.now()}.db`);
}
