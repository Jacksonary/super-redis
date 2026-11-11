import { useCallback, useEffect, useRef, useState } from "react";
import { Layout, theme, Typography, ConfigProvider, Tooltip, Button, App as AntApp } from "antd";
import { MenuUnfoldOutlined, SettingOutlined, PlusOutlined } from "@ant-design/icons";
import { Sidebar } from "./components/Sidebar";
import { LogoMark } from "./components/LogoMark";
import { Workspace } from "./components/Workspace";
import { SettingsModal } from "./components/SettingsModal";
import { TaskPanel } from "./components/TaskPanel";
import { ConnectionForm } from "./components/ConnectionForm";
import type { AppSettings, ConnectionSummary, SelectedTarget, Task } from "./types";
import { api } from "./api";
import { getLocale, setLocale } from "./i18n";
import { tuneConnectionColor } from "./utils";
import { useRedisEvent } from "./useRedisEvents";
import AntdAppBridge from "./antd-app";

const { Content } = Layout;
const { Text } = Typography;

export default function App() {
  const [isDark, setIsDark] = useState(() => localStorage.getItem("theme") === "dark");
  const [locale, setLocaleState] = useState(getLocale());
  const [connections, setConnections] = useState<ConnectionSummary[]>([]);
  const [selected, setSelected] = useState<SelectedTarget | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [collapsed, setCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);

  const dragging = useRef(false);
  const siderRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Remember the last-selected DB per connection so that switching away and back
  // keeps the chosen DB (instead of resetting to the connection's default db).
  const lastDbRef = useRef<Map<string, number>>(new Map());

  const selectConnection = (t: SelectedTarget) => {
    lastDbRef.current.set(t.connectionId, t.db);
    setSelected(t);
  };

  const changeDb = (connId: string, db: number) => {
    lastDbRef.current.set(connId, db);
    setSelected({ connectionId: connId, db });
  };

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };

  const changeLocale = (lang: string) => {
    setLocale(lang);
    setLocaleState(lang);
  };

  // Persist app settings; keep the in-memory copy in sync.
  const saveSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppSettings((prev) => {
      const next = { ...(prev ?? {}), ...patch } as AppSettings;
      api.putAppSettings(next).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.style.background = isDark ? "#111213" : "#f0f2f5";
    document.body.style.background = isDark ? "#111213" : "#f0f2f5";
    // Push the theme CSS vars onto <html> (not just the nested [data-theme] div)
    // so antd modals/popups — which render in a body-level portal OUTSIDE
    // <div data-theme> — still resolve the same surface/border/type colors. This
    // is what fixes the thick-bright divider + missing type hues in dialogs.
    const s = document.documentElement.style;
    if (isDark) {
      s.setProperty("--surface", "#111213");
      s.setProperty("--surface-raised", "#1a1c1f");
      s.setProperty("--border", "rgba(255,255,255,0.12)");
      s.setProperty("--border-strong", "rgba(255,255,255,0.18)");
      s.setProperty("--border-hairline", "rgba(255,255,255,0.06)");
      s.setProperty("--modal-divider", "rgba(255,255,255,0.14)");
      s.setProperty("--accent", "#1668dc");
      s.setProperty("--accent-ink", "#4080ff");
    } else {
      s.setProperty("--surface", "#f0f2f5");
      s.setProperty("--surface-raised", "#ffffff");
      s.setProperty("--border", "rgba(0,0,0,0.10)");
      s.setProperty("--border-strong", "rgba(0,0,0,0.16)");
      s.setProperty("--border-hairline", "rgba(0,0,0,0.06)");
      s.setProperty("--modal-divider", "#d9d9d9");
      s.setProperty("--accent", "#1677ff");
      s.setProperty("--accent-ink", "#0958d9");
    }
  }, [isDark]);

  const refreshConnections = useCallback(() => {
    api
      .listConnections()
      .then((cs) => {
        setConnections(cs);
        if (selected) {
          const stillThere = cs.some((c) => c.id === selected.connectionId);
          if (!stillThere) setSelected(null);
        }
      })
      .catch(() => {});
  }, [selected]);

  useEffect(() => {
    refreshConnections();
    api.getAppSettings().then((s) => {
      setAppSettings(s);
      if (s.language) changeLocale(s.language);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resizable sidebar (mirrors super-s3).
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!dragging.current) return;
      const w = Math.max(200, Math.min(420, e.clientX));
      if (siderRef.current) siderRef.current.style.width = `${w}px`;
      if (contentRef.current) contentRef.current.style.marginLeft = `${w}px`;
      setSidebarWidth(w);
    };
    const up = () => {
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.classList.remove("dragging");
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    return () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
  }, []);

  // Global task events.
  useRedisEvent<{ task_id: string; progress: number; total?: number; done?: number; message?: string }>(
    "task-progress",
    (p) => {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === p.task_id
            ? { ...t, progress: p.progress, total: p.total, done: p.done, message: p.message }
            : t
        )
      );
    }
  );
  useRedisEvent<{ task_id: string; state: string }>("task-state", (p) => {
    const status = p.state as Task["status"];
    setTasks((prev) => prev.map((t) => (t.id === p.task_id ? { ...t, status } : t)));
  });

  // Compute layout colors directly from the theme. `theme.useToken()` yields the
  // DEFAULT (light) tokens when called outside `<ConfigProvider>`, which is why the
  // sidebar and content could end up in different palettes.
  // Surface/border come from the theme CSS vars (one source). Content = base
  // surface; the sidebar and panels use a raised surface so the shell reads as
  // two planes instead of one flat slab (the core fix for "monotonous").
  const contentBg = "var(--surface)";
  const borderColor = "var(--border)";

  return (
    <div data-theme={isDark ? "dark" : "light"}>
      <ConfigProvider
        theme={{
          algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: isDark ? { colorBgLayout: "#111213" } : { colorBgLayout: "#f0f2f5" },
          components: {
            Segmented: {
              // Selected segment uses a semi-transparent primary blue so it stands
              // out in both themes while letting the layout background show through,
              // instead of a hard solid that fights the theme. Driven via the token
              // so antd's own CSS-in-JS can't overwrite it.
              itemSelectedBg: isDark ? "rgba(22, 119, 255, 0.28)" : "rgba(22, 119, 255, 0.18)",
              itemSelectedColor: isDark ? "rgba(255, 255, 255, 0.92)" : "#0958d9",
            },
            // Antd v5 Table cell height comes from this DESIGN TOKEN (not CSS), so
            // global overrides can't shrink it. Tighten the small-size cell padding
            // to compact the key-browser / value-viewer rows.
            Table: {
              cellPaddingBlockSM: 3,
              cellPaddingInlineSM: 6,
            },
          },
        }}
      >
        <AntApp>
          <AntdAppBridge />
          <Layout
            style={{ height: "100vh" }}
          onContextMenu={(e) => {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
          }}
        >
          <div
            ref={siderRef}
            style={{
              width: collapsed ? 48 : sidebarWidth,
              background: "var(--surface)",
              borderRight: `1px solid ${borderColor}`,
              height: "100vh",
              position: "fixed",
              left: 0,
              top: 0,
              zIndex: 1,
              overflow: "hidden",
            }}
          >
            {collapsed ? (
              <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 0", gap: 8 }}>
                <Tooltip title="Settings">
                  <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)} />
                </Tooltip>
                <div style={{ flex: 1, overflow: "auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%" }}>
                  {connections.map((c) => (
                    <Tooltip key={c.id} title={c.name} placement="right">
                      <button
                        onClick={() => selectConnection({ connectionId: c.id, db: c.db })}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          border:
                            selected?.connectionId === c.id
                              ? isDark
                                ? "2px solid rgba(255,255,255,0.9)"
                                : "2px solid rgba(0,0,0,0.7)"
                              : "1px solid var(--border-strong)",
                          background: c.color ? tuneConnectionColor(c.color, isDark) ?? "#1677ff" : "#1677ff",
                          color: "#fff",
                          fontSize: 10,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          padding: 0,
                        }}
                      >
                        {c.name.slice(0, 3)}
                      </button>
                    </Tooltip>
                  ))}
                  <Tooltip title="Add connection" placement="right">
                    <Button
                      shape="circle"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => setFormOpen(true)}
                      style={{ flexShrink: 0 }}
                    />
                  </Tooltip>
                </div>
                <Tooltip title="Expand sidebar">
                  <Button icon={<MenuUnfoldOutlined />} onClick={() => setCollapsed(false)} />
                </Tooltip>
              </div>
            ) : (
              <Sidebar
                connections={connections}
                selected={selected}
                onSelect={(t) => {
                  if (!t) return setSelected(null);
                  // Prefer the remembered DB for this connection, if any.
                  const remembered = lastDbRef.current.get(t.connectionId);
                  selectConnection(remembered !== undefined ? { ...t, db: remembered } : t);
                }}
                isDark={isDark}
                locale={locale}
                onLocaleChange={changeLocale}
                onConnectionsChange={refreshConnections}
                onOpenSettings={() => setSettingsOpen(true)}
                onCollapse={() => setCollapsed(true)}
              />
            )}
            <div
              className="splitter splitter-v"
              onMouseDown={() => {
                dragging.current = true;
                document.body.style.cursor = "col-resize";
                document.body.classList.add("dragging");
              }}
              style={{ position: "absolute", top: 0, right: 0, width: 4, height: "100%", zIndex: 10 }}
            />
          </div>

          <div ref={contentRef} style={{ marginLeft: collapsed ? 48 : sidebarWidth, height: "100%" }}>
            <Content style={{ background: contentBg, height: "100%", minHeight: 0 }}>
              {selected ? (
                <Workspace
                  key={`${selected.connectionId}-${selected.db}`}
                  target={selected}
                  connectionName={connections.find((c) => c.id === selected.connectionId)?.name ?? ""}
                  readonly={connections.find((c) => c.id === selected.connectionId)?.readonly ?? false}
                  delimiter={appSettings?.keyDelimiter ?? ":"}
                  isDark={isDark}
                  onDbChange={(db) => changeDb(selected.connectionId, db)}
                />
              ) : (
                <div className="empty-state-wrap" style={{ height: "100%", justifyContent: "center" }}>
                  <span className="empty-state-logo" style={{ color: "var(--logo-mark)" }}>
                    <LogoMark size={110} />
                  </span>
                  <Text style={{ fontSize: 15, fontWeight: 600 }}>Super Redis</Text>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    {locale === "zh-CN" ? "从左侧选择一个连接开始" : "Choose a connection from the sidebar"}
                  </Text>
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setFormOpen(true)} style={{ marginTop: 4 }}>
                    {locale === "zh-CN" ? "添加连接" : "Add connection"}
                  </Button>
                </div>
              )}
            </Content>
          </div>

          <TaskPanel tasks={tasks} onDismiss={(id) => setTasks((p) => p.filter((t) => t.id !== id))} />
        </Layout>

          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            isDark={isDark}
            onThemeToggle={toggleTheme}
            locale={locale}
            settings={appSettings}
            saveSettings={saveSettings}
            onRefreshConnections={refreshConnections}
          />

          <ConnectionForm
            open={formOpen}
            initialSummary={null}
            onClose={() => setFormOpen(false)}
            onSaved={() => {
              setFormOpen(false);
              refreshConnections();
            }}
            locale={locale}
          />
        </AntApp>
      </ConfigProvider>
    </div>
  );
}
