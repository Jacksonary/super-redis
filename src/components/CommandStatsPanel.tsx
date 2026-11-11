import { useCallback, useEffect, useState } from "react";
import { Table, Button, Space, Typography, theme, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { message } from "../antd-app";
import type { SelectedTarget } from "../types";
import { api } from "../api";
import { useTableBodyHeight } from "../utils";
import { TruncatedText } from "./TruncatedText";
import { ResizableTitle, useResizableColumns } from "./ResizableTable";

const { Text } = Typography;

type CmdStat = Record<string, number | string>;
type Latency = { command: string; timestamp: number; latest: number; max: number };

export function CommandStatsPanel({ target }: { target: SelectedTarget }) {
  const { token } = theme.useToken();
  const [stats, setStats] = useState<CmdStat[]>([]);
  const [latency, setLatency] = useState<Latency[]>([]);
  const [loading, setLoading] = useState(false);
  const [fillRef, bodyH] = useTableBodyHeight();
  // The latency block shares the panel with the main table, so it must follow
  // the (resizable) panel height too — not a hardcoded 200px.
  const [latencyRef, latencyH] = useTableBodyHeight();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, l] = await Promise.all([api.getCommandStats(target.connectionId), api.getLatency(target.connectionId)]);
      setStats(s);
      setLatency(l);
    } catch (e) {
      message.error(String(e));
    } finally {
      setLoading(false);
    }
  }, [target.connectionId]);

  // Load on entry (mirrors Slow Log) so the panel isn't blank.
  useEffect(() => {
    load();
  }, [load]);

  const baseColumns: TableColumnsType<CmdStat> = [
    { title: "Command", dataIndex: "command", width: 220, ellipsis: { showTitle: false }, render: (c: string) => <TruncatedText className="mono" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{c}</TruncatedText> },
    { title: "Calls", dataIndex: "calls", width: 100, align: "right", sorter: (a, b) => Number(a.calls) - Number(b.calls), render: (v) => <span style={{ fontVariantNumeric: "tabular-nums" }}>{v}</span> },
    { title: "Total µs", dataIndex: "usec", width: 110, align: "right", sorter: (a, b) => Number(a.usec) - Number(b.usec), render: (v) => <span style={{ fontVariantNumeric: "tabular-nums" }}>{v}</span> },
    {
      title: "µs/call",
      dataIndex: "usec_per_call",
      width: 110,
      align: "right",
      sorter: (a, b) => Number(a.usec_per_call) - Number(b.usec_per_call),
      render: (v: number) => (
        <span
          className="mono"
          style={{ fontSize: 12, color: Number(v) >= 1000 ? token.colorWarning : token.colorTextSecondary }}
        >
          {Number(v).toFixed(1)}
        </span>
      ),
    },
    { title: "Failed", dataIndex: "failed_calls", width: 80, align: "right", render: (v) => <span style={{ fontVariantNumeric: "tabular-nums" }}>{v}</span> },
    {
      title: (
        <Tooltip title="Refresh">
          <Button size="small" type="text" icon={<ReloadOutlined />} loading={loading} onClick={load} />
        </Tooltip>
      ),
      key: "spacer",
      width: 60,
      align: "center",
      render: () => null,
    },
  ];
  const columns = useResizableColumns(baseColumns);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 12, padding: 12, overflow: "hidden" }}>
      <div ref={fillRef} style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <Table<CmdStat>
        size="small"
        rowKey="command"
        dataSource={stats}
        loading={loading}
        pagination={{ pageSize: 50, size: "small" }}
        scroll={{ y: bodyH }}
        style={{ height: "100%" }}
        columns={columns}
        components={{ header: { cell: ResizableTitle } }}
      />
      </div>

      {latency.length > 0 && (
        <div style={{ flex: "0 1 240px", minHeight: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          <Text strong style={{ fontSize: 12, flexShrink: 0 }}>Latency (LATENCY LATEST)</Text>
          <div ref={latencyRef} style={{ flex: 1, minHeight: 0, position: "relative" }}>
            <Table<Latency>
              size="small"
              rowKey="command"
              dataSource={latency}
              pagination={false}
              scroll={{ y: latencyH }}
              style={{ height: "100%" }}
              columns={[
                { title: "Command", dataIndex: "command", render: (c: string) => <span className="mono" style={{ fontSize: 12 }}>{c}</span> },
                { title: "Latest (ms)", dataIndex: "latest", width: 120, align: "right", render: (v: number) => <span className="mono" style={{ fontSize: 12 }}>{(v / 1000).toFixed(1)}</span> },
                { title: "Max (ms)", dataIndex: "max", width: 120, align: "right", render: (v: number) => <span className="mono" style={{ fontSize: 12, color: v >= 100000 ? token.colorError : token.colorWarning }}>{(v / 1000).toFixed(1)}</span> },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
