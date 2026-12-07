import LZString from "lz-string";
export const STORAGE_KEY = "ic-qr-projects-v1";
export type Variant = {
  id: string;
  parentId: string | null;
  key: string;
  value: string;
  name: string;
  selected: boolean;
};
export type Parameter = {
  id: string;
  parentId: string | null;
  key: string;
  values: string[];
};
export type Project = {
  id: string;
  name: string;
  url: string;
  variants: Variant[];
  parameters?: Parameter[];
  createdAt: string;
  updatedAt: string;
};
export type ProjectFile = { version: 2; project: Project };
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export function validUrl(value: string) {
  try {
    const u = new URL(value);
    return (
      ["http:", "https:"].includes(u.protocol) &&
      !!u.hostname &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
export function createNode(parentId: string | null = null): Variant {
  return { id: uid(), parentId, key: "", value: "", name: "", selected: true };
}
export function nodePath(p: Project, v: Variant): Variant[] {
  const nodes = new Map(p.variants.map((n) => [n.id, n]));
  const path: Variant[] = [];
  const seen = new Set<string>();
  let current: Variant | undefined = v;
  while (current) {
    if (seen.has(current.id))
      throw new Error("В дереве параметров обнаружен цикл.");
    seen.add(current.id);
    path.push(current);
    if (current.parentId === null) break;
    current = nodes.get(current.parentId);
    if (!current) throw new Error("Родитель параметра не найден.");
  }
  return path.reverse();
}
export function finalUrl(p: Project, v?: Variant) {
  if (!validUrl(p.url))
    throw new Error("Введите полный HTTP/HTTPS-адрес без логина и пароля.");
  const url = new URL(p.url);
  for (const n of v ? nodePath(p, v) : [])
    if (n.key !== "") url.searchParams.set(n.key, n.value);
  return url.toString();
}
export function variantName(v: Variant) {
  return v.name || (v.key ? `${v.key}=${v.value}` : "Без параметров");
}
export function qrVariants(p: Project): Variant[] {
  return p.variants.length
    ? p.variants
    : [{ ...createNode(), id: "base", name: p.name }];
}
// Only terminal nodes are final variations; selection never changes this set.
export function finalVariants(p: Project): Variant[] {
  const parents = new Set(p.variants.map((node) => node.parentId));
  return qrVariants(p).filter((node) => !parents.has(node.id));
}
export function selectFinalVariants(p: Project): Variant[] {
  const leaves = new Set(finalVariants(p).map((node) => node.id));
  return p.variants.map((node) => ({ ...node, selected: leaves.has(node.id) }));
}
export function treeRows(p: Project) {
  const children = new Map<string | null, Variant[]>();
  for (const n of p.variants)
    children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  const stack = (children.get(null) ?? [])
    .map((node) => ({ node, depth: 0 }))
    .reverse();
  const rows: { node: Variant; depth: number }[] = [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    stack.push(
      ...(children.get(row.node.id) ?? [])
        .map((node) => ({ node, depth: row.depth + 1 }))
        .reverse(),
    );
  }
  return rows;
}
export function removeBranch(p: Project, id: string) {
  const removed = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of p.variants)
      if (n.parentId && removed.has(n.parentId) && !removed.has(n.id)) {
        removed.add(n.id);
        changed = true;
      }
  }
  return p.variants.filter((n) => !removed.has(n.id));
}
export function createProject(name = "Новый проект", url = ""): Project {
  const now = new Date().toISOString();
  return { id: uid(), name, url, variants: [], createdAt: now, updatedAt: now };
}
export function demoProject() {
  const p = createProject("Городские маршруты", "https://www.mos.ru/");
  const source = {
    ...createNode(),
    key: "utm_source",
    value: "city",
    selected: false,
  };
  const medium = {
    ...createNode(source.id),
    key: "utm_medium",
    value: "qr",
    selected: false,
  };
  p.variants = [
    source,
    medium,
    ...["Парк Горького", "ВДНХ", "Сокольники"].map((value) => ({
      ...createNode(medium.id),
      key: "location",
      value,
      name: value,
    })),
  ];
  return p;
}
export function safeName(s: string) {
  return (
    s
      .normalize("NFKC")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/[. ]+$/g, "")
      .trim()
      .slice(0, 90) || "qr"
  );
}
export function fileNames(vs: Variant[]) {
  return vs.map(
    (v, i) =>
      `${String(i + 1).padStart(3, "0")}_${safeName(variantName(v))}.svg`,
  );
}
function isString(v: unknown, max = 4096): v is string {
  return typeof v === "string" && v.length <= max;
}
function invalid(): never {
  throw new Error("Неподдерживаемый или повреждённый проект.");
}
export function parseProject(value: unknown, allowDraft = false): Project {
  if (!value || typeof value !== "object") return invalid();
  const file = value as { version?: number; project?: Record<string, unknown> };
  const p = file.project;
  if (
    ![1, 2].includes(file.version ?? 0) ||
    !p ||
    !isString(p.id, 100) ||
    !isString(p.name, 200) ||
    (!allowDraft && !p.name.trim()) ||
    !isString(p.url, 4096) ||
    (!allowDraft && p.url !== "" && !validUrl(p.url)) ||
    !Array.isArray(p.variants) ||
    !isString(p.createdAt, 100) ||
    !isString(p.updatedAt, 100)
  )
    return invalid();
  const project: Project = {
    id: p.id,
    name: p.name,
    url: p.url,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    variants: [],
  };
  const seen = new Set<string>();
  if (file.version === 1) {
    if (
      ![p.source, p.medium, p.campaign].every((v) => isString(v, 200)) ||
      p.variants.length > 500
    )
      return invalid();
    let parentId: string | null = null;
    for (const [key, val] of [
      ["utm_source", p.source],
      ["utm_medium", p.medium],
      ["utm_campaign", p.campaign],
    ]) {
      if (typeof val === "string" && val.trim()) {
        const n: Variant = {
          ...createNode(parentId),
          key: key as string,
          value: val.trim(),
          selected: false,
        };
        project.variants.push(n);
        parentId = n.id;
      }
    }
    for (const v of p.variants) {
      if (
        !v ||
        !isString(v.id, 100) ||
        seen.has(v.id) ||
        !isString(v.name, 200) ||
        ![v.location, v.creative, v.placement].every((s) => isString(s, 200)) ||
        typeof v.selected !== "boolean"
      )
        return invalid();
      seen.add(v.id);
      let branchParent = parentId;
      if (v.location.trim()) {
        const n: Variant = {
          ...createNode(branchParent),
          key: "utm_term",
          value: v.location.trim(),
          selected: false,
        };
        project.variants.push(n);
        branchParent = n.id;
      }
      project.variants.push({
        id: v.id,
        parentId: branchParent,
        key: "utm_content",
        value: [
          v.creative && `creative:${v.creative}`,
          v.placement && `placement:${v.placement}`,
        ]
          .filter(Boolean)
          .join("|")
          .trim(),
        name: v.name,
        selected: v.selected,
      });
      // Empty legacy content must not replace an existing query parameter.
      if (!project.variants.at(-1)!.value) project.variants.at(-1)!.key = "";
    }
    // Legacy projects without variants still have one downloadable QR.
    if (!p.variants.length && project.variants.length)
      project.variants.at(-1)!.selected = true;
  } else {
    // No depth limit: the flat parent references avoid recursive JSON nesting.
    for (const n of p.variants) {
      if (
        !n ||
        !isString(n.id, 100) ||
        seen.has(n.id) ||
        !(n.parentId === null || isString(n.parentId, 100)) ||
        !isString(n.key) ||
        !isString(n.value) ||
        !isString(n.name, 200) ||
        typeof n.selected !== "boolean"
      )
        return invalid();
      seen.add(n.id);
      project.variants.push({
        id: n.id,
        parentId: n.parentId,
        key: n.key,
        value: n.value,
        name: n.name,
        selected: n.selected,
      });
    }
  }
  if (p.parameters !== undefined) {
    if (!Array.isArray(p.parameters)) return invalid();
    const ids = new Set<string>();
    project.parameters = p.parameters.map((n) => {
      if (
        !n ||
        !isString(n.id, 100) ||
        ids.has(n.id) ||
        !(n.parentId === null || isString(n.parentId, 100)) ||
        !isString(n.key) ||
        !Array.isArray(n.values) ||
        !n.values.every((v: unknown) => isString(v)) ||
        new Set(n.values).size !== n.values.length
      )
        return invalid();
      ids.add(n.id);
      return {
        id: n.id,
        parentId: n.parentId,
        key: n.key,
        values: [...n.values],
      };
    });
    const parents = new Map(project.parameters.map((n) => [n.id, n.parentId]));
    for (const n of project.parameters) {
      const path = new Set<string>();
      let id: string | null = n.id;
      while (id !== null) {
        if (path.has(id) || !parents.has(id)) return invalid();
        path.add(id);
        id = parents.get(id)!;
      }
    }
  }
  for (const n of project.variants) nodePath(project, n);
  return project;
}
export function projectFile(p: Project): ProjectFile {
  return { version: 2, project: p };
}
export function shareUrl(p: Project, base = window.location.href) {
  const url = new URL(base);
  url.hash = `project=${LZString.compressToEncodedURIComponent(JSON.stringify(projectFile(p)))}`;
  if (url.toString().length > 8000)
    throw new Error("Проект слишком большой для ссылки. Скачайте JSON.");
  return url.toString();
}
export function readShare(hash: string): Project | null {
  if (!hash.startsWith("#project=")) return null;
  if (hash.length > 8000)
    throw new Error("Ссылка слишком длинная. Импортируйте JSON проекта.");
  try {
    const data = LZString.decompressFromEncodedURIComponent(hash.slice(9));
    if (!data || data.length > 1_000_000) throw new Error();
    return parseProject(JSON.parse(data), true);
  } catch {
    throw new Error("Ссылка на проект повреждена.");
  }
}
export function loadProjects(): Project[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Не удалось прочитать проекты.");
  return parsed.map((project) =>
    parseProject(
      {
        version:
          project.variants?.some(
            (n: Record<string, unknown>) => "parentId" in n,
          ) || !("source" in project)
            ? 2
            : 1,
        project,
      },
      true,
    ),
  );
}
export function saveProjects(projects: Project[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}
export function duplicateProject(p: Project): Project {
  const now = new Date().toISOString();
  const ids = new Map(p.variants.map((n) => [n.id, uid()]));
  const parameterIds = new Map(p.parameters?.map((n) => [n.id, uid()]) ?? []);
  return {
    ...p,
    id: uid(),
    name: `${p.name.slice(0, 185)} — копия`,
    variants: p.variants.map((n) => ({
      ...n,
      id: ids.get(n.id)!,
      parentId: n.parentId === null ? null : ids.get(n.parentId)!,
    })),
    ...(p.parameters
      ? {
          parameters: p.parameters.map((n) => ({
            ...n,
            id: parameterIds.get(n.id)!,
            parentId:
              n.parentId === null ? null : parameterIds.get(n.parentId)!,
            values: [...n.values],
          })),
        }
      : {}),
    createdAt: now,
    updatedAt: now,
  };
}
