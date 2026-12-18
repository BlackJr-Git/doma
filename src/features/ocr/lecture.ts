import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";

export async function lirePhoto(source: "camera" | "photos"): Promise<string | null> {
  if (Platform.OS === "web") throw new Error("L’OCR local nécessite l’application iOS ou Android. Vous pouvez coller le texte du document.");
  let ocr: typeof import("rn-mlkit-ocr");
  try { ocr = await import("rn-mlkit-ocr"); }
  catch { throw new Error("L’OCR local nécessite un development build, pas Expo Go. La saisie texte reste disponible."); }
  if (source === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error("Autorisez la caméra dans les réglages, ou choisissez une photo.");
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: false, exif: false };
  const resultat = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (resultat.canceled) return null;
  const asset = resultat.assets[0];
  const contexte = ImageManipulator.manipulate(asset.uri);
  if (asset.width > 2400) contexte.resize({ width: 2400 });
  const image = await contexte.renderAsync();
  const copie = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  const lecture = ocr.recognizeText(copie.uri, "latin").then((resultat) => {
    const texte = resultat.text.trim();
    if (texte.length < 10) throw new Error("Le document est illisible. Reprenez une photo à plat et bien éclairée, ou saisissez le texte.");
    return texte;
  }).finally(() => {
    try { const temporaire = new File(copie.uri); if (temporaire.exists) temporaire.delete(); }
    finally { image.release(); contexte.release(); }
  });
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([lecture, new Promise<never>((_, refuser) => {
      minuteur = setTimeout(() => refuser(new Error("La lecture locale prend trop de temps. Réessayez avec une photo plus nette ou collez le texte.")), 30000);
    })]);
  } finally { clearTimeout(minuteur); }
}
