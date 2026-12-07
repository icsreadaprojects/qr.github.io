import { useMemo, useRef, useState } from "react";
import { Chip, Input, TextFieldRoot, TextFieldControl } from "ic-kit";
import { Plus, GitBranch, Copy, Trash2, ChevronRight } from "lucide-react";
import { type Parameter, type Project } from "./model";
import {
  createParameter,
  parameterTree,
  parameterRows,
  withParameters,
  removeParameterBranch,
  copyParameterBranch,
} from "./parameters";

type Props = {
  project: Project;
  readOnly: boolean;
  onChange: (project: Project) => void;
};
export default function ParameterEditor({
  project,
  readOnly,
  onChange,
}: Props) {
  const parameters = useMemo(() => parameterTree(project), [project]);
  const rows = useMemo(() => parameterRows(parameters), [parameters]);
  const [deleteId, setDeleteId] = useState("");
  const [focusId, setFocusId] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  function change(next: Parameter[]) {
    try {
      onChange(withParameters(project, next));
      setError("");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  function edit(id: string, patch: Partial<Parameter>) {
    return change(
      parameters.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    );
  }
  function add(parentId: string | null) {
    const next = createParameter(parentId);
    if (change([...parameters, next])) {
      setFocusId(next.id);
      setCollapsed((s) => {
        const copy = new Set(s);
        let current = parentId;
        while (current) {
          copy.delete(current);
          current = parameters.find((n) => n.id === current)?.parentId ?? null;
        }
        return copy;
      });
    }
  }
  const hidden = new Set<string>();
  const visible = rows.filter(({ node }) => {
    if (
      node.parentId &&
      (hidden.has(node.parentId) || collapsed.has(node.parentId))
    ) {
      hidden.add(node.id);
      return false;
    }
    return true;
  });
  return (
    <section
      className="tree-section parameter-editor"
      aria-label="Дерево ключей и значений"
    >
      <div className="section-head">
        <h2>Параметры</h2>
        <button
          className="text-action"
          type="button"
          disabled={readOnly}
          onClick={() => add(rows.at(-1)?.node.id ?? null)}
        >
          <Plus size={17} />
          Добавить ключ
        </button>
      </div>
      {visible.length ? (
        <div className="parameter-scroll">
          {visible.map(({ node, depth }) => {
            const hasChildren = parameters.some((n) => n.parentId === node.id);
            return (
              <div
                className="parameter-node"
                key={node.id}
                style={{
                  marginLeft: depth * 18,
                  width: `calc(100% - ${depth * 18}px)`,
                }}
                role="group"
                aria-label={`Ключ ${node.key || "без названия"}`}
              >
                <div className="parameter-key-row">
                  <button
                    type="button"
                    className={`branch-toggle ${hasChildren ? "" : "invisible"}`}
                    aria-label={
                      collapsed.has(node.id)
                        ? "Развернуть ветку"
                        : "Свернуть ветку"
                    }
                    aria-expanded={!collapsed.has(node.id)}
                    onClick={() =>
                      setCollapsed((s) => {
                        const next = new Set(s);
                        if (next.has(node.id)) next.delete(node.id);
                        else next.add(node.id);
                        return next;
                      })
                    }
                  >
                    <ChevronRight
                      size={16}
                      className={collapsed.has(node.id) ? "" : "expanded"}
                    />
                  </button>
                  <Input
                    className="stable-field parameter-key"
                    fullWidth
                    autoFocus={focusId === node.id}
                    size="sm"
                    aria-label="Ключ параметра"
                    placeholder="Ключ"
                    value={node.key}
                    maxLength={4096}
                    readOnly={readOnly}
                    onChange={(e) => edit(node.id, { key: e.target.value })}
                  />
                  <div className="actions parameter-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Добавить дочерний ключ"
                      title="Добавить дочерний ключ"
                      disabled={readOnly}
                      onClick={() => add(node.id)}
                    >
                      <GitBranch size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Копировать ветку ключей"
                      title="Копировать ветку ключей"
                      disabled={readOnly}
                      onClick={() =>
                        change(copyParameterBranch(parameters, node.id))
                      }
                    >
                      <Copy size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Удалить ветку ключей"
                      title="Удалить ветку ключей"
                      disabled={readOnly}
                      onClick={() => {
                        if (parameters.some((n) => n.parentId === node.id))
                          setDeleteId(node.id);
                        else change(removeParameterBranch(parameters, node.id));
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <ValuesInput
                  values={node.values}
                  readOnly={readOnly}
                  onChange={(values) => edit(node.id, { values })}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <button
          className="empty-parameters"
          type="button"
          disabled={readOnly}
          onClick={() => add(null)}
        >
          <Plus size={19} />
          Добавить ключ
        </button>
      )}
      {error && (
        <p className="parameter-error" role="alert">
          {error}
        </p>
      )}
      {deleteId && (
        <div className="branch-delete-confirm" role="alert">
          <span>Удалить ключ и все дочерние ветки?</span>
          <button
            type="button"
            className="text-action"
            onClick={() => {
              change(removeParameterBranch(parameters, deleteId));
              setDeleteId("");
            }}
          >
            Удалить
          </button>
          <button
            type="button"
            className="text-action"
            onClick={() => setDeleteId("")}
          >
            Отмена
          </button>
        </div>
      )}
    </section>
  );
}

function ValuesInput({
  values,
  readOnly,
  onChange,
}: {
  values: string[];
  readOnly: boolean;
  onChange: (values: string[]) => boolean;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function apply(values: string[]) {
    const ok = onChange(values);
    setError(!ok);
    return ok;
  }
  function commit() {
    if (!draft.trim()) {
      setDraft("");
      setEditing(null);
      return true;
    }
    if (draft.length > 4096) {
      setError(true);
      return false;
    }
    const next =
      editing === null
        ? [...values, draft]
        : values.map((v, i) => (i === editing ? draft : v));
    if (apply([...new Set(next)])) {
      setDraft("");
      setEditing(null);
      return true;
    }
    return false;
  }
  const addAction = readOnly ? undefined : (
    <button
      type="button"
      className="chip-add"
      aria-label="Добавить значение чипом"
      title="Добавить значение"
      disabled={!draft.trim()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        commit();
        input.current?.focus();
      }}
    >
      <Plus size={16} />
    </button>
  );
  return (
    <TextFieldRoot
      className="stable-field values-field"
      fullWidth
      error={error}
    >
      <TextFieldControl
        className="values-input"
        size="sm"
        readOnly={readOnly}
        error={error}
        endAction={addAction}
      >
        <div
          className="values-content"
          onClick={(e) => {
            if (e.target === e.currentTarget) input.current?.focus();
          }}
        >
          {values.map((value, i) => (
            <Chip
              key={value}
              className={`parameter-chip ${editing === i ? "editing" : ""}`}
              size="sm"
              variant="tonal"
              label={value === "" ? "Пустое значение" : value}
              onClose={
                readOnly
                  ? undefined
                  : () => {
                      if (apply(values.filter((_, index) => index !== i))) {
                        setDraft("");
                        setEditing(null);
                      }
                    }
              }
              onClick={
                readOnly
                  ? undefined
                  : () => {
                      setDraft(value);
                      setEditing(i);
                      input.current?.focus();
                    }
              }
              title={value}
            />
          ))}
          {!readOnly && (
            <input
              ref={input}
              className="chip-entry"
              aria-label="Добавить значение"
              aria-invalid={error || undefined}
              placeholder={values.length ? "Ещё значение" : "Значение + Enter"}
              value={draft}
              maxLength={4096}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(false);
              }}
              onBlur={() => {
                if (draft) commit();
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                } else if (e.key === "Escape") {
                  setDraft("");
                  setEditing(null);
                  setError(false);
                } else if (
                  e.key === "Backspace" &&
                  !draft &&
                  editing === null &&
                  values.length
                ) {
                  setEditing(values.length - 1);
                  setDraft(values.at(-1)!);
                }
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (text.includes("\n")) {
                  e.preventDefault();
                  const pasted = text
                    .split(/\r?\n/)
                    .filter((v) => v.trim().length);
                  if (apply([...new Set([...values, ...pasted])])) {
                    setDraft("");
                    setEditing(null);
                  }
                }
              }}
            />
          )}
          {readOnly && !values.length && (
            <span className="chip-empty">Без значений</span>
          )}
        </div>
      </TextFieldControl>
    </TextFieldRoot>
  );
}
