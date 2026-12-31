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

function parseTags(value: string) {
  return Array.from(new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean)));
}

export default function NoteTags() {
  const [notes, setNotes] = useState<TaggedNote[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<number | null>(null);
  const [tagsInput, setTagsInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadNotes() {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke<TaggedNote[]>("list_notes_with_tags");
      setNotes(result);
      setSelectedNoteId((current) =>
        current != null && result.some((note) => note.id === current) ? current : null,
      );
    } catch (loadError) {
      console.error("Failed to load notes with tags", loadError);
      setError(`メモのタグを読み込めませんでした: ${String(loadError)}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadNotes();
  }, []);

  const tags = useMemo(
    () => Array.from(new Set(notes.flatMap((note) => note.tags))).sort((a, b) => a.localeCompare(b)),
    [notes],
  );
  const filteredNotes = useMemo(
    () => selectedTag == null
      ? notes
      : notes.filter((note) => note.tags.includes(selectedTag)),
    [notes, selectedTag],
  );
  const selectedNote = notes.find((note) => note.id === selectedNoteId) ?? null;

  function selectNote(note: TaggedNote) {
    setSelectedNoteId(note.id);
    setTagsInput(note.tags.join(", "));
  }

  async function saveTags(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedNote) return;

    setSaving(true);
    setError(null);
    try {
      const nextTags = parseTags(tagsInput);
      await invoke("update_note_tags", { id: selectedNote.id, tags: nextTags });
      setNotes((current) =>
        current.map((note) => note.id === selectedNote.id ? { ...note, tags: nextTags } : note),
      );
      setTagsInput(nextTags.join(", "));
      if (selectedTag && !nextTags.includes(selectedTag)) {
        setSelectedNoteId(null);
      }
    } catch (saveError) {
      console.error("Failed to save note tags", saveError);
      setError(`タグを保存できませんでした: ${String(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl p-4 text-slate-800">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-600">Memo</p>
          <h1 className="text-3xl font-bold">メモタグ</h1>
          <p className="mt-1 text-sm text-slate-500">
            タグを選ぶと、そのタグが付いたメモだけを表示します。
          </p>
        </div>
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-2 text-sm hover:bg-white"
          onClick={() => void loadNotes()}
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

      <div className="grid gap-5 lg:grid-cols-[minmax(220px,0.65fr)_minmax(0,1.35fr)]">
        <aside className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">タグ</h2>
            <span className="text-xs text-slate-500">{tags.length} 件</span>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm ${
                selectedTag == null ? "bg-blue-600 text-white" : "hover:bg-slate-100"
              }`}
            >
              <span>すべて</span>
              <span>{notes.length}</span>
            </button>
            {tags.map((tag) => (
              <button
                type="button"
                key={tag}
                onClick={() => {
                  setSelectedTag(tag);
                  setSelectedNoteId(null);
                }}
                className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm ${
                  selectedTag === tag ? "bg-blue-600 text-white" : "hover:bg-slate-100"
                }`}
              >
                <span className="truncate">#{tag}</span>
                <span>{notes.filter((note) => note.tags.includes(tag)).length}</span>
              </button>
            ))}
            {tags.length === 0 && !loading && (
              <p className="rounded bg-slate-50 p-3 text-sm text-slate-500">
                まだタグがありません。メモを選択してタグを追加してください。
              </p>
            )}
          </div>
        </aside>

        <section className="grid min-h-[420px] gap-5 xl:grid-cols-[minmax(230px,0.8fr)_minmax(0,1.2fr)]">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">
                {selectedTag ? `#${selectedTag} のメモ` : "メモ一覧"}
              </h2>
              <span className="text-xs text-slate-500">{filteredNotes.length} 件</span>
            </div>
            {loading ? (
              <p className="p-3 text-sm text-slate-500">読み込み中...</p>
            ) : filteredNotes.length === 0 ? (
              <p className="rounded bg-slate-50 p-3 text-sm text-slate-500">
                {selectedTag ? "このタグが付いたメモはありません。" : "メモがありません。"}
              </p>
            ) : (
              <ul className="max-h-[65vh] space-y-2 overflow-auto">
                {filteredNotes.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => selectNote(note)}
                      className={`w-full rounded border p-3 text-left hover:border-blue-300 hover:bg-blue-50 ${
                        selectedNoteId === note.id ? "border-blue-500 bg-blue-50" : "border-slate-200"
                      }`}
                    >
                      <span className="block truncate font-medium">{note.title || "(無題)"}</span>
                      <span className="mt-1 block line-clamp-2 text-sm text-slate-500">
                        {note.content}
                      </span>
                      <span className="mt-2 flex flex-wrap gap-1">
                        {note.tags.map((tag) => (
                          <span key={tag} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            #{tag}
                          </span>
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            {selectedNote ? (
              <>
                <div className="mb-4">
                  <p className="text-xs text-slate-500">選択したメモ · #{selectedNote.id}</p>
                  <h2 className="mt-1 text-xl font-semibold">{selectedNote.title || "(無題)"}</h2>
                </div>
                <p className="mb-5 max-h-[35vh] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  {selectedNote.content || "本文はありません。"}
                </p>
                <form onSubmit={(event) => void saveTags(event)} className="space-y-3">
                  <label className="block text-sm font-medium" htmlFor="note-tags">
                    このメモのタグ
                  </label>
                  <input
                    id="note-tags"
                    className="w-full rounded border border-slate-300 px-3 py-2"
                    value={tagsInput}
                    onChange={(event) => setTagsInput(event.target.value)}
                    placeholder="例: 調査, 改善, Rust"
                  />
                  <p className="text-xs text-slate-500">
                    タグはカンマ区切りで入力します。同じタグは1つにまとめて保存します。
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {saving ? "保存中..." : "タグを保存"}
                    </button>
                  </div>
                </form>
                {selectedNote.tags.length > 0 && (
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <h3 className="mb-2 text-sm font-semibold">このメモに付いているタグ</h3>
                    <div className="flex flex-wrap gap-2">
                      {selectedNote.tags.map((tag) => (
                        <button
                          type="button"
                          key={tag}
                          onClick={() => setSelectedTag(tag)}
                          className="rounded-full bg-blue-50 px-3 py-1 text-sm text-blue-700 hover:bg-blue-100"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full min-h-64 items-center justify-center rounded bg-slate-50 p-6 text-center text-sm text-slate-500">
                {selectedTag
                  ? `「${selectedTag}」タグのメモを選ぶと、本文とそのメモのタグを表示します。`
                  : "メモを選択すると、本文とそのメモに付いたタグだけを表示します。"}
              </div>
            )}
          </section>
        </section>
      </div>
    </main>
  );
}
