import { useRef, useState } from "react";
import { router } from "expo-router";
import type { OrigineCourses } from "../db/repositories/originesCourses";
import { OriginesCourses } from "./OriginesCourses";
import { quantiteMenu } from "./ImpactCoursesMenus";
import { FormulaireDefilant } from "../ui/clavier";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";

import type { ListeCourse, StockActif, Zone } from "../db/types";
import { coursesPourMagasin } from "../db/rules/magasin";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import type { EditionCourses, ListerListeFond } from "../db/repositories/courses";
import { Chip, ChipAction } from "../ui/composants";
import { C, F, O, R, S, T, ZONE_STYLE } from "../ui/theme";
import { heureCourte, libelleZone } from "../ui/format";

type Filtre = "supermarche" | "marche" | "fond";
type Magasin = "supermarche" | "marche";

interface Props {
  origines: Record<string, OrigineCourses[]>;
  liste: ListeCourse[];
  coches: ListeCourse[];
  fond: ListerListeFond[];
  stock: StockActif[];
  onCocher: (item: ListeCourse, zoneLibre?: Zone) => Promise<void>;
  onDecocher: (item: ListeCourse) => Promise<void>;
  onAjouter: (libelle: string, magasin: Magasin) => Promise<void>;
  onModifier: (id: string, valeurs: EditionCourses) => Promise<void>;
  onRetirer: (item: ListeCourse) => Promise<void>;
  onModifierFond: (id: string, valeurs: EditionCourses) => Promise<void>;
  onAjouterFond: (nom: string, declencheur: "bas" | "epuise") => Promise<void>;
  onRetirerFond: (fondId: string) => Promise<void>;
  onBasculerDeclencheur: (fond: ListerListeFond) => Promise<void>;
}

const DECLENCHEURS: { cle: "bas" | "epuise"; label: string }[] = [
  { cle: "bas", label: "Quand il en reste peu" },
  { cle: "epuise", label: "Quand il n'y en a plus" },
];

export function CoursesScreen({
  onModifier, onRetirer, onModifierFond, origines,
  liste,
  coches,
  fond,
  stock,
  onCocher,
  onDecocher,
  onAjouter,
  onAjouterFond,
  onRetirerFond,
  onBasculerDeclencheur,
}: Props) {
  const [filtre, setFiltre] = useState<Filtre>("supermarche");
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [libelleAjout, setLibelleAjout] = useState("");
  const [magasinAjout, setMagasinAjout] = useState<Magasin>("supermarche");
  const [zoneAChoisir, setZoneAChoisir] = useState<string | null>(null);
  const [auMagasin, setAuMagasin] = useState(false);
  const [occupes, setOccupes] = useState<string[]>([]);
  const occupesRef = useRef(new Set<string>());
  const ligne = async (id: string, action: () => Promise<void>) => {
    if (occupesRef.current.has(id)) return;
    occupesRef.current.add(id); setOccupes([...occupesRef.current]); setErreur(null);
    try { await action(); } catch (e) { setErreur(e instanceof Error ? e.message : "Écriture impossible. Réessayez."); }
    finally { occupesRef.current.delete(id); setOccupes([...occupesRef.current]); }
  };
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const supermarche = coursesPourMagasin(liste, "supermarche");
  const marche = coursesPourMagasin(liste, "marche");

  const restants = filtre === "marche" ? marche.length : filtre === "fond" ? liste.length : supermarche.length;
  const cochesMagasin = coursesPourMagasin(coches, filtre === "marche" ? "marche" : "supermarche");

  const soumettreAjout = async () => {
    const libelle = libelleAjout.trim();
    if (!libelle || enCours) return;
    setEnCours(true);
    try {
      await onAjouter(libelle, magasinAjout);
      setLibelleAjout("");
      setAjoutOuvert(false);
      setFiltre(magasinAjout);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Enregistrement impossible. Réessayez.");
    } finally {
      setEnCours(false);
    }
  };

  const toucherArticle = (item: ListeCourse) => {
    if (item.produit_id) {
      void ligne(item.id, () => onCocher(item));
      return;
    }
    setZoneAChoisir((precedent) => (precedent === item.id ? null : item.id));
  };

  return (
    <FormulaireDefilant contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* En-tête */}
      <View style={{ gap: S.xs }}>
        <View style={st.ligneTitre}>
          <Text style={[T.display, { flex: 1 }]}>Liste de courses</Text>
          <Text style={T.monoSm}>{restants} restant{restants > 1 ? "s" : ""}</Text>
        </View>
        <Text style={T.bodyVariant}>
          Cochez en rayon : l’article entre automatiquement dans votre stock.
        </Text>
      </View>

      {filtre !== "fond" && restants + cochesMagasin.length > 0 ? (
        <View
          style={st.carteProgression}
          accessibilityLabel={`${cochesMagasin.length} sur ${restants + cochesMagasin.length} articles préparés`}
        >
          <View pointerEvents="none" style={st.filigraneProgression}>
            <HugeiconsIcon icon={ShoppingCart01Icon} size={122} color={C.onPrimary} strokeWidth={1.1} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: S.md }}>
            <View style={{ gap: 2 }}>
              <Text style={st.progressionTitre}>
                {cochesMagasin.length} sur {restants + cochesMagasin.length}
              </Text>
              <Text style={[T.labelMd, { color: C.primaryTint, fontFamily: F.semibold }]}>
                article{restants + cochesMagasin.length > 1 ? "s" : ""} prêt{restants + cochesMagasin.length > 1 ? "s" : ""}
              </Text>
            </View>
            <View style={st.pastilleReste}>
              <Text style={[T.labelMd, { color: C.onPrimary, fontFamily: F.semibold }]}>
                {restants > 0 ? `${restants} restant${restants > 1 ? "s" : ""}` : "Tout est coché"}
              </Text>
            </View>
          </View>
          <View style={st.barreProgression}>
            <View
              style={[
                st.barreRemplieProgression,
                { width: `${Math.round((cochesMagasin.length / (restants + cochesMagasin.length)) * 100)}%` },
              ]}
            />
          </View>
        </View>
      ) : null}

      {!auMagasin ? <Bouton texte="Préparer ma liste de courses avec mes menus" secondaire icone={ShoppingCart01Icon} onPress={() => router.push("/courses-menus")} /> : null}
      <MessageErreur texte={erreur} />
      <Bouton texte={auMagasin ? "Quitter le mode magasin" : "Passer en mode magasin"} secondaire onPress={() => { setAuMagasin(!auMagasin); if (filtre === "fond") setFiltre("supermarche"); }} />
      {/* Filtres par magasin */}
      <View style={st.chips}>
        <Chip
          label={`Supermarché (${supermarche.length})`}
          actif={filtre === "supermarche"}
          onPress={() => setFiltre("supermarche")}
        />
        <Chip label={`Marché (${marche.length})`} actif={filtre === "marche"} onPress={() => setFiltre("marche")} />
        {!auMagasin ? <Chip label="Liste de fond" actif={filtre === "fond"} onPress={() => setFiltre("fond")} /> : null}
      </View>

      {filtre !== "fond" ? (
        <>
          <View style={{ flexDirection: "row", gap: S.sm, flexWrap: "wrap" }}>
            <ChipAction
              label="Ajouter un article"
              icone={Add01Icon}
              onPress={() => setAjoutOuvert((v) => !v)}
            />
          </View>

          {ajoutOuvert ? (
            <View style={st.formulaire}>
              {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
              <Text style={T.titleSm}>Ajouter à la liste</Text>
              <TextInput
                value={libelleAjout}
                onChangeText={setLibelleAjout}
                placeholder="Nom de l'article (ex. Pain, Papier alu…)"
                placeholderTextColor={C.onSurfaceVariant}
                style={st.champ}
                autoFocus
              />
              <View style={st.chips}>
                <Chip label="Supermarché" actif={magasinAjout === "supermarche"} onPress={() => setMagasinAjout("supermarche")} />
                <Chip label="Marché" actif={magasinAjout === "marche"} onPress={() => setMagasinAjout("marche")} />
              </View>
              <View style={{ flexDirection: "row", gap: S.sm }}>
                <Pressable
                  style={[st.boutonPrincipal, { flex: 1 }, enCours && { opacity: 0.6 }]}
                  onPress={() => void soumettreAjout()}
                >
                  <Text style={[T.labelLg, { color: C.onPrimary }]}>Ajouter</Text>
                </Pressable>
                <Pressable style={st.boutonSecondaire} onPress={() => setAjoutOuvert(false)}>
                  <Text style={T.labelLg}>Annuler</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <Panier
            origines={origines}
            auMagasin={auMagasin}
            occupes={occupes}
            onModifier={onModifier}
            onRetirer={onRetirer}
            items={filtre === "supermarche" ? supermarche : marche}
            onToucher={toucherArticle}
            zoneAChoisir={zoneAChoisir}
            onChoisirZone={(item, zone) => {
              setZoneAChoisir(null);
              void ligne(item.id, () => onCocher(item, zone));
            }}
            libelleVide={filtre === "supermarche" ? "Rien à acheter au supermarché." : "Rien à acheter au marché."}
          />

          {cochesMagasin.length > 0 ? (
            <View style={{ gap: S.sm }}>
              <View style={st.ligneTitre}>
                <Text style={st.titreRayon}>Achats cochés récemment (12 h)</Text>
                <Text style={T.labelMd}>Annuler si erreur</Text>
              </View>
              <View style={st.liste}>
                {cochesMagasin.map((item, index) => (
                  <View
                    key={item.id}
                    style={[st.ligneCoche, index > 0 && { borderTopWidth: 1, borderTopColor: C.hairline }]}
                  >
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text style={T.titleSm}>{item.libelle}</Text>
                      <Text style={T.labelMd}>
                        Coché à {item.date_coche ? heureCourte(new Date(item.date_coche)) : "—"}
                        {item.ajoute_au_stock ? " · rangé dans le stock" : " · pas de produit associé"}
                      </Text>
                      {!auMagasin ? <OriginesCourses sources={origines[item.id] ?? []} quantite={item.quantite} unite={item.unite} achat /> : null}
                    </View>
                    <Pressable
                      disabled={occupes.includes(item.id)}
                      onPress={() => void ligne(item.id, () => onDecocher(item))}
                      accessibilityLabel={`Annuler le cochage de ${item.libelle}`}
                      style={({ pressed }) => [st.boutonLigne, pressed && { opacity: 0.8 }]}
                    >
                      <Text style={[T.labelMd, { color: C.primary }]}>Annuler</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      ) : (
        <ListeFond
          onModifierFond={onModifierFond}
          fond={fond}
          stock={stock}
          onAjouterFond={onAjouterFond}
          onRetirerFond={onRetirerFond}
          onBasculerDeclencheur={onBasculerDeclencheur}
        />
      )}
    </FormulaireDefilant>
  );
}

function Panier({
  auMagasin, occupes, onModifier, onRetirer, origines,
  items,
  onToucher,
  zoneAChoisir,
  onChoisirZone,
  libelleVide,
}: {
  items: ListeCourse[];
  origines: Record<string, OrigineCourses[]>;
  auMagasin: boolean;
  occupes: string[];
  onModifier: (id: string, valeurs: EditionCourses) => Promise<void>;
  onRetirer: (item: ListeCourse) => Promise<void>;
  onToucher: (item: ListeCourse) => void;
  zoneAChoisir: string | null;
  onChoisirZone: (item: ListeCourse, zone: Zone) => void;
  libelleVide: string;
}) {
  if (items.length === 0) {
    return (
      <View style={st.liste}>
        <Text style={[T.bodyVariant, { padding: S.lg }]}>{libelleVide}</Text>
      </View>
    );
  }

  const rayons = new Map<string, ListeCourse[]>();
  for (const item of items) {
    const cle = item.rayon ?? "Autres";
    if (!rayons.has(cle)) rayons.set(cle, []);
    rayons.get(cle)!.push(item);
  }

  return (
    <>
      {[...rayons.entries()].map(([rayon, articles]) => {
        const destination: Zone | null | undefined = articles.find((a) => a.zone_conseillee)?.zone_conseillee;
        return (
          <View key={rayon} style={{ gap: S.sm }}>
            <View style={st.ligneTitre}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm }}>
                <Text style={st.titreRayon}>{rayon}</Text>
                <View style={st.pastilleRayon}>
                  <Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>{articles.length}</Text>
                </View>
              </View>
              {destination ? (
                <View style={[st.tagZone, { backgroundColor: ZONE_STYLE[destination].fond, borderColor: ZONE_STYLE[destination].bord }]}>
                  <Text style={[T.labelMd, { color: ZONE_STYLE[destination].encre, fontFamily: F.semibold }]}>→ {libelleZone(destination)}</Text>
                </View>
              ) : null}
            </View>
            <View style={st.liste}>
              {articles.map((item, index) => (
                <View
                  key={item.id}
                  style={[index > 0 && { borderTopWidth: 1, borderTopColor: C.hairline }]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Pressable
                      disabled={occupes.includes(item.id)}
                      onPress={() => onToucher(item)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: false }}
                      accessibilityLabel={`Cocher ${item.libelle}`}
                      style={({ pressed }) => [st.ligne, { flex: 1, minHeight: auMagasin ? 84 : 64, opacity: occupes.includes(item.id) ? 0.5 : 1 }, pressed && { backgroundColor: C.surfaceLow }]}
                    >
                      <View style={st.case} />
                      <View style={{ flex: 1, gap: S.xs }}>
                        <Text style={T.titleSm}>
                          {item.libelle}
                          {item.quantite !== null ? ` · ${quantiteMenu(item.quantite, item.unite)}` : ""}
                        </Text>
                        <Text style={T.labelMd}>{sousTitreArticle(item)}</Text>
                      </View>
                    </Pressable>
                    <Pressable
                      disabled={occupes.includes(item.id)}
                      onPress={() => void onRetirer(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer ${item.libelle} de la liste de courses`}
                      hitSlop={6}
                      style={({ pressed }) => [st.boutonSupprimer, pressed && { opacity: 0.7 }]}
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={18} color={C.onSurfaceVariant} strokeWidth={1.9} />
                    </Pressable>
                  </View>
                  {!auMagasin ? <OriginesCourses sources={origines[item.id] ?? []} quantite={item.quantite} unite={item.unite} /> : null}
                  <EditionQuantite quantite={item.quantite} unite={item.unite} magasin={item.magasin ?? "supermarche"} onSauver={(v) => onModifier(item.id, v)} />
                  {zoneAChoisir === item.id ? (
                    <View style={st.choixZone}>
                      <Text style={T.labelMd}>Ranger dans quelle zone ?</Text>
                      <View style={st.chips}>
                        {(["frigo", "congelateur", "placard"] as Zone[]).map((zone) => (
                          <Chip key={zone} label={libelleZone(zone)} onPress={() => onChoisirZone(item, zone)} />
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

function ListeFond({
  onModifierFond,
  fond,
  stock,
  onAjouterFond,
  onRetirerFond,
  onBasculerDeclencheur,
}: {
  fond: ListerListeFond[];
  stock: StockActif[];
  onModifierFond: (id: string, valeurs: EditionCourses) => Promise<void>;
  onAjouterFond: (nom: string, declencheur: "bas" | "epuise") => Promise<void>;
  onRetirerFond: (fondId: string) => Promise<void>;
  onBasculerDeclencheur: (fond: ListerListeFond) => Promise<void>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [declencheur, setDeclencheur] = useState<"bas" | "epuise">("bas");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const niveauProduit = (produitId: string): "ok" | "bas" | "epuise" => {
    const lots = stock.filter((s) => s.produit_id === produitId);
    if (lots.some((l) => l.niveau === "ok")) return "ok";
    if (lots.some((l) => l.niveau === "bas")) return "bas";
    return "epuise";
  };

  const soumettre = async () => {
    const libelle = nom.trim();
    if (!libelle || enCours) return;
    setEnCours(true);
    try {
      await onAjouterFond(libelle, declencheur);
      setNom("");
      setOuvert(false);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Enregistrement impossible. Réessayez.");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <View style={{ gap: S.sm }}>
      <View style={st.ligneTitre}>
        <Text style={st.titreRayon}>Indispensables à toujours avoir</Text>
        <Text style={T.labelMd}>Auto-ajout</Text>
      </View>

      <View style={{ flexDirection: "row" }}>
        <ChipAction label="Ajouter un indispensable" icone={Add01Icon} onPress={() => setOuvert((v) => !v)} />
      </View>

      {ouvert ? (
        <View style={st.formulaire}>
          {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
          <Text style={T.titleSm}>Nouveau produit de fond</Text>
          <TextInput
            value={nom}
            onChangeText={setNom}
            placeholder="Nom du produit (ex. Lait, Pain, Café…)"
            placeholderTextColor={C.onSurfaceVariant}
            style={st.champ}
            autoFocus
          />
          <Text style={T.labelMd}>L’ajouter à la liste de courses :</Text>
          <View style={st.chips}>
            {DECLENCHEURS.map((d) => (
              <Chip
                key={d.cle}
                label={d.label}
                actif={declencheur === d.cle}
                onPress={() => setDeclencheur(d.cle)}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: S.sm }}>
            <Pressable
              style={[st.boutonPrincipal, { flex: 1 }, enCours && { opacity: 0.6 }]}
              onPress={() => void soumettre()}
            >
              <Text style={[T.labelLg, { color: C.onPrimary }]}>Ajouter à la liste de fond</Text>
            </Pressable>
            <Pressable style={st.boutonSecondaire} onPress={() => setOuvert(false)}>
              <Text style={T.labelLg}>Annuler</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={st.liste}>
        {fond.length === 0 ? (
          <Text style={[T.bodyVariant, { padding: S.lg }]}>
            Aucun produit dans la liste de fond. Ajoutez vos indispensables : dès qu’ils passent sous le
            déclencheur choisi, ils reviennent tout seuls dans la liste de courses.
          </Text>
        ) : (
          fond.map((f, index) => {
            const niveau = niveauProduit(f.produit_id);
            const statut = f.sur_liste ? "Sur la liste" : niveau === "ok" ? "En stock" : "À racheter";
            return (
              <View
                key={f.id}
                style={[
                  st.ligneFond,
                  index > 0 && { borderTopWidth: 1, borderTopColor: C.hairline },
                ]}
              >
                <View style={{ flex: 1, gap: S.xs }}>
                  <Text style={T.body}>{f.nom}</Text>
                  <EditionQuantite quantite={f.quantite_habituelle ?? null} unite={f.unite ?? null} magasin={f.magasin_prefere ?? "supermarche"} onSauver={(v) => onModifierFond(f.id, v)} />
                  <Pressable
                    onPress={() => void onBasculerDeclencheur(f)}
                    accessibilityLabel={`Déclencheur de ${f.nom}`}
                    style={st.piluleDeclencheur}
                  >
                    <Text style={[T.labelMd, { color: C.primary }]}>
                      {f.declencheur === "bas" ? "Quand il en reste peu" : "Quand il n'y en a plus"}
                    </Text>
                  </Pressable>
                </View>
                <View style={{ alignItems: "flex-end", gap: S.xs }}>
                  <Text style={[T.labelMd, { color: statut === "En stock" ? C.success : C.secondary }]}>{statut}</Text>
                  <Pressable
                    onPress={() => void onRetirerFond(f.id)}
                    accessibilityLabel={`Retirer ${f.nom} de la liste de fond`}
                    style={({ pressed }) => [st.boutonLigne, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={[T.labelMd, { color: C.onSurfaceVariant }]}>Retirer</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

function EditionQuantite({ quantite, unite, magasin, onSauver }: { quantite: number | null; unite: string | null; magasin: Magasin; onSauver: (valeurs: EditionCourses) => Promise<void> }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState(quantite == null ? "" : String(quantite));
  const [u, setU] = useState(unite ?? "");
  const [m, setM] = useState(magasin);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrouRef = useRef(false);
  const sauver = async () => {
    if (verrouRef.current) return;
    verrouRef.current = true; setOccupe(true); setErreur(null);
    try { await onSauver({ quantite: q.trim() ? Number(q.replace(",", ".")) : null, unite: u.trim() || null, magasin: m }); setOuvert(false); }
    catch (e) { setErreur(e instanceof Error ? e.message : "Modification impossible."); }
    finally { verrouRef.current = false; setOccupe(false); }
  };
  if (!ouvert) return <Pressable accessibilityRole="button" onPress={() => { setQ(quantite == null ? "" : String(quantite)); setU(unite ?? ""); setM(magasin); setOuvert(true); }} style={{ padding: 12 }}><Text style={[T.labelMd, { color: C.primary }]}>Quantité et magasin{quantite != null ? ` · ${quantite} ${unite ?? ""}` : ""}</Text></Pressable>;
  return <View style={{ padding: S.md, gap: S.sm }}><Champ label="Quantité souhaitée (facultative)" keyboardType="decimal-pad" value={q} onChangeText={setQ} /><Champ label="Unité" value={u} onChangeText={setU} /><View style={st.chips}><Chip label="Supermarché" actif={m === "supermarche"} onPress={() => setM("supermarche")} /><Chip label="Marché" actif={m === "marche"} onPress={() => setM("marche")} /></View><Text style={T.labelMd}>Une modification remplace la valeur ; aucune conversion d’unité n’est effectuée.</Text><MessageErreur texte={erreur} /><Bouton texte="Enregistrer" disabled={occupe} onPress={() => void sauver()} /><Bouton texte="Fermer sans enregistrer" secondaire disabled={occupe} onPress={() => setOuvert(false)} /></View>;
}

function sousTitreArticle(item: ListeCourse): string {
  switch (item.raison) {
    case "epuise":
      return "Liste de fond · Plus rien";
    case "fond":
      return "Liste de fond";
    case "assistant":
      return "Ajouté par Doma";
    case "menu":
      return "Pour le menu";
    default:
      return "Ajouté à la main";
  }
}

const st = StyleSheet.create({
  carteProgression: {
    backgroundColor: C.primary,
    borderRadius: R.carte,
    padding: S.lg,
    gap: S.md,
    overflow: "hidden",
    ...O.carteFort,
  },
  filigraneProgression: { position: "absolute", right: -26, bottom: -30, opacity: 0.1 },
  progressionTitre: { fontFamily: F.display, fontSize: 27, lineHeight: 31, color: C.onPrimary },
  pastilleReste: {
    paddingHorizontal: S.md,
    paddingVertical: 4,
    borderRadius: R.full,
    backgroundColor: C.primaryContainer,
  },
  barreProgression: { height: 8, borderRadius: R.full, backgroundColor: C.primaryContainer, overflow: "hidden" },
  barreRemplieProgression: { height: 8, borderRadius: R.full, backgroundColor: C.accent },
  pastilleRayon: {
    minWidth: 22,
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  tagZone: {
    paddingHorizontal: S.sm,
    paddingVertical: 3,
    borderRadius: R.full,
    borderWidth: 1,
  },
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 96, gap: S.xl },
  ligneTitre: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  titreRayon: { fontFamily: F.semibold, fontSize: 13, lineHeight: 18, letterSpacing: 0.7, textTransform: "uppercase", color: C.onSurfaceVariant },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  ligneFond: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  ligneCoche: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  boutonSupprimer: {
    width: 38,
    height: 38,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.hairline,
    alignItems: "center",
    justifyContent: "center",
    marginRight: S.md,
  },
  case: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: C.outline,
    backgroundColor: C.surfaceLowest,
  },
  formulaire: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    padding: S.lg,
    gap: S.md,
    ...O.carte,
  },
  champ: {
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    fontFamily: F.regular,
    fontSize: 14,
    color: C.onSurface,
    backgroundColor: C.surfaceLow,
  },
  boutonPrincipal: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
  boutonSecondaire: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  choixZone: {
    paddingHorizontal: S.lg,
    paddingBottom: S.md,
    gap: S.sm,
  },
  piluleDeclencheur: {
    alignSelf: "flex-start",
    paddingHorizontal: S.md,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  boutonLigne: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
});
