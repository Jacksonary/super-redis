import { useCallback, useLayoutEffect, useState } from "react";

/** Connection color: keep the preset as-is on light, nudge very-dark presets
 * lighter on dark so they stay legible. Shared so the sidebar rows, the group
 * bars, and the collapsed rail use the SAME tuned color. */
export function tuneConnectionColor(hex: string | null | undefined, isDark: boolean): string | null | undefined {
  if (!hex) return hex;
  if (!isDark) return hex;
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum >= 95) return hex;
  const k = 0.45;
  const lr = Math.round(r + (255 - r) * k);
  const lg = Math.round(g + (255 - g) * k);
  const lb = Math.round(b + (255 - b) * k);
  return `#${((lr << 16) | (lg << 8) | lb).toString(16).padStart(6, "0")}`;
}

/** Measure a flex-growing container (e.g. the key browser list area) so it can
 * fill the available height. The app's panels are resizable, so any hardcoded
 * `calc(100vh - Npx)` would not match the real height. */
export function useContainerHeight<T extends HTMLElement = HTMLDivElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [h, setH] = useState(0);
  // A callback ref (not an object ref) so the effect re-runs if the node is
  // replaced — a plain ref is captured once and silently keeps observing the
  // old, detached element.
  const ref = useCallback((node: T | null) => setEl(node), []);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, h] as const;
}

/** Measure the container so an antd Table's scroll body fits without clipping
 * the last row. `scroll.y` constrains ONLY the table body, so this subtracts
 * the container's padding plus the table HEADER and PAGINATION (including the
 * pagination's margins). It also watches the header and pagination directly:
 * the pagination only mounts once the table knows its total, and a resized
 * column can make the header wrap — neither changes the container's size, so
 * observing the container alone would miss both. */
export function useTableBodyHeight<T extends HTMLElement = HTMLDivElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [bodyH, setBodyH] = useState(0);
  const ref = useCallback((node: T | null) => setEl(node), []);

  useLayoutEffect(() => {
    if (!el) return;
    const node = el;

    let observedHeader: Element | null = null;
    let observedPagination: Element | null = null;
    const ro = new ResizeObserver(() => compute());

    function compute() {
      const wrapper = node.querySelector(".ant-table-wrapper") as HTMLElement | null;
      const header = wrapper?.querySelector(".ant-table-thead") as HTMLElement | null;
      const pagination = node.querySelector(".ant-pagination") as HTMLElement | null;
      const style = getComputedStyle(node);
      const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const headerH = header?.offsetHeight ?? 0;
      let paginationH = 0;
      if (pagination) {
        const pStyle = getComputedStyle(pagination);
        // offsetHeight excludes margins; antd puts a vertical margin on the
        // pagination, so it must be subtracted too or the last row is clipped.
        paginationH =
          pagination.offsetHeight +
          (parseFloat(pStyle.marginTop) || 0) +
          (parseFloat(pStyle.marginBottom) || 0);
      }
      setBodyH(Math.max(0, node.clientHeight - padY - headerH - paginationH));
    }

    function observeParts() {
      const wrapper = node.querySelector(".ant-table-wrapper");
      const header = (wrapper?.querySelector(".ant-table-thead") as Element | null) ?? null;
      const pagination = (node.querySelector(".ant-pagination") as Element | null) ?? null;
      // Only re-register when the part itself changed — re-observing on every
      // table DOM mutation would make ResizeObserver deliver an initial callback
      // each time and force a synchronous layout.
      if (header !== observedHeader) {
        if (observedHeader) ro.unobserve(observedHeader);
        if (header) ro.observe(header);
        observedHeader = header;
      }
      if (pagination !== observedPagination) {
        if (observedPagination) ro.unobserve(observedPagination);
        if (pagination) ro.observe(pagination);
        observedPagination = pagination;
      }
    }

    // The container itself shrinks/grows with the resizable panels and the
    // window; without this the body height goes stale on any vertical resize.
    ro.observe(node);
    compute();
    observeParts();

    const mo = new MutationObserver(() => {
      observeParts();
      compute();
    });
    mo.observe(node, { childList: true, subtree: true });

    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [el]);

  return [ref, bodyH] as const;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || bytes < 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

export function formatTimestamp(secs: number): string {
  if (!secs || secs < 0) return "-";
  const d = new Date(secs * 1000);
  return d.toLocaleString();
}

export function ttlText(ttl: number): string {
  if (ttl === -1) return "permanent";
  if (ttl === -2) return "missing";
  if (ttl >= 60) return `${Math.floor(ttl / 60)}m${ttl % 60}s`;
  return `${ttl}s`;
}

export function isValidJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

export function prettyJson(s: string): string {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}

export function truncate(s: string, n = 80): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

/** A node in the folder/tree key view. `key` is the full path, `title` the last segment. */
export interface KeyTreeNode {
  key: string;
  title: string;
  isLeaf?: boolean;
  children?: KeyTreeNode[];
}

/**
 * Group a flat list of Redis keys into a folder tree by a delimiter (default ":").
 *
 * Every key is preserved as a leaf (its `key` is the real Redis key), so keys that
 * differ only by empty segments (`a:b` vs `a::b`) never collapse. A node that is
 * both a real key and a prefix of others is shown as an expandable folder that is
 * still selectable (clicking its title opens the key's value). Empty segments are
 * kept and titled with the delimiter so no key is lost to an empty-title node.
 */
export function groupKeys(keys: string[], delimiter: string): KeyTreeNode[] {
  type N = { key: string; title: string; children: Record<string, N>; isKey: boolean };
  const root: Record<string, N> = {};
  for (const raw of keys) {
    if (raw === "") continue;
    const segs = raw.split(delimiter);
    let cur = root;
    let path = "";
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      path = i === 0 ? seg : path + delimiter + seg;
      if (!cur[path]) cur[path] = { key: path, title: seg, children: {}, isKey: false };
      if (i < segs.length - 1) cur = cur[path].children;
    }
    cur[path].isKey = true;
  }
  const convert = (m: Record<string, N>): KeyTreeNode[] => {
    const out: KeyTreeNode[] = [];
    for (const p of Object.keys(m)) {
      const node = m[p];
      const children = convert(node.children);
      const title = node.title === "" ? delimiter : node.title;
      if (node.isKey) {
        // The real key always appears as its own leaf.
        out.push({ key: node.key, title, isLeaf: true });
        // If it is ALSO a prefix of other keys, show a separate folder node so the
        // key and the folder don't get merged into one ambiguous node.
        if (children.length) {
          out.push({ key: node.key + delimiter, title, isLeaf: false, children });
        }
      } else if (children.length) {
        out.push({ key: node.key, title, isLeaf: false, children });
      } else {
        out.push({ key: node.key, title, isLeaf: true });
      }
    }
    // Folders first, then leaves; each group sorted alphabetically by title.
    return out.sort((a, b) => {
      const aFolder = !!a.children;
      const bFolder = !!b.children;
      if (aFolder !== bFolder) return aFolder ? -1 : 1;
      return a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
    });
  };
  return convert(root);
}
