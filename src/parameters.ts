import {
  uid,
  createNode,
  nodePath,
  treeRows,
  finalVariants,
  type Project,
  type Variant,
  type Parameter,
} from "./model";
export const MAX_GENERATED_QR = 5000;
export const createParameter = (parentId: string | null = null): Parameter => ({
  id: uid(),
  parentId,
  key: "",
  values: [],
});
export function parameterRows(parameters: Parameter[]) {
  const children = new Map<string | null, Parameter[]>();
  for (const n of parameters)
    children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  const stack = (children.get(null) ?? [])
    .map((node) => ({ node, depth: 0 }))
    .reverse();
  const rows: { node: Parameter; depth: number }[] = [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    stack.push(
      ...(children.get(row.node.id) ?? [])
        .map((node) => ({ node, depth: row.depth + 1 }))
        .reverse(),
    );
  }
  if (rows.length !== parameters.length)
    throw new Error("В дереве ключей есть цикл или неизвестный родитель.");
  return rows;
}
type Trie = {
  key: string;
  value: string;
  id: string;
  terminal: boolean;
  children: Trie[];
  shape?: string;
};
// Factor identical suffixes only: correlated branches retain their own values.
// This also merges repeated legacy prefixes without creating new combinations.
export function parameterTree(project: Project): Parameter[] {
  if (project.parameters) return project.parameters;
  const root: Trie = {
    id: "root",
    key: "",
    value: "",
    terminal: false,
    children: [],
  };
  for (const leaf of project.variants.length ? finalVariants(project) : []) {
    const path = nodePath(project, leaf);
    let current = root;
    for (let i = 0; i < path.length; i++) {
      const n = path[i];
      const terminal = i === path.length - 1;
      let child = current.children.find(
        (c) =>
          c.key === n.key &&
          c.value === n.value &&
          c.terminal === terminal &&
          !terminal,
      );
      if (!child) {
        child = {
          id: n.id,
          key: n.key,
          value: n.value,
          terminal,
          children: [],
        };
        current.children.push(child);
      }
      current = child;
    }
  }
  const stack = [root];
  const all: Trie[] = [];
  while (stack.length) {
    const n = stack.pop()!;
    all.push(n);
    stack.push(...n.children);
  }
  const shapes = new Map<string, string>();
  for (const n of all.reverse()) {
    const shape = JSON.stringify(
      n.children
        .map((c) => [c.key, c.value, c.terminal, c.shape])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    );
    if (!shapes.has(shape)) shapes.set(shape, String(shapes.size));
    n.shape = shapes.get(shape)!;
  }
  const result: Parameter[] = [];
  const pending: { children: Trie[]; parentId: string | null }[] = [
    { children: root.children, parentId: null },
  ];
  const used = new Set<string>();
  while (pending.length) {
    const { children, parentId } = pending.pop()!;
    const groups: { nodes: Trie[]; signature: string }[] = [];
    for (const n of children) {
      const signature = JSON.stringify([n.key, n.terminal, n.shape]);
      let group = groups.find(
        (g) =>
          g.signature === signature &&
          !g.nodes.some((c) => c.value === n.value),
      );
      if (!group) {
        group = { nodes: [], signature };
        groups.push(group);
      }
      group.nodes.push(n);
    }
    for (const group of groups) {
      const first = group.nodes[0];
      let id = first.id;
      if (used.has(id)) id = uid();
      used.add(id);
      result.push({
        id,
        parentId,
        key: first.key,
        values: group.nodes.map((n) => n.value),
      });
      pending.push({ children: first.children, parentId: id });
    }
  }
  return result;
}
const signature = (path: { key: string; value: string }[]) =>
  JSON.stringify(path.map((n) => [n.key, n.value]));
function stableId(value: string) {
  let a = 2166136261,
    b = 3335557771;
  for (const c of value) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
    b = Math.imul(b ^ c.charCodeAt(0), 2246822519) >>> 0;
  }
  return `qr-${a.toString(36)}-${b.toString(36)}`;
}
export function withParameters(
  project: Project,
  parameters: Parameter[],
): Project {
  const rows = parameterRows(parameters);
  const parentIds = new Set(parameters.map((n) => n.parentId));
  const counts = new Map<string, number>();
  let total = 0;
  for (const { node } of rows) {
    const count =
      (node.parentId === null ? 1 : counts.get(node.parentId)!) *
      Math.max(1, node.values.length);
    counts.set(node.id, count);
    if (!parentIds.has(node.id)) total += count;
    if (!Number.isSafeInteger(count) || total > MAX_GENERATED_QR)
      throw new Error(
        `Получается больше ${MAX_GENERATED_QR} QR. Уменьшите число значений.`,
      );
  }
  const old = new Map<string, Variant[]>();
  const oldPaths = new Map<string, { key: string; value: string }[]>();
  for (const { node: n } of treeRows(project)) {
    const path = [
      ...(n.parentId ? oldPaths.get(n.parentId)! : []),
      { key: n.key, value: n.value },
    ];
    oldPaths.set(n.id, path);
    const k = signature(path);
    old.set(k, [...(old.get(k) ?? []), n]);
  }
  const contexts = new Map<
    string,
    { variant: Variant; path: { key: string; value: string }[] }[]
  >();
  const variants: Variant[] = [];
  const usedIds = new Set<string>();
  for (const { node } of rows) {
    const parents =
      node.parentId === null
        ? [{ variant: null, path: [] }]
        : contexts.get(node.parentId)!;
    const next = [];
    for (const parent of parents)
      for (const value of node.values.length
        ? [...new Set(node.values)]
        : [""]) {
        const key = node.values.length ? node.key : "";
        const path = [...parent.path, { key, value }];
        const candidates = old.get(signature(path));
        const previous = candidates?.shift();
        const leaf = !parentIds.has(node.id);
        let id =
          previous?.id ??
          stableId(
            JSON.stringify([node.id, parent.variant?.id ?? "", key, value]),
          );
        if (usedIds.has(id)) id = uid();
        usedIds.add(id);
        const variant: Variant = {
          ...createNode(parent.variant?.id ?? null),
          id,
          key,
          value,
          name:
            previous?.name ||
            (leaf
              ? path
                  .filter((n) => n.key)
                  .map((n) => n.value || `${n.key}=`)
                  .join(" · ")
                  .slice(0, 200)
              : ""),
          selected: leaf ? (previous?.selected ?? true) : false,
        };
        variants.push(variant);
        next.push({ variant, path });
      }
    contexts.set(node.id, next);
  }
  return {
    ...project,
    parameters: parameters.map((n) => ({
      ...n,
      values: [...new Set(n.values)],
    })),
    variants,
  };
}
export function removeParameterBranch(parameters: Parameter[], id: string) {
  const remove = new Set([id]);
  for (const { node } of parameterRows(parameters))
    if (node.parentId && remove.has(node.parentId)) remove.add(node.id);
  return parameters.filter((n) => !remove.has(n.id));
}
export function copyParameterBranch(parameters: Parameter[], id: string) {
  const rows = parameterRows(parameters);
  const branch = new Set([id]);
  for (const { node } of rows)
    if (node.parentId && branch.has(node.parentId)) branch.add(node.id);
  const ids = new Map([...branch].map((id) => [id, uid()]));
  return [
    ...parameters,
    ...parameters
      .filter((n) => branch.has(n.id))
      .map((n) => ({
        ...n,
        id: ids.get(n.id)!,
        parentId:
          n.parentId && ids.has(n.parentId) ? ids.get(n.parentId)! : n.parentId,
        values: [...n.values],
      })),
  ];
}
