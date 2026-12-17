export async function creerFichier(contenu: string | Uint8Array, nom: string): Promise<string> {
  const blob = new Blob([typeof contenu === "string" ? contenu : new Uint8Array(contenu).buffer], { type: typeof contenu === "string" ? "application/json" : "application/vnd.sqlite3" });
  const uri = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = uri; lien.download = nom;
  document.body.appendChild(lien); lien.click(); lien.remove();
  setTimeout(() => URL.revokeObjectURL(uri), 60000);
  return nom;
}
export async function partagerFichier(_uri: string): Promise<void> { }
export function choisirFichier(): Promise<string | null> {
  return new Promise((resoudre, refuser) => {
    const champ = document.createElement("input");
    champ.type = "file"; champ.accept = ".json,application/json";
    champ.oncancel = () => resoudre(null);
    champ.onchange = () => {
      const fichier = champ.files?.[0];
      if (!fichier) { resoudre(null); return; }
      if (fichier.size > 10 * 1024 * 1024) { refuser(new Error("Fichier trop volumineux (10 Mo maximum).")); return; }
      void fichier.text().then(resoudre, refuser);
    };
    champ.click();
  });
}
export function conserverSecurite(contenu: Uint8Array, version: number): Promise<void> {
  return new Promise((resoudre, refuser) => {
    const requete = indexedDB.open("doma-securite", 1);
    requete.onupgradeneeded = () => requete.result.createObjectStore("copies");
    requete.onerror = () => refuser(new Error("Impossible de conserver une copie avant migration."));
    requete.onsuccess = () => {
      const db = requete.result;
      const tx = db.transaction("copies", "readwrite");
      tx.objectStore("copies").add(contenu, `v${version}-${Date.now()}`);
      tx.oncomplete = () => { db.close(); resoudre(); };
      tx.onerror = () => { db.close(); refuser(new Error("Copie de sécurité impossible.")); };
    };
  });
}
