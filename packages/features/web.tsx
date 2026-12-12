import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Session, defaultJourney } from "../api";
import { Props, Header, Context, Login } from "./shared";
const host = "http://127.0.0.1:5173";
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
          enter(e.data.session);
        }
      };
      window.addEventListener("message", listener);
      window.parent.postMessage({ type: "ready" }, host);
      return () => window.removeEventListener("message", listener);
    }, []);
    const logout = () => {
      if (embedded) window.parent.postMessage({ type: "logout" }, host);
      else {
        enter(undefined);
        save({ journey: defaultJourney() });
      }
    };
    if (!session)
      return embedded ? null : <Login base={location.origin} enter={enter} />;
    return (
      <>
        {!embedded && <Header {...{ index, logout, session }} />}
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
