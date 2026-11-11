import { useCallback, useEffect, useState } from "react";
import { Table, Input, Button, Space, Tooltip, Modal } from "antd";
import { SearchOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";
import { message, modal } from "../antd-app";
import type { SelectedTarget } from "../types";
import { api } from "../api";
import { useTableBodyHeight } from "../utils";
import { TruncatedText } from "./TruncatedText";

interface Props {
  target: SelectedTarget;
  currentKey: string;
  refreshSignal?: number;
  readonly?: boolean;
}

const PAGE = 200;

export function ListViewer({ target, currentKey, refreshSignal, readonly = false }: Props) {
  const { connectionId: connId, db } = target;
  const [fillRef, bodyH] = useTableBodyHeight();
  const [items, setItems] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pushVal, setPushVal] = useState("");
  const [search, setSearch] = useState("");
  const [searchIdx, setSearchIdx] = useState<number | null>(null);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");

  const load = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const res = await api.getListItems(connId, db, currentKey, p * PAGE, (p + 1) * PAGE - 1);
        setItems(res.items);
        setTotal(res.total);
      } catch (e) {
        message.error(String(e));
      } finally {
        setLoading(false);
      }
    },
    [connId, db, currentKey]
  );

  useEffect(() => {
    setPage(0);
    load(0);
  }, [connId, db, currentKey, load, refreshSignal]);

  const push = async (left: boolean) => {
    await api.pushListItem(connId, db, currentKey, pushVal, left);
    setPushVal("");
    load(page);
  };

  const remove = (value: string, index?: number) => {
    modal.confirm({
      title: "Delete item",
      content: `Delete index ${index}?`,
      okText: "Delete",
      cancelText: "Cancel",
      okButtonProps: { danger: true },
      onOk: async () => {
        await api.deleteListItem(connId, db, currentKey, value, index);
        message.success("deleted");
        load(page);
      },
    });
  };

  const editValue = (value: string, index: number) => {
    setEditVal(value);
    setEditIndex(index);
  };

  const saveEdit = async () => {
    if (editIndex === null) return;
    await api.setListValue(connId, db, currentKey, editIndex, editVal);
    message.success("saved");
    setEditIndex(null);
    load(page);
  };

  const doSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q) {
      setSearchIdx(null);
      return;
    }
    try {
      const res = await api.searchListValue(connId, db, currentKey, q);
      if (res.found) {
        setSearchIdx(res.index);
      } else {
        message.info("Value not found in list");
        setSearchIdx(null);
      }
    } catch (e) {
      message.error(String(e));
    }
  };

  return (
    <div className="value-viewer" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Space>
          <Input
            value={pushVal}
            placeholder="value"
            disabled={readonly}
            style={{ width: 220 }}
            onChange={(e) => setPushVal(e.target.value)}
            onPressEnter={() => push(false)}
          />
          <Button size="small" disabled={readonly} onClick={() => push(true)}>LPUSH</Button>
          <Button size="small" type="primary" disabled={readonly} onClick={() => push(false)}>RPUSH</Button>
        </Space>
        <div style={{ flex: 1 }} />
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder="Find value"
          style={{ width: 180 }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onPressEnter={() => doSearch(search)}
        />
      </div>
      {/* The custom Prev/Next footer below is NOT wrapped: it is not an
          `.ant-pagination`, so the measuring hook would not subtract it. */}
      <div ref={fillRef} style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <Table<string>
        size="small"
        rowKey={(v, i) => `${i}`}
        columns={[
          { title: <span>Index (Total: {total})</span>, render: (_, __, i) => <span className="mono" style={{ fontSize: 12 }}>{page * PAGE + i}</span> },
          { title: "Value", ellipsis: { showTitle: false }, render: (_, v) => <TruncatedText className="mono" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{v}</TruncatedText> },
          {
            title: "Actions",
            width: 100,
            align: "center",
            render: (_, v, i) => {
              const idx = page * PAGE + i;
              return (
                <Space size={4}>
                  <Tooltip title={readonly ? "Edit value (read-only)" : "Edit value"}>
                    <Button size="small" type="text" icon={<EditOutlined />} disabled={readonly} onClick={() => editValue(v, idx)} />
                  </Tooltip>
                  <Tooltip title={readonly ? "Delete (read-only)" : "Delete"}>
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={readonly} onClick={() => remove(v, idx)} />
                  </Tooltip>
                </Space>
              );
            },
          },
        ]}
        dataSource={items}
        loading={loading}
        pagination={false}
        scroll={{ y: bodyH }}
        style={{ height: "100%" }}
        onRow={(_, i) => ({
          style: searchIdx !== null && page * PAGE + (i ?? 0) === searchIdx ? { background: "rgba(22,119,255,0.18)" } : {},
        })}
      />
      </div>
      <Space style={{ justifyContent: "flex-end", flexShrink: 0 }}>
        <span style={{ fontSize: 12, opacity: 0.6 }}>Total {total} items, page {page + 1}</span>
        <Button size="small" disabled={page === 0} onClick={() => { setPage((p) => p - 1); load(page - 1); }}>Prev</Button>
        <Button size="small" disabled={(page + 1) * PAGE >= total} onClick={() => { setPage((p) => p + 1); load(page + 1); }}>Next</Button>
      </Space>
      <Modal
        className="modal-title-divider"
        open={editIndex !== null}
        title={`Edit index ${editIndex}`}
        okText="Save"
        cancelText="Cancel"
        onOk={saveEdit}
        onCancel={() => setEditIndex(null)}
      >
        <Input value={editVal} onChange={(e) => setEditVal(e.target.value)} autoFocus onPressEnter={saveEdit} />
      </Modal>
    </div>
  );
}
