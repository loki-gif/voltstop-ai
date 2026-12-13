import { Staff, useRenew } from "../../packages/features/Account";
import { account } from "../../packages/api/account";
import * as SecureStore from "expo-secure-store";
import { useNativeVault } from "../../packages/api/account";
useNativeVault(SecureStore);
import React, { useState } from "react";
import { SafeAreaView, StatusBar } from "react-native";
import { registerRootComponent } from "expo";
import { Session, defaultJourney } from "../../packages/api";
import { Header, Login, Context } from "../../packages/features/shared";
import Planner from "../../packages/features/Planner";
import Driver from "../../packages/features/Driver";
import Cafe from "../../packages/features/Cafe";
import { ink } from "../../packages/ui";
// The shared client derives ws(s)://<host>/api/v1/events from this origin.
const base = (
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.EXPO_PUBLIC_BFF_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");
function Mobile() {
  const [session, enter] = useState<Session>(),
    [index, select] = useState(0),
    [ctx, save] = useState<Context>({ journey: defaultJourney() });
  const Screen = [Planner, Driver, Cafe][index];
  function clear() {
    select(0);
    enter(undefined);
    save({ journey: defaultJourney() });
  }
  useRenew(base, session, enter, clear);
  async function logout() {
    if (session?.sid) {
      try {
        await account(base, "/auth/logout", {}, session.token);
      } catch {
        globalThis.alert("Sign out failed. Reconnect and try again.");
        return;
      }
    }
    clear();
  }
  if (session?.role && session.role !== "driver")
    return <Staff session={session} base={base} logout={logout} />;
  return (
    <SafeAreaView
      style={{
        backgroundColor: ink,
        flex: 1,
        paddingTop: StatusBar.currentHeight,
      }}
    >
      <StatusBar barStyle="light-content" />
      {session ? (
        <>
          <Header
            base={base}
            rename={(name) => enter({ ...session, name })}
            {...{ session, index, select, logout }}
          />
          <Screen {...{ session, base, initial: ctx, save, logout }} />
          <Header bottom {...{ session, index, select, logout }} />
        </>
      ) : (
        <Login base={base} enter={enter} />
      )}
    </SafeAreaView>
  );
}
registerRootComponent(Mobile);
