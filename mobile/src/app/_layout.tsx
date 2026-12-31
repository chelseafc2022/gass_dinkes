import { useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  QueryClientProvider,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import * as Network from "expo-network";
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import { Image } from "expo-image";
import { queryClient } from "../core/query";
import { SessionProvider, useSession } from "../core/session";
import { AnimatedSplashScreen } from "../components/AnimatedSplashScreen";
import { colors } from "../core/theme";
export { ErrorBoundary } from "expo-router";
function Routes() {
  const { user, loading } = useSession();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const app = AppState.addEventListener("change", (s) => {
      setActive(s === "active");
      focusManager.setFocused(s === "active");
    });
    const memory = AppState.addEventListener("memoryWarning", () =>
      queryClient.removeQueries({ type: "inactive" }),
    );
    let updated = false;
    const update = (s: Network.NetworkState) => {
      const connected =
        s.isConnected !== false && s.isInternetReachable !== false;
      setOnline(connected);
      onlineManager.setOnline(connected);
    };
    const network = Network.addNetworkStateListener((s) => {
      updated = true;
      update(s);
    });
    void Network.getNetworkStateAsync()
      .then((s) => {
        if (!updated) update(s);
      })
      .catch(() => {});
    return () => {
      app.remove();
      memory.remove();
      network.remove();
    };
  }, []);
  const [splashVisible, setSplashVisible] = useState(true);

  useEffect(() => {
    if (!loading) {
      const timer = setTimeout(() => {
        setSplashVisible(false);
      }, 1100);
      return () => clearTimeout(timer);
    }
  }, [loading]);

  if (loading || splashVisible) return <AnimatedSplashScreen />;
  return (
    <View style={{ flex: 1 }}>
      {!online && (
        <Text
          style={{
            padding: 12,
            backgroundColor: colors.mint,
            color: colors.text,
          }}
        >
          Offline • simpan input sebagai draf. Pengiriman memerlukan koneksi.
        </Text>
      )}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="report" />
          <Stack.Screen name="blud" />
        </Stack.Protected>
      </Stack>
      {!active && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: colors.primary,
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            },
          ]}
        >
          <Image
            source={require("../../assets/logo-gass.webp")}
            style={{ width: 220, height: 96 }}
            contentFit="contain"
            accessibilityLabel="SI - GASS"
          />
          <Text
            style={{ color: colors.mint, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, textAlign: "center", paddingHorizontal: 24 }}
          >
            SISTEM INFORMASI GERAK AKSI SEHAT SETARA (SI - GASS)
          </Text>
        </View>
      )}
    </View>
  );
}
export default function RootLayout() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <StatusBar style="dark" />
          <Routes />
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
