import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";

type TaggedNote = {
  id: number;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  tags: string[];
};

export default function TaggedMemoDashboard() {
  const [notes, setNotes] = useState<TaggedNote[]>([]);
  const [selectedTag, setSelectedTag] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadTaggedNotes() {
      setLoading(true);
      setError(null);
      try {
        const result = await invoke<TaggedNote[]>("list_notes_with_tags");
        if (active) setNotes(result);
      } catch (loadError) {
        console.error("Failed to load tagged memos for dashboard", loadError);
        if (active) {
          setError(`タグ付きメモを読み込めませんでした: ${String(loadError)}`);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadTaggedNotes();
    return () => {
      active = false;
    };
  }, []);

  const tags = useMemo(
    () => Array.from(new Set(notes.flatMap((note) => note.tags))).sort((a, b) => a.localeCompare(b)),
    [notes],
  );
  const filteredNotes = useMemo(
    () => selectedTag
      ? notes.filter((note) => note.tags.includes(selectedTag))
      : [],
    [notes, selectedTag],
  );

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">タグ別メモ</h2>
          <p className="mt-1 text-sm text-slate-500">
            タグを選択すると、そのタグが付いたメモだけを表示します。
          </p>
        </div>
        <label className="flex min-w-52 flex-col gap-1 text-sm font-medium text-slate-700">
          メモタグ
          <select
            className="rounded border border-slate-300 bg-white px-3 py-2"
            value={selectedTag}
            onChange={(event) => setSelectedTag(event.target.value)}
            disabled={loading || tags.length === 0}
          >
            <option value="">タグを選択</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error}
        </p>
      ) : loading ? (
        <p className="p-3 text-sm text-slate-500">メモを読み込み中...</p>
      ) : !selectedTag ? (
        <p className="rounded bg-slate-50 p-3 text-sm text-slate-500">
          {tags.length === 0 ? "タグ付きメモはまだありません。" : "表示するタグを選択してください。"}
        </p>
      ) : filteredNotes.length === 0 ? (
        <p className="rounded bg-slate-50 p-3 text-sm text-slate-500">
          「{selectedTag}」タグが付いたメモはありません。
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredNotes.map((note) => (
            <li key={note.id} className="rounded border border-slate-200 p-3">
              <h3 className="font-medium text-slate-800">{note.title || "(無題)"}</h3>
              <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm text-slate-600">
                {note.content || "本文はありません。"}
              </p>
              <div className="mt-3 flex flex-wrap gap-1">
                {note.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      tag === selectedTag
                        ? "bg-blue-100 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
