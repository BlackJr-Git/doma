import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import { C, O, R, S, T } from "./theme";

export function Bouton({
  texte,
  onPress,
  secondaire = false,
  disabled = false,
  label,
  icone,
  iconeDroite = false,
}: {
  texte: string;
  onPress: () => void;
  secondaire?: boolean;
  disabled?: boolean;
  label?: string;
  icone?: IconSvgElement;
  iconeDroite?: boolean;
}) {
  const couleur = secondaire ? C.primary : C.onPrimary;
  const iconeRendue = icone ? <HugeiconsIcon icon={icone} size={18} color={couleur} strokeWidth={1.9} /> : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? texte}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        flexDirection: "row",
        gap: S.sm,
        justifyContent: "center",
        alignItems: "center",
        padding: S.md,
        borderRadius: R.md,
        backgroundColor: secondaire ? C.surfaceLowest : C.primary,
        borderWidth: secondaire ? 1 : 0,
        borderColor: C.outlineVariant,
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        ...(secondaire ? null : O.carte),
      })}
    >
      {!iconeDroite ? iconeRendue : null}
      <Text style={[T.labelLg, { color: couleur }]}>{texte}</Text>
      {iconeDroite ? iconeRendue : null}
    </Pressable>
  );
}
export function Champ({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: S.xs }}><Text style={T.labelLg}>{label}</Text><TextInput {...props} accessibilityLabel={label} placeholderTextColor={C.onSurfaceVariant} style={{ minHeight: 48, padding: S.md, backgroundColor: C.surfaceLowest, borderColor: C.outline, borderWidth: 1, borderRadius: R.md, fontSize: 16, color: C.onSurface }} /></View>;
}
export function MessageErreur({ texte }: { texte: string | null }) {
  return texte ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{texte}</Text> : null;
}
