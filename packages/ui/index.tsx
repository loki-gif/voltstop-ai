import React, { ReactNode } from "react";
import {
  Pressable,
  Text,
  View,
  TextInput,
  ViewStyle,
  StyleSheet,
} from "react-native";

export const lime = "#bdff52",
  ink = "#101412",
  panel = "#191e1c",
  edge = "#303732",
  white = "#f4f7f3",
  muted = "#a4b1aa",
  amber = "#ffc47a",
  mint = "#59dbc0";
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  spread: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  card: {
    backgroundColor: panel,
    borderColor: edge,
    borderWidth: 1,
    borderRadius: 18,
    padding: 20,
    gap: 16,
  },
  line: { height: 1, backgroundColor: edge },
  flex: { flex: 1, minWidth: 0 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
export function T({
  children,
  size = 14,
  color = white,
  bold = false,
  cap = false,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  bold?: boolean;
  cap?: boolean;
}) {
  return (
    <Text
      style={{
        fontSize: size,
        color,
        fontWeight: bold ? "700" : "500",
        letterSpacing: cap ? 1.3 : size >= 22 ? -0.8 : 0,
        textTransform: cap ? "uppercase" : "none",
        lineHeight: Math.round(size * 1.34),
      }}
    >
      {children}
    </Text>
  );
}
export function Hint({ children }: { children: ReactNode }) {
  return (
    <T size={12} color={muted}>
      {children}
    </T>
  );
}
export function Button({
  children,
  onPress,
  primary,
  active,
  disabled,
  style,
  label,
}: {
  children: ReactNode;
  onPress: () => void;
  primary?: boolean;
  active?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        {
          justifyContent: "center",
          backgroundColor: primary ? lime : active ? "#293921" : "#232a26",
          borderRadius: 10,
          borderWidth: 1,
          borderColor: primary || active ? lime : edge,
          paddingHorizontal: 12,
          paddingVertical: primary ? 13 : 9,
          opacity: disabled ? 0.48 : pressed ? 0.72 : 1,
        },
        style,
      ]}
    >
      {typeof children === "string" ? (
        <T size={13} color={primary ? ink : active ? lime : white} bold>
          {children}
        </T>
      ) : (
        children
      )}
    </Pressable>
  );
}
export function Field({
  label,
  value,
  change,
  numeric = false,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  numeric?: boolean;
}) {
  return (
    <View style={[s.flex, { gap: 6 }]}>
      <Hint>{label}</Hint>
      <TextInput
        accessibilityLabel={label}
        keyboardType={numeric ? "decimal-pad" : "default"}
        value={value}
        onChangeText={change}
        style={{
          backgroundColor: ink,
          fontSize: 14,
          color: white,
          borderWidth: 1,
          borderColor: edge,
          padding: 11,
          borderRadius: 9,
          minWidth: 0,
        }}
      />
    </View>
  );
}

export const money = (n: number) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export const minutes = (seconds: number) =>
  Math.round(seconds / 6) / 10 + " min";
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  }) +
  " · " +
  time(iso);
