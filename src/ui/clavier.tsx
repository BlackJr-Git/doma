import { useEffect, useState, type PropsWithChildren } from "react";
import { Keyboard, Platform, Pressable, ScrollView, Text, View, type ScrollViewProps } from "react-native";
import { KeyboardAwareScrollView, KeyboardAvoidingView } from "react-native-keyboard-controller";
import { C, T } from "./theme";

export function useClavierVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const ouvrir = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const fermer = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => { ouvrir.remove(); fermer.remove(); };
  }, []);
  return visible;
}

export function FormulaireDefilant(props: ScrollViewProps) {
  const commun: ScrollViewProps = {
    keyboardShouldPersistTaps: "handled",
    keyboardDismissMode: Platform.OS === "ios" ? "interactive" : "on-drag",
    showsVerticalScrollIndicator: false,
    ...props,
    style: [{ flex: 1 }, props.style],
  };
  return Platform.OS === "web"
    ? <ScrollView {...commun} />
    : <KeyboardAwareScrollView {...commun} bottomOffset={80} />;
}

export function EviterClavier({ children }: PropsWithChildren) {
  return Platform.OS === "web"
    ? <View style={{ flex: 1 }}>{children}</View>
    : <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</KeyboardAvoidingView>;
}

export function FermerClavier() {
  const visible = useClavierVisible();
  if (!visible) return null;
  return <Pressable accessibilityRole="button" onPress={Keyboard.dismiss} style={{ padding: 12, alignSelf: "flex-end" }}>
    <Text style={[T.labelLg, { color: C.primary }]}>Terminer la saisie</Text>
  </Pressable>;
}
