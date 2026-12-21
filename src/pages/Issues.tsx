import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Note } from "../models/Notes";
import type { LlmMemo } from "../models/LlmMemo";
import type { ConceptView } from "../models/ConceptView";

type TaskStatus = "todo" | "in_progress" | "blocked" | "done";
type ComponentType = "note" | "llm_memo" | "concept";

type Task = {
  id: number;
  title: string;
  detail: string;
  status: TaskStatus;
  priority: number;
  due_at: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

type TaskComponent = {
  id: number;
  task_id: number;
  component_type: ComponentType;
  component_id: number;
  added_at: string;
};

type ComponentOption = {
  id: number;
  type: ComponentType;
  title: string;
  description: string;
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "未着手",
  in_progress: "対応中",
  blocked: "保留",
  done: "完了",
};

const STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "border-slate-300 bg-slate-100 text-slate-700",
  in_progress: "border-blue-200 bg-blue-50 text-blue-700",
  blocked: "border-amber-200 bg-amber-50 text-amber-800",
  done: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const COMPONENT_LABELS: Record<ComponentType, string> = {
  note: "メモ",
  llm_memo: "LLMメモ",
  concept: "Concept",
};

function toDateInputValue(value: string | null) {
  if (!value) return "";
  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime())
    ? value.slice(0, 10)
    : parsedDate.toISOString().slice(0, 10);
}

export default function Issues() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [llmMemos, setLlmMemos] = useState<LlmMemo[]>([]);
  const [concepts, setConcepts] = useState<ConceptView[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [components, setComponents] = useState<TaskComponent[]>([]);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState(3);
  const [dueAt, setDueAt] = useState("");
  const [componentType, setComponentType] = useState<ComponentType>("note");
  const [componentId, setComponentId] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | TaskStatus>("all");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    const result = await invoke<Task[]>("list_tasks");
    setTasks(result);
    return result;
  }, []);

  const loadComponents = useCallback(async (taskId: number) => {
    const result = await invoke<TaskComponent[]>("list_task_components", { taskId });
    setComponents(result);
  }, []);

  const loadPageData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskRows, noteRows, memoRows, conceptRows] = await Promise.all([
        loadTasks(),
        invoke<Note[]>("list_notes"),
        invoke<LlmMemo[]>("list_llm_memo"),
        invoke<ConceptView[]>("list_concepts"),
      ]);
      setNotes(noteRows);
      setLlmMemos(memoRows);
      setConcepts(conceptRows);
      if (selectedTaskId != null && !taskRows.some((task) => task.id === selectedTaskId)) {
        clearSelection();
      }
    } catch (loadError) {
      console.error("Failed to load issue data", loadError);
      setError(`イシュー情報を読み込めませんでした: ${String(loadError)}`);
    } finally {
      setLoading(false);
    }
  }, [loadTasks, selectedTaskId]);

  useEffect(() => {
    void loadPageData();
  }, [loadPageData]);

  const componentOptions = useMemo<ComponentOption[]>(() => {
    const uniqueConcepts = new Map<number, ConceptView>();
    for (const concept of concepts) uniqueConcepts.set(concept.id, concept);

    return [
      ...notes.map((note) => ({
        id: note.id,
        type: "note" as const,
        title: note.title || "(無題のメモ)",
        description: note.content,
      })),
      ...llmMemos.map((memo) => ({
        id: memo.id,
        type: "llm_memo" as const,
        title: memo.title || "(無題のLLMメモ)",
        description: memo.content,
      })),
      ...Array.from(uniqueConcepts.values()).map((concept) => ({
        id: concept.id,
        type: "concept" as const,
        title: concept.name,
        description: concept.description ?? "",
      })),
    ];
  }, [concepts, llmMemos, notes]);

  const availableComponents = useMemo(
    () => componentOptions.filter((option) => option.type === componentType),
    [componentOptions, componentType],
  );

  const selectedComponents = useMemo(
    () =>
      components.map((component) => ({
        ...component,
        option: componentOptions.find(
          (item) =>
            item.type === component.component_type && item.id === component.component_id,
        ),
      })),
    [componentOptions, components],
  );

  const filteredTasks = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase();
    return tasks.filter((task) => {
      const matchesStatus = filterStatus === "all" || task.status === filterStatus;
      const matchesQuery =
        !query ||
        task.title.toLocaleLowerCase().includes(query) ||
        task.detail.toLocaleLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });
  }, [filterStatus, searchText, tasks]);

  function clearSelection() {
    setSelectedTaskId(null);
    setComponents([]);
    setTitle("");
    setDetail("");
    setStatus("todo");
    setPriority(3);
    setDueAt("");
  }

  async function selectTask(task: Task) {
    setSelectedTaskId(task.id);
    setTitle(task.title);
    setDetail(task.detail);
    setStatus(task.status);
    setPriority(task.priority);
    setDueAt(toDateInputValue(task.due_at));
    setError(null);
    try {
      await loadComponents(task.id);
    } catch (loadError) {
      console.error("Failed to load issue components", loadError);
      setComponents([]);
      setError(`関連する構成要素を読み込めませんでした: ${String(loadError)}`);
    }
  }

  async function saveTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError("タイトルを入力してください。");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const dueAtValue = dueAt || null;
      if (selectedTaskId == null) {
        const newTaskId = await invoke<number>("create_task", {
          title: title.trim(),
          detail,
          priority,
          dueAt: dueAtValue,
        });
        await loadTasks();
        const createdTask: Task = {
          id: newTaskId,
          title: title.trim(),
          detail,
          status: "todo",
          priority,
          due_at: dueAtValue,
          created_at: "",
          updated_at: "",
          completed_at: null,
        };
        await selectTask(createdTask);
      } else {
        await invoke("update_task", {
          id: selectedTaskId,
          title: title.trim(),
          detail,
          status,
          priority,
          dueAt: dueAtValue,
        });
        await loadTasks();
      }
    } catch (saveError) {
      console.error("Failed to save issue", saveError);
      setError(`イシューを保存できませんでした: ${String(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function deleteTask() {
    if (selectedTaskId == null) return;
    if (!window.confirm("このイシューを削除しますか？関連付けも解除されます。")) return;

    setSaving(true);
    setError(null);
    try {
      await invoke("delete_task", { id: selectedTaskId });
      clearSelection();
      await loadTasks();
    } catch (deleteError) {
      console.error("Failed to delete issue", deleteError);
      setError(`イシューを削除できませんでした: ${String(deleteError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function addComponent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedTaskId == null || !componentId) return;
    setError(null);
    try {
      await invoke("add_task_component", {
        taskId: selectedTaskId,
        componentType,
        componentId: Number(componentId),
      });
      setComponentId("");
      await loadComponents(selectedTaskId);
    } catch (addError) {
      console.error("Failed to add issue component", addError);
      setError(`構成要素を追加できませんでした: ${String(addError)}`);
    }
  }

  async function removeComponent(component: TaskComponent) {
    setError(null);
    try {
      await invoke("remove_task_component", {
        taskId: component.task_id,
        componentType: component.component_type,
        componentId: component.component_id,
      });
      await loadComponents(component.task_id);
    } catch (removeError) {
      console.error("Failed to remove issue component", removeError);
      setError(`構成要素を解除できませんでした: ${String(removeError)}`);
    }
  }

  return (
    <section className="mx-auto max-w-7xl p-4 text-slate-800">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-600">Taskflow</p>
          <h1 className="text-3xl font-bold">イシュー</h1>
          <p className="mt-1 text-sm text-slate-500">
            課題の進捗を管理し、メモやConceptを根拠として関連付けます。
          </p>
        </div>
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-2 text-sm hover:bg-white"
          onClick={() => void loadPageData()}
          disabled={loading}
        >
          再読み込み
        </button>
      </header>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">課題一覧</h2>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
              {filteredTasks.length} 件
            </span>
          </div>
          <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <input
              aria-label="イシューを検索"
              className="min-w-0 rounded border border-slate-300 px-3 py-2 text-sm"
              placeholder="タイトル・詳細で検索"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <select
              aria-label="状態で絞り込み"
              className="rounded border border-slate-300 bg-white mb-2. px-3 py-2 text-sm"
              value={filterStatus}
              onChange={(event) => setFilterStatus(event.target.value as "all" | TaskStatus)}
            >
              <option value="all">すべての状態</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <p className="p-4 text-sm text-slate-500">読み込み中...</p>
          ) : filteredTasks.length === 0 ? (
            <p className="rounded bg-slate-50 p-4 text-sm text-slate-500">
              {tasks.length === 0 ? "イシューはまだありません。" : "条件に一致するイシューはありません。"}
            </p>
          ) : (
            <ul className="max-h-[65vh] space-y-2 overflow-auto pr-1">
              {filteredTasks.map((task) => (
                <li key={task.id} className="mb-2">
                  <button
                    type="button"
                    className={`w-full rounded-lg border p-3 text-left transition hover:border-blue-300 hover:bg-blue-50 ${
                      selectedTaskId === task.id ? "border-blue-500 bg-blue-50" : "border-slate-200"
                    }`}
                    onClick={() => void selectTask(task)}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-medium">{task.title}</span>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLES[task.status]}`}>
                        {STATUS_LABELS[task.status]}
                      </span>
                    </span>
                    <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>優先度 {task.priority}</span>
                      {task.due_at && <span>期限 {toDateInputValue(task.due_at)}</span>}
                    </span>
                    {task.detail && (
                      <span className="mt-2 block line-clamp-2 text-sm text-slate-600">
                        {task.detail}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-5">
          <form onSubmit={(event) => void saveTask(event)} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {selectedTaskId == null ? "イシューを作成" : `イシュー #${selectedTaskId}`}
              </h2>
              {selectedTaskId != null && (
                <button
                  type="button"
                  className="text-sm text-blue-700 underline"
                  onClick={clearSelection}
                >
                  新規作成に切り替え
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
                タイトル
                <input
                  required
                  maxLength={300}
                  className="rounded border border-slate-300 px-3 py-2 font-normal"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
                詳細
                <textarea
                  rows={5}
                  className="resize-y rounded border border-slate-300 px-3 py-2 font-normal"
                  value={detail}
                  onChange={(event) => setDetail(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                状態
                <select
                  className="rounded border border-slate-300 bg-white px-3 py-2 font-normal"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as TaskStatus)}
                >
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                優先度
                <select
                  className="rounded border border-slate-300 bg-white px-3 py-2 font-normal"
                  value={priority}
                  onChange={(event) => setPriority(Number(event.target.value))}
                >
                  <option value={1}>最高</option>
                  <option value={2}>高</option>
                  <option value={3}>通常</option>
                  <option value={4}>低</option>
                  <option value={5}>最低</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                期限
                <input
                  type="date"
                  className="rounded border border-slate-300 px-3 py-2 font-normal"
                  value={dueAt}
                  onChange={(event) => setDueAt(event.target.value)}
                />
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "保存中..." : selectedTaskId == null ? "作成する" : "変更を保存"}
              </button>
              {selectedTaskId != null && (
                <button
                  type="button"
                  disabled={saving}
                  className="rounded border border-red-300 px-4 py-2 text-red-700 hover:bg-red-50 disabled:opacity-50"
                  onClick={() => void deleteTask()}
                >
                  削除
                </button>
              )}
            </div>
          </form>

          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3">
              <h2 className="text-lg font-semibold">構成要素</h2>
              <p className="mt-1 text-sm text-slate-500">
                メモ、LLMメモ、Conceptをこのイシューの根拠として関連付けます。
              </p>
            </div>
            {selectedTaskId == null ? (
              <p className="rounded bg-slate-50 p-3 text-sm text-slate-500">
                関連付けるイシューを作成または選択してください。
              </p>
            ) : (
              <>
                <form onSubmit={(event) => void addComponent(event)} className="mb-4 grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_auto]">
                  <select
                    aria-label="構成要素の種類"
                    className="rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                    value={componentType}
                    onChange={(event) => {
                      setComponentType(event.target.value as ComponentType);
                      setComponentId("");
                    }}
                  >
                    {Object.entries(COMPONENT_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <select
                    aria-label="関連付ける構成要素"
                    className="min-w-0 rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                    value={componentId}
                    onChange={(event) => setComponentId(event.target.value)}
                    disabled={availableComponents.length === 0}
                  >
                    <option value="">
                      {availableComponents.length ? "構成要素を選択" : "登録済みデータがありません"}
                    </option>
                    {availableComponents.map((option) => (
                      <option key={`${option.type}:${option.id}`} value={option.id}>
                        #{option.id} {option.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={!componentId}
                    className="rounded border border-blue-300 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    関連付ける
                  </button>
                </form>
                {selectedComponents.length === 0 ? (
                  <p className="text-sm text-slate-500">構成要素はまだありません。</p>
                ) : (
                  <ul className="space-y-2">
                    {selectedComponents.map((component) => (
                      <li
                        key={`${component.component_type}:${component.component_id}`}
                        className="flex items-start justify-between gap-3 rounded border border-slate-200 p-3"
                      >
                        <div className="min-w-0">
                          <span className="mr-2 inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            {COMPONENT_LABELS[component.component_type]}
                          </span>
                          <span className="font-medium">
                            {component.option?.title ?? `削除済みの構成要素 #${component.component_id}`}
                          </span>
                          {component.option?.description && (
                            <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                              {component.option.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          className="shrink-0 text-sm text-red-700 hover:underline"
                          onClick={() => void removeComponent(component)}
                        >
                          解除
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        </section>
      </div>
    </section>
  );
}
