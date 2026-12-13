import React, { useState, useEffect } from "react";
import {
  ScrollView,
  TextInput,
  View,
  AppState,
  Modal,
  Platform,
} from "react-native";
import { account, authenticate, secureBase } from "../api/account";
import type { Session } from "../api";
import { s, T, Button, Hint, ink, white, amber } from "../ui";

const field = {
  color: white,
  backgroundColor: ink,
  padding: 12,
  borderRadius: 10,
};
export function Credentials({
  base,
  enter,
  showDemo,
}: {
  base: string;
  enter: (v: Session) => void;
  showDemo: (v: boolean) => void;
}) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    async function start() {
      try {
        const res = await fetch(base + "/api/v1/auth/config");
        if (
          secureBase(base) &&
          (res.headers.has("X-Volt-Restore") || Platform.OS !== "web")
        ) {
          try {
            const session = await authenticate(base, "refresh");
            if (current) enter(session);
            return;
          } catch {
            /* No saved login */
          }
        }
        const config = await res.json();
        if (current) showDemo(config.demo === true);
      } catch {
        if (current)
          setError("Cannot reach the BFF. Check the server address.");
      } finally {
        if (current) setBusy(false);
      }
    }
    void start();
    return () => {
      current = false;
    };
  }, [base]);
  async function submit(action: string) {
    setBusy(true);
    setError("");
    try {
      enter(
        await authenticate(base, action, { email: email.trim(), password }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {secureBase(base) ? (
        <>
          <T bold size={20}>
            Your account
          </T>
          <TextInput
            accessibilityLabel="Email"
            placeholder="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={field}
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            accessibilityLabel="Password"
            placeholder="Password · 12–128 characters"
            autoCapitalize="none"
            secureTextEntry
            style={field}
            value={password}
            onChangeText={setPassword}
          />
          <View style={s.wrap}>
            <Button primary disabled={busy} onPress={() => submit("login")}>
              Sign in
            </Button>
            <Button disabled={busy} onPress={() => submit("register")}>
              Register as driver
            </Button>
          </View>
        </>
      ) : (
        <Hint>
          Use an HTTPS server to access personal accounts. This LAN connection
          supports demos only.
        </Hint>
      )}
      {!!error && <T color={amber}>{error}</T>}
    </>
  );
}

export function useRenew(
  base: string,
  session: Session | undefined,
  enter: (s: Session) => void,
  clear: () => void,
) {
  useEffect(() => {
    if (!session?.sid) return;
    let active = true,
      pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const updated = await authenticate(base, "refresh", {}, session.token);
        if (active) {
          if (updated.sid === session.sid) enter(updated);
          else clear();
        }
      } catch {
        if (active) clear();
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(refresh, 420000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      active = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [base, session?.token]);
}

type Row = { id: string; revision: number; details: Record<string, unknown> };
export function Staff({
  session,
  base,
  logout,
}: {
  session: Session;
  base: string;
  logout: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [status, setStatus] = useState("");
  const admin = session.role === "administrator";
  async function load() {
    try {
      if (admin) {
        const data = await account(
          base,
          "/operations/incidents",
          undefined,
          session.token,
        );
        setStatus(
          data.incidents
            .map(
              (x: { name: string; status: string }) =>
                x.name + " · " + x.status,
            )
            .join("\n") || "No incidents",
        );
      } else {
        const data = await account(
          base,
          "/staff/queue",
          undefined,
          session.token,
        );
        setRows(data);
        setStatus(data.length ? "" : "No current visits in this assignment.");
      }
    } catch {
      setStatus("Cannot load this assignment. Sign in again.");
    }
  }
  useEffect(() => {
    void load();
  }, [session.token]);
  async function confirm(row: Row, action: string) {
    try {
      await account(
        base,
        "/staff/queue/" + row.id,
        { action, confirmed: true, revision: row.revision },
        session.token,
        row.id + "-" + row.revision + "-" + action,
      );
      await load();
    } catch {
      setStatus("Change declined. Refresh and check the visit.");
    }
  }
  return (
    <ScrollView
      style={{ backgroundColor: ink }}
      contentContainerStyle={{ padding: 24, gap: 14 }}
    >
      <T bold size={22}>
        VoltStop · {session.role} {session.scope}
      </T>
      <View style={s.wrap}>
        <Button onPress={load}>Refresh</Button>
        <Button onPress={logout}>Sign out</Button>
      </View>
      <T>{status}</T>
      {rows.map((row) => (
        <View key={row.id} style={s.card}>
          <Hint>Simulated visit {row.id.slice(0, 8)}</Hint>
          <T>
            {Object.entries(row.details)
              .map(([k, v]) => k + " · " + JSON.stringify(v))
              .join("\n")}
          </T>
          <View style={s.wrap}>
            {(session.role === "cafe"
              ? ["ready", "delay"]
              : ["faster", "slower", "fault", "reset"]
            ).map((action) => (
              <Button key={action} onPress={() => confirm(row, action)}>
                Confirm {action}
              </Button>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

export function ProfileButton({
  session,
  base,
  rename,
}: {
  session: Session;
  base: string;
  rename: (name: string) => void;
}) {
  const [visible, show] = useState(false),
    [name, setName] = useState(session.name || ""),
    [message, setMessage] = useState("");
  const [sessions, setSessions] = useState<{ id: string; created: string }[]>(
    [],
  );
  const request = (path: string, data?: unknown) =>
    account(base, "/auth/" + path, data, session.token);
  const failure = () =>
    setMessage("Could not update this account. Check your session.");
  const load = () => request("sessions").then(setSessions).catch(failure);
  return (
    <>
      <Button
        label="Account settings"
        onPress={() => {
          setMessage("");
          show(true);
          void load();
        }}
      >
        Account
      </Button>
      <Modal visible={visible} transparent onRequestClose={() => show(false)}>
        <ScrollView
          style={{ backgroundColor: ink }}
          contentContainerStyle={{ padding: 24, alignItems: "center" }}
        >
          <View style={[s.card, { width: "100%", maxWidth: 520 }]}>
            <T bold size={22}>
              Your profile
            </T>
            <Hint>{session.identity}</Hint>
            <TextInput
              accessibilityLabel="Display name"
              value={name}
              maxLength={48}
              onChangeText={setName}
              style={field}
            />
            <Button
              primary
              onPress={async () => {
                try {
                  const profile = await request("profile", {
                    display_name: name,
                  });
                  rename(profile.display_name);
                  setMessage("Name saved");
                } catch {
                  failure();
                }
              }}
            >
              Save name
            </Button>
            <T bold>Active sessions</T>
            {sessions.map((row) => (
              <View key={row.id} style={s.wrap}>
                <Hint>{new Date(row.created).toLocaleString()}</Hint>
                {row.id === session.sid ? (
                  <T>This device</T>
                ) : (
                  <Button
                    onPress={() =>
                      request("sessions/" + row.id + "/revoke", {})
                        .then(load)
                        .catch(failure)
                    }
                  >
                    Revoke
                  </Button>
                )}
              </View>
            ))}
            {!!message && <T>{message}</T>}
            <Button onPress={() => show(false)}>Close</Button>
          </View>
        </ScrollView>
      </Modal>
    </>
  );
}
