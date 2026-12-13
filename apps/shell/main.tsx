import { Staff, useRenew } from "../../packages/features/Account";
import { account } from "../../packages/api/account";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Header, Login, Context, names } from "../../packages/features/shared";
import { Session, defaultJourney } from "../../packages/api";
const origins = [
  import.meta.env.VITE_PLANNER_URL || "http://127.0.0.1:5174",
  import.meta.env.VITE_DRIVER_URL || "http://127.0.0.1:5175",
  import.meta.env.VITE_CAFE_URL || "http://127.0.0.1:5176",
];
function Shell() {
  const [session, enter] = useState<Session>();
  const [index, select] = useState(0);
  const [failed, fail] = useState(false);
  const [version, retry] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const ctx = useRef<Context>({ journey: defaultJourney() });
  function clear() {
    enter(undefined);
    select(0);
    ctx.current = { journey: defaultJourney() };
  }
  useRenew(location.origin, session, enter, clear);
  async function logout() {
    if (session?.sid) {
      try {
        await account(location.origin, "/auth/logout", {}, session.token);
      } catch {
        globalThis.alert("Sign out failed. Reconnect and try again.");
        return;
      }
    }
    clear();
  }
  const origin = origins[index];
  useEffect(() => {
    if (!session || (session.role && session.role !== "driver")) return;
    fail(false);
    const timer = setTimeout(() => fail(true), 12000);
    function handle(e: MessageEvent) {
      if (
        e.origin !== origin ||
        !frame.current ||
        e.source !== frame.current.contentWindow
      )
        return;
      if (e.data?.type === "ready") {
        clearTimeout(timer);
        fail(false);
        frame.current.contentWindow?.postMessage(
          {
            type: "init",
            session: session?.sid
              ? {
                  identity: session.identity,
                  sid: session.sid,
                  token: "cookie:" + session.sid,
                  role: session.role,
                }
              : session,
            initial: ctx.current,
          },
          origin,
        );
      } else if (
        e.data?.type === "context" &&
        e.data.ctx?.journey?.origin === "Oak"
      )
        ctx.current = e.data.ctx;
      else if (e.data?.type === "logout") logout();
    }
    window.addEventListener("message", handle);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", handle);
    };
  }, [session?.token, origin, version]);
  if (session?.role && session.role !== "driver")
    return <Staff session={session} base={location.origin} logout={logout} />;
  if (!session) return <Login base={location.origin} enter={enter} />;
  const props = { session, index, select, logout };
  return (
    <>
      <Header
        base={location.origin}
        rename={(name) => enter({ ...session, name })}
        {...props}
      />
      {failed && (
        <div style={{ padding: 26, color: "white" }}>
          {names[index]} unavailable.{" "}
          <button onClick={() => retry(version + 1)}>Retry</button>{" "}
          <a style={{ color: "#bdff52" }} href={origin}>
            Open separately
          </a>
        </div>
      )}
      <iframe
        ref={frame}
        key={origin + version}
        title={names[index]}
        src={origin}
        style={{
          display: failed ? "none" : "block",
          border: 0,
          width: "100%",
          flex: 1,
        }}
      />
      <Header {...props} bottom />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Shell />);
