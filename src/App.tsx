import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Input } from "ic-kit";
import {
  QrCode,
  ChartNoAxesCombined,
  FolderOpen,
  Plus,
  Search,
  Download,
  Share2,
  Upload,
  X,
  Copy,
  Trash2,
  ChevronLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Link,
  Check,
} from "lucide-react";
import {
  createProject,
  duplicateProject,
  finalUrl,
  loadProjects,
  parseProject,
  projectFile,
  readShare,
  safeName,
  saveProjects,
  shareUrl,
  validUrl,
  variantName,
  nodePath,
  finalVariants,
  type Project,
} from "./model";
import { createArchive, download, downloadSvg, svgFor } from "./export";
import Analytics from "./Analytics";
import ParameterEditor from "./ParameterEditor";

const initial = (() => {
  let projects: Project[] = [];
  let shared: Project | null = null;
  let error = "";
  let storageFailed = false;
  try {
    projects = loadProjects();
  } catch {
    storageFailed = true;
    error = "Не удалось прочитать сохранённые проекты. Данные не перезаписаны.";
  }
  try {
    shared = readShare(window.location.hash);
  } catch (e) {
    error = (e as Error).message;
  }
  return { projects, shared, error, storageFailed };
})();
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon-btn"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="section-head">
        <h2>{title}</h2>
        <IconButton label="Закрыть" onClick={close}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
function QRPreview({ url }: { url: string }) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setSvg("");
    setError("");
    if (url)
      svgFor(url)
        .then((s) => {
          if (active) setSvg(s);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <div className="qr-stage">
      {svg ? (
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
          width="224"
          height="224"
          alt="Предпросмотр QR-кода"
        />
      ) : (
        <div className="qr-empty">
          <QrCode size={64} strokeWidth={1} />
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
type ModalState =
  | { type: "create" }
  | { type: "share"; url: string }
  | { type: "delete"; project: Project }
  | null;
export default function App() {
  const [projects, setProjects] = useState(initial.projects);
  const [shared, setShared] = useState(initial.shared);
  const [storageReady, setStorageReady] = useState(!initial.storageFailed);
  const [storageError, setStorageError] = useState(
    initial.storageFailed ? initial.error : "",
  );
  const [page, setPage] = useState<"projects" | "stats">("projects");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState(
    initial.storageFailed ? "" : initial.error,
  );
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(true);
  const importRef = useRef<HTMLInputElement>(null);
  const active = shared ?? projects.find((p) => p.id === activeId) ?? null;
  const variants = active ? finalVariants(active) : [];
  const preview =
    variants.find((n) => n.id === previewId) ??
    variants.find((n) => n.selected) ??
    variants[0];
  const selected = variants.filter((n) => n.selected);
  let url = "";
  if (active && validUrl(active.url)) url = finalUrl(active, preview);
  useEffect(() => {
    if (!storageReady) return;
    try {
      saveProjects(projects);
      setStorageError("");
    } catch {
      setStorageError("Не удалось сохранить изменения. Скачайте JSON проекта.");
    }
  }, [projects, storageReady]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function update(patch: Partial<Project>) {
    if (!active || shared) return;
    setProjects((ps) =>
      ps.map((p) =>
        p.id === active.id
          ? { ...p, ...patch, updatedAt: new Date().toISOString() }
          : p,
      ),
    );
  }
  function home() {
    setPage("projects");
    setActiveId(null);
    setShared(null);
    history.replaceState(null, "", location.pathname + location.search);
  }
  function open(p: Project) {
    setPage("projects");
    setShared(null);
    setActiveId(p.id);
    setPreviewId("");
    history.replaceState(null, "", location.pathname + location.search);
  }
  function exportJson(p: Project) {
    download(
      JSON.stringify(projectFile(p), null, 2),
      `${safeName(p.name)}.json`,
      "application/json",
    );
  }
  async function importFile(file?: File) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setToast("Размер JSON не должен превышать 1 МБ.");
      return;
    }
    try {
      const p = duplicateProject(
        parseProject(JSON.parse(await file.text()), true),
      );
      setProjects((ps) => [...ps, p]);
      open(p);
      setToast("Проект импортирован");
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  const filtered = projects.filter((p) =>
    `${p.name} ${p.url}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  const Brand = active || page !== "projects" ? "button" : "div";
  const ProjectsNav = page === "projects" ? "div" : "button";
  const StatisticsNav = page === "stats" ? "div" : "button";
  return (
    <div
      className={`workspace ${menuOpen ? "" : "menu-closed"} ${active ? "with-preview" : ""}`}
    >
      <aside className="navigation" aria-label="Меню">
        <Brand
          className="wordmark"
          aria-label="QR-проекты"
          onClick={Brand === "button" ? home : undefined}
        >
          <span className="brand-mark">
            <QrCode size={23} />
          </span>
          <span>QR-проекты</span>
        </Brand>
        <ProjectsNav
          className={`nav-item ${page === "projects" ? "active" : ""}`}
          aria-label="Проекты"
          aria-current={page === "projects" ? "page" : undefined}
          onClick={ProjectsNav === "button" ? home : undefined}
        >
          <FolderOpen size={19} />
          <span>Проекты</span>
          <span className="count">{projects.length}</span>
        </ProjectsNav>
        <StatisticsNav
          className={`nav-item ${page === "stats" ? "active" : ""}`}
          aria-label="Статистика"
          aria-current={page === "stats" ? "page" : undefined}
          onClick={
            StatisticsNav === "button"
              ? () => {
                  home();
                  setPage("stats");
                }
              : undefined
          }
        >
          <ChartNoAxesCombined size={19} />
          <span>Статистика</span>
        </StatisticsNav>
      </aside>
      <main className="main-column">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-toggle"
            aria-label={menuOpen ? "Скрыть меню" : "Показать меню"}
            title={menuOpen ? "Скрыть меню" : "Показать меню"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? (
              <PanelLeftClose size={20} />
            ) : (
              <PanelLeftOpen size={20} />
            )}
          </button>
          <div className="topbar-title">
            {active ? (
              <>
                <IconButton label="К проектам" onClick={home}>
                  <ChevronLeft size={21} />
                </IconButton>
                <h1>{active.name || "Новый проект"}</h1>
              </>
            ) : (
              <h1>{page === "stats" ? "Статистика" : "Проекты"}</h1>
            )}
          </div>
          <div className="actions">
            {active ? (
              <>
                <IconButton
                  label="Экспорт JSON"
                  onClick={() => exportJson(active)}
                >
                  <Download size={19} />
                </IconButton>
                <IconButton
                  label="Поделиться проектом"
                  onClick={() => {
                    try {
                      setModal({ type: "share", url: shareUrl(active) });
                    } catch (e) {
                      setToast((e as Error).message);
                    }
                  }}
                >
                  <Share2 size={19} />
                </IconButton>
              </>
            ) : (
              <>
                <span className="mobile-page-switch">
                  <IconButton
                    label={page === "stats" ? "Проекты" : "Статистика"}
                    onClick={() => {
                      const next = page === "stats" ? "projects" : "stats";
                      home();
                      setPage(next);
                    }}
                  >
                    {page === "stats" ? (
                      <FolderOpen size={19} />
                    ) : (
                      <ChartNoAxesCombined size={19} />
                    )}
                  </IconButton>
                </span>
                <IconButton
                  label="Импорт проекта из JSON"
                  onClick={() => importRef.current?.click()}
                >
                  <Upload size={19} />
                </IconButton>
                <Button
                  size="sm"
                  startIcon={<Plus size={17} />}
                  onClick={() => setModal({ type: "create" })}
                >
                  Проект
                </Button>
              </>
            )}
          </div>
        </header>
        {storageError && (
          <div className="error-notice" role="alert">
            {storageError}
            <button
              className="text-action"
              onClick={() => {
                setStorageReady(true);
                setStorageError("");
              }}
            >
              Сохранять текущие проекты
            </button>
          </div>
        )}
        {active ? (
          <>
            {shared && (
              <div className="shared-bar">
                Снимок проекта
                <Button
                  size="sm"
                  onClick={() => {
                    const p = duplicateProject(shared);
                    setProjects((ps) => [...ps, p]);
                    open(p);
                  }}
                >
                  Сохранить копию
                </Button>
              </div>
            )}
            <section className="project-settings">
              <Input
                className="stable-field"
                fullWidth
                label="Название"
                value={active.name}
                maxLength={200}
                readOnly={!!shared}
                onChange={(e) => update({ name: e.target.value })}
              />
              <Input
                className="stable-field"
                fullWidth
                label="Ссылка"
                placeholder="https://example.ru"
                value={active.url}
                maxLength={4096}
                readOnly={!!shared}
                onChange={(e) => update({ url: e.target.value })}
                error={!!active.url && !validUrl(active.url)}
                helperText={
                  active.url && !validUrl(active.url)
                    ? "Нужен полный HTTP/HTTPS-адрес"
                    : undefined
                }
              />
            </section>
            <ParameterEditor
              key={active.id}
              project={active}
              readOnly={!!shared}
              onChange={(next) =>
                update({ parameters: next.parameters, variants: next.variants })
              }
            />
            <section className="qr-results" aria-label="Итоговые QR">
              <div className="section-head">
                <h2>
                  Итоговые QR{" "}
                  <span className="result-count">{variants.length}</span>
                </h2>
                <label className="result-selection">
                  {active.variants.length > 0 && (
                    <input
                      type="checkbox"
                      aria-label="Выбрать все итоговые QR"
                      checked={variants.every((n) => n.selected)}
                      disabled={!!shared}
                      onChange={(e) => {
                        const ids = new Set(variants.map((n) => n.id));
                        update({
                          variants: active.variants.map((n) => ({
                            ...n,
                            selected: ids.has(n.id) ? e.target.checked : false,
                          })),
                        });
                      }}
                    />
                  )}
                  {selected.length} выбрано
                </label>
              </div>
              {active.variants.length > 0 && (
                <div className="result-list">
                  {variants.map((v) => (
                    <div
                      key={v.id}
                      className={`result-row ${preview?.id === v.id ? "previewing" : ""}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Выбрать QR ${variantName(v)}`}
                        checked={v.selected}
                        disabled={!!shared}
                        onChange={(e) =>
                          update({
                            variants: active.variants.map((n) =>
                              n.id === v.id
                                ? { ...n, selected: e.target.checked }
                                : n,
                            ),
                          })
                        }
                      />
                      <input
                        className="result-name"
                        aria-label="Название QR"
                        value={v.name || variantName(v)}
                        readOnly={!!shared}
                        maxLength={200}
                        onFocus={() => setPreviewId(v.id)}
                        onChange={(e) =>
                          update({
                            variants: active.variants.map((n) =>
                              n.id === v.id
                                ? { ...n, name: e.target.value }
                                : n,
                            ),
                          })
                        }
                      />
                      <IconButton
                        label="Предпросмотр QR"
                        onClick={() => setPreviewId(v.id)}
                      >
                        <QrCode size={17} />
                      </IconButton>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <div className="export-bar">
              <span>{selected.length} QR</span>
              <Button
                disabled={busy || !validUrl(active.url) || !selected.length}
                startIcon={<Download size={17} />}
                onClick={() =>
                  run(async () => {
                    if (selected.length === 1)
                      await downloadSvg(
                        finalUrl(active, selected[0]),
                        selected[0].name || active.name,
                      );
                    else
                      download(
                        await createArchive(active, selected),
                        `${safeName(active.name)}.zip`,
                      );
                  })
                }
              >
                {busy
                  ? "Подготовка…"
                  : selected.length > 1
                    ? "Скачать ZIP + Excel"
                    : "Скачать SVG"}
              </Button>
            </div>
          </>
        ) : page === "stats" ? (
          <Analytics projects={projects} />
        ) : (
          <>
            <div className="projects-toolbar">
              <Input
                className="stable-field"
                fullWidth
                size="md"
                aria-label="Поиск проектов"
                placeholder="Поиск"
                startIcon={<Search size={18} />}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="project-list">
              {filtered.map((p) => (
                <article className="project-row" key={p.id}>
                  <button className="project-open" onClick={() => open(p)}>
                    <span className="project-icon">
                      <FolderOpen size={22} />
                    </span>
                    <span>
                      <strong>{p.name || "Новый проект"}</strong>
                      <span className="project-meta">
                        {p.url
                          ? (() => {
                              try {
                                return new URL(p.url).hostname;
                              } catch {
                                return p.url;
                              }
                            })()
                          : "Без ссылки"}
                        <span>·</span>
                        {finalVariants(p).length} QR
                      </span>
                    </span>
                  </button>
                  <div className="actions">
                    <IconButton
                      label={`Дублировать ${p.name}`}
                      onClick={() => {
                        const copy = duplicateProject(p);
                        setProjects((ps) => [...ps, copy]);
                        open(copy);
                      }}
                    >
                      <Copy size={17} />
                    </IconButton>
                    <IconButton
                      label={`Удалить ${p.name}`}
                      onClick={() => setModal({ type: "delete", project: p })}
                    >
                      <Trash2 size={17} />
                    </IconButton>
                  </div>
                </article>
              ))}
              {!filtered.length && (
                <div className="empty-projects">
                  <QrCode size={36} strokeWidth={1.3} />
                  <p>{query ? "Ничего не найдено" : "Нет проектов"}</p>
                  {!query && (
                    <Button
                      startIcon={<Plus size={17} />}
                      onClick={() => setModal({ type: "create" })}
                    >
                      Создать проект
                    </Button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </main>
      {active && (
        <aside className="preview-column" aria-label="Предпросмотр">
          <div className="preview-sticky">
            <div className="section-head">
              <h2>QR-код</h2>
            </div>
            <QRPreview url={url} />
            <p className="preview-name">
              {preview?.name ||
                (preview?.key ? variantName(preview) : active.name)}
            </p>
            {preview && preview.id !== "base" && (
              <div className="inherited-tags">
                {nodePath(active, preview)
                  .filter((n) => n.key)
                  .map((n) => (
                    <span key={n.id}>
                      {n.key}
                      <b>=</b>
                      {n.value}
                    </span>
                  ))}
              </div>
            )}
            <div className="url-preview">{url || "Добавьте ссылку"}</div>
            <div className="preview-actions">
              <Button
                size="sm"
                disabled={busy || !url}
                startIcon={<Download size={16} />}
                onClick={() =>
                  run(() => downloadSvg(url, preview?.name || active.name))
                }
              >
                Скачать SVG
              </Button>
              <IconButton
                label="Копировать ссылку"
                disabled={!url}
                onClick={() =>
                  run(async () => {
                    await navigator.clipboard.writeText(url);
                    setToast("Ссылка скопирована");
                  })
                }
              >
                <Link size={19} />
              </IconButton>
            </div>
          </div>
        </aside>
      )}
      <div className="file-input">
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          aria-label="Файл проекта"
          hidden
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <IconButton label="Закрыть уведомление" onClick={() => setToast("")}>
            <X size={16} />
          </IconButton>
        </div>
      )}
      {modal && (
        <Modal
          title={
            modal.type === "create"
              ? "Новый проект"
              : modal.type === "share"
                ? "Поделиться"
                : "Удалить проект?"
          }
          close={() => setModal(null)}
        >
          {modal.type === "create" ? (
            <CreateForm
              onSave={(p) => {
                setProjects((ps) => [...ps, p]);
                open(p);
                setModal(null);
              }}
            />
          ) : modal.type === "share" ? (
            <>
              <Input
                className="stable-field"
                fullWidth
                readOnly
                aria-label="Ссылка на проект"
                value={modal.url}
              />
              <div className="modal-actions">
                <Button
                  onClick={() =>
                    run(async () => {
                      await navigator.clipboard.writeText(modal.url);
                      setToast("Ссылка скопирована");
                      setModal(null);
                    })
                  }
                >
                  Копировать ссылку
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">{modal.project.name}</p>
              <div className="modal-actions">
                <Button variant="outlined" onClick={() => setModal(null)}>
                  Отмена
                </Button>
                <Button
                  onClick={() => {
                    if (modal.type === "delete")
                      setProjects((ps) =>
                        ps.filter((p) => p.id !== modal.project.id),
                      );
                    setModal(null);
                  }}
                >
                  Удалить
                </Button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
function CreateForm({ onSave }: { onSave: (p: Project) => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (validUrl(url))
          onSave(createProject(name.trim() || new URL(url).hostname, url));
      }}
    >
      <div className="form-stack">
        <Input
          className="stable-field"
          autoFocus
          fullWidth
          label="Ссылка"
          placeholder="https://example.ru"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={4096}
          error={tried && !validUrl(url)}
          helperText={
            tried && !validUrl(url)
              ? "Нужен полный HTTP/HTTPS-адрес"
              : undefined
          }
        />
        <Input
          className="stable-field"
          fullWidth
          label="Название"
          placeholder="Необязательно"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
        />
      </div>
      <div className="modal-actions">
        <Button type="submit">Создать QR</Button>
      </div>
    </form>
  );
}
