import { Staff, useRenew } from "./Account";
import { account } from "../api/account";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Session, defaultJourney } from "../api";
import { Props, Header, Context, Login } from "./shared";
const host = import.meta.env.VITE_SHELL_URL || "http://127.0.0.1:5173";
const embedded = window.parent !== window;
export function mount(Feature: React.ComponentType<Props>, index: number) {
  function Remote() {
    const [session, enter] = useState<Session>();
    const [initial, save] = useState<Context>({ journey: defaultJourney() });
    useEffect(() => {
      if (!embedded) return;
      const listener = (e: MessageEvent) => {
        if (
          e.source === window.parent &&
          e.origin === host &&
          e.data?.type === "init" &&
          typeof e.data.session?.token === "string"
        ) {
          save(e.data.initial);
          const incoming: Session = e.data.session;
          if (incoming.sid) {
            void account(location.origin, "/auth/me", undefined, incoming.token)
              .then((me) => {
                if (
                  me.sid === incoming.sid &&
                  me.user === incoming.identity &&
                  me.role === "driver"
                )
                  enter(incoming);
                else clear();
              })
              .catch(clear);
          } else enter(incoming);
        }
      };
      window.addEventListener("message", listener);
      window.parent.postMessage({ type: "ready" }, host);
      return () => window.removeEventListener("message", listener);
    }, []);
    function clear() {
      if (embedded) window.parent.postMessage({ type: "logout" }, host);
      else {
        enter(undefined);
        save({ journey: defaultJourney() });
      }
    }
    useRenew(location.origin, embedded ? undefined : session, enter, clear);
    async function logout() {
      if (session?.sid && !embedded) {
        try {
          await account(location.origin, "/auth/logout", {}, session.token);
        } catch {
          globalThis.alert("Sign out failed. Reconnect and try again.");
          return;
        }
      }
      clear();
    }
    if (session?.role && session.role !== "driver")
      return <Staff session={session} base={location.origin} logout={logout} />;
    if (!session)
      return embedded ? null : <Login base={location.origin} enter={enter} />;
    return (
      <>
        {!embedded && (
          <Header
            base={location.origin}
            rename={(name) => enter({ ...session, name })}
            {...{ index, logout, session }}
          />
        )}
        <Feature
          {...{ initial, session, logout, base: location.origin }}
          save={(ctx) => {
            if (embedded)
              window.parent.postMessage({ type: "context", ctx }, host);
            else save(ctx);
          }}
        />
      </>
    );
  }
  createRoot(document.getElementById("root")!).render(<Remote />);
}
