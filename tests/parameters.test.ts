import { describe, it, expect } from "vitest";
import {
  createProject,
  createNode,
  demoProject,
  finalVariants,
  finalUrl,
  parseProject,
  projectFile,
  duplicateProject,
  nodePath,
  type Parameter,
} from "../src/model";
import {
  createParameter,
  parameterTree,
  withParameters,
  copyParameterBranch,
  removeParameterBranch,
} from "../src/parameters";
const destinations = (p: ReturnType<typeof createProject>) =>
  finalVariants(p)
    .map((v) => finalUrl(p, v))
    .sort();
describe("keys and value chips", () => {
  it("creates combinations, preserves exact values and overrides repeated keys along a path", () => {
    const p = createProject("Test", "https://example.org/?keep=yes#anchor");
    const city = {
      ...createParameter(),
      key: "Город & ключ",
      values: ["Москва", "СПб"],
    };
    const format = {
      ...createParameter(city.id),
      key: "format",
      values: ["Афиша", "Карта"],
    };
    let next = withParameters(p, [city, format]);
    expect(finalVariants(next)).toHaveLength(4);
    expect(finalVariants(next).every((v) => v.selected)).toBe(true);
    expect(
      next.variants
        .filter((v) => v.parentId === null)
        .every((v) => !v.selected),
    ).toBe(true);
    expect(
      new Set(
        finalVariants(next).map((v) =>
          new URL(finalUrl(next, v)).searchParams.get(city.key),
        ),
      ),
    ).toEqual(new Set(city.values));
    const override = {
      ...createParameter(format.id),
      key: "format",
      values: ["  точное, значение  ", ""],
    };
    next = withParameters(next, [city, format, override]);
    expect(finalVariants(next)).toHaveLength(8);
    expect(new URL(finalUrl(next, finalVariants(next)[0])).hash).toBe(
      "#anchor",
    );
    expect(
      new URL(finalUrl(next, finalVariants(next)[0])).searchParams.get(
        "format",
      ),
    ).toBe("  точное, значение  ");
  });
  it("factors old matrices without adding combinations or changing existing names, ids and selection", () => {
    const p = createProject("Legacy", "https://example.org");
    const root = {
      ...createNode(),
      key: "source",
      value: "city",
      selected: false,
    };
    p.variants = [root];
    for (const city of ["Москва", "СПб"])
      for (const format of ["Афиша", "Карта"]) {
        const c = {
          ...createNode(root.id),
          key: "city",
          value: city,
          selected: false,
        };
        p.variants.push(c, {
          ...createNode(c.id),
          key: "format",
          value: format,
          name: `${city}/${format}`,
          selected: format === "Карта",
        });
      }
    const tree = parameterTree(p);
    expect(tree).toHaveLength(3);
    expect(tree.find((n) => n.key === "city")?.values).toEqual([
      "Москва",
      "СПб",
    ]);
    expect(tree.find((n) => n.key === "format")?.values).toEqual([
      "Афиша",
      "Карта",
    ]);
    const next = withParameters(p, tree);
    expect(destinations(next)).toEqual(destinations(p));
    expect(
      finalVariants(next)
        .map((v) => ({ id: v.id, name: v.name, selected: v.selected }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual(
      finalVariants(p)
        .map((v) => ({ id: v.id, name: v.name, selected: v.selected }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  });
  it("keeps correlated legacy branches separate and retains duplicate QR destinations", () => {
    const p = createProject("Correlated", "https://example.org");
    for (const [city, format] of [
      ["Москва", "Афиша"],
      ["СПб", "Карта"],
    ]) {
      const c = { ...createNode(), key: "city", value: city };
      p.variants.push(c, { ...createNode(c.id), key: "format", value: format });
    }
    const tree = parameterTree(p);
    expect(tree.filter((n) => n.key === "city")).toHaveLength(2);
    expect(destinations(withParameters(p, tree))).toEqual(destinations(p));
    const v = { ...createNode(), key: "same", value: "url", name: "A" };
    p.variants = [v, { ...v, id: "other", name: "B" }];
    expect(finalVariants(withParameters(p, parameterTree(p)))).toHaveLength(2);
  });
  it("preserves definitions and chips through JSON, copying and branch operations", () => {
    const p = demoProject();
    const next = withParameters(p, parameterTree(p));
    expect(parseProject(JSON.parse(JSON.stringify(projectFile(next))))).toEqual(
      next,
    );
    const clone = duplicateProject(next);
    expect(destinations(clone)).toEqual(destinations(next));
    expect(
      clone.parameters?.every(
        (n) => !next.parameters?.some((old) => old.id === n.id),
      ),
    ).toBe(true);
    clone.parameters![0].values.push("copy");
    expect(next.parameters![0].values).not.toContain("copy");
    const tree = next.parameters!;
    const copy = copyParameterBranch(
      tree,
      tree.find((n) => n.parentId === null)!.id,
    );
    expect(copy).toHaveLength(tree.length * 2);
    expect(removeParameterBranch(copy, copy[0].id)).toHaveLength(tree.length);
  });
  it("keeps unaffected combinations stable when values are added or removed", () => {
    const p = createProject("Stable", "https://example.org");
    const a = { ...createParameter(), key: "city", values: ["A", "B"] };
    const b = { ...createParameter(a.id), key: "kind", values: ["X"] };
    let next = withParameters(p, [a, b]);
    const original = finalVariants(next).map((v) => v.id);
    next = withParameters(next, [{ ...a, values: ["A", "B", "C"] }, b]);
    expect(
      finalVariants(next)
        .slice(0, 2)
        .map((v) => v.id),
    ).toEqual(original);
    next = withParameters(next, [{ ...a, values: ["B", "C"] }, b]);
    expect(finalVariants(next)[0].id).toBe(original[1]);
  });
  it("supports empty drafts and deep trees while bounding combinatorial growth", () => {
    let p = createProject("Deep", "https://example.org");
    const draft = createParameter();
    p = withParameters(p, [draft]);
    expect(finalUrl(p, finalVariants(p)[0])).toBe("https://example.org/");
    const parameters: Parameter[] = [];
    let parentId: string | null = null;
    for (let i = 0; i < 120; i++) {
      const n = {
        ...createParameter(parentId),
        key: `key${i}`,
        values: [String(i)],
      };
      parameters.push(n);
      parentId = n.id;
    }
    p = withParameters(p, parameters);
    expect(nodePath(p, finalVariants(p)[0])).toHaveLength(120);
    const large = {
      ...createParameter(),
      values: Array.from({ length: 100 }, (_, i) => String(i)),
    };
    const largeChild = { ...createParameter(large.id), values: large.values };
    expect(() => withParameters(p, [large, largeChild])).toThrow("5000");
  });
  it("factors deep legacy trees without recursively expanding structural signatures", () => {
    const p = createProject("Legacy deep", "https://example.org");
    let parentId: string | null = null;
    for (let i = 0; i < 120; i++) {
      const node = {
        ...createNode(parentId),
        key: `deep${i}`,
        value: String(i),
      };
      p.variants.push(node);
      parentId = node.id;
    }
    const parameters = parameterTree(p);
    expect(parameters).toHaveLength(120);
    expect(destinations(withParameters(p, parameters))).toEqual(
      destinations(p),
    );
  });
  it("rejects malformed authored trees on import", () => {
    const p = createProject("Bad", "https://example.org");
    const n = { ...createParameter(), values: ["one", "one"] };
    expect(() =>
      parseProject(projectFile({ ...p, parameters: [n] })),
    ).toThrow();
    n.values = ["one"];
    n.parentId = n.id;
    expect(() =>
      parseProject(projectFile({ ...p, parameters: [n] })),
    ).toThrow();
  });
});
