import { Platform } from "react-native";
import type { Rappel } from "../db/rules/rappels";
import { generationFoyer, getDatabase } from "../db/client";
import { ecrireParametre, lireParametre } from "../db/repositories/parametres";

let file = Promise.resolve();
export async function autoriserNotifications(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const n = await import("expo-notifications");
  if (Platform.OS === "android") await n.setNotificationChannelAsync("doma-rappels", { name: "Rappels du foyer", importance: n.AndroidImportance.DEFAULT });
  const actuel = await n.getPermissionsAsync();
  return actuel.granted || (await n.requestPermissionsAsync()).granted;
}
export function reconcilierNotifications(rappels: Rappel[]): Promise<void> {
  const generation = generationFoyer;
  const operation = file.catch(() => undefined).then(async () => {
    if (Platform.OS === "web" || generation !== generationFoyer) return;
    const n = await import("expo-notifications");
    const permission = await n.getPermissionsAsync();
    const existantes = (await n.getAllScheduledNotificationsAsync()).filter((r) => r.identifier.startsWith("doma:"));
    const attendues = new Map(rappels.filter((r) => r.date.getTime() > Date.now()).map((r) => [`doma:${r.cle}`, r]));
    for (const ancienne of existantes) {
      const cible = attendues.get(ancienne.identifier);
      if (!permission.granted || !cible || ancienne.content.data?.signature !== signature(cible)) await n.cancelScheduledNotificationAsync(ancienne.identifier);
      else attendues.delete(ancienne.identifier);
    }
    if (!permission.granted) return;
    const { db, foyerId } = await getDatabase();
    for (const [id, r] of attendues) {
      if (!r.cle.startsWith("controle:")) continue;
      const planifie = await lireParametre<string>(db, foyerId, `notification:${r.cle}`);
      if (planifie && new Date(planifie).getTime() <= Date.now()) attendues.delete(id);
    }
    await n.setNotificationCategoryAsync("doma-peremption", [{ identifier: "voir-congeler", buttonTitle: "Voir / congeler", options: { opensAppToForeground: true } }]);
    for (const [identifier, r] of attendues) {
      if (generation !== generationFoyer) return;
      if (r.cle.startsWith("controle:")) await ecrireParametre(db, foyerId, `notification:${r.cle}`, r.date.toISOString());
      await n.scheduleNotificationAsync({ identifier, content: { title: r.titre, body: r.texte, categoryIdentifier: r.cle.startsWith("peremption:") ? "doma-peremption" : undefined, data: { destination: r.destination, lots: r.lots, signature: signature(r), cle: r.cle } }, trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: r.date, channelId: "doma-rappels" } });
    }
  });
  file = operation;
  return operation;
}
export async function inspecterNotifications(): Promise<{ autorisation: string; ids: string[] }> {
  if (Platform.OS === "web") return { autorisation: "Non disponibles sur le web", ids: [] };
  await file.catch(() => undefined);
  const n = await import("expo-notifications");
  const permission = await n.getPermissionsAsync();
  return { autorisation: permission.granted ? "Autorisées sur ce téléphone" : "Non autorisées : ouvrez les réglages du téléphone", ids: (await n.getAllScheduledNotificationsAsync()).map((n) => n.identifier).filter((id) => id.startsWith("doma:")) };
}
function signature(r: Rappel) { return JSON.stringify([r.date.toISOString(), r.texte, r.lots]); }
