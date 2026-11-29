// src/components/VirtualDesktopView.tsx
import { useEffect } from "react";
import { invoke } from '@tauri-apps/api/core';

import type { Note } from "../models/Notes";
import { useWindowSync } from "../hooks/useWindowSync";
import { useConceptSearch } from "../hooks/useConceptSearch";

interface SearchParams {
  name?: string;
  noteId?: number;
  tag?: string;
  role?: string;
  keyword?: string;
}

export function SearchMemo() {
  const { syncContent, openPreview } = useWindowSync();
  const {
    concepts,
    loading,
    error,
    name,
    setName,
    search,
  } = useConceptSearch()

  const params: SearchParams = {
    name: undefined,
    noteId: 1,
    tag: undefined,
    role: undefined,
    keyword: undefined,
  };

  useEffect(() => {
    let cancelled = false;

    search();
    return () => {
      cancelled = true;
    };
  }, [params.name, params.noteId, params.tag, params.role, params.keyword]);

  const selectNote = async (id: number) => {
    try {
      const n = await invoke<Note>("get_note", { id });
      syncContent(n.title, n.content);
      await openPreview(true);
    } catch (e) {
      console.error("get_note error", e);
    }
  }

  return (
    <div className="virtual-desktop-view">
      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}
      <div className="search-from pb-2" data-comparison-state>
        <p className="p-2">
          <input
            type="text"
            className="input pb-2"
            data-comparison-key="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </p>
        {/* <p className="p-2">
          <select
            value={searchMode}
            onChange={(e) => setSearchMode(e.target.value)}
          >
            <option value="note">このノート内</option>
            <option value="all">全ノート</option>
          </select>
        </p> */}
        <p className="p-2">
          <button
            className="btn"
            data-comparison-search
            onClick={search}
          >set</button>
        </p>
      </div>
      <ul className="p-2">
        {concepts.map(c => (
          <li className="p-2 pb-4" key={c.id}>
            <p className="pb-2"><span className="inline-part font-size-small">コンセプトネーム: </span> {c.name}</p>
            <p className="pb-2"><span className="inline-part font-size-small">タグ</span> {c.tag}</p>
            <p className="pb-2"><span className="inline-part font-size-small">ノートタイトル </span>{c.note_title}</p>
            <button className="btn" onClick={() => {
              if(c.note_id) {
                selectNote(c.note_id)
              }
              }}>noteを表示する</button>
            {c.role && <em> ({c.role})</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}