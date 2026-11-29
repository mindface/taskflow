import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import CoreDialog from "./CoreDialog";

export type ComparisonWindowSnapshot = {
  windowId: string;
  pageName: string;
  left: number;
  top: number;
  width: number;
  height: number;
  stackOrder: number;
  pageContent: {
    visibleText: string;
    formValues: Array<{ key?: string; label: string; value: string }>;
    canvasImages: string[];
    captureWarnings: string[];
  };
};

export type ComparisonRecord = {
  id: number;
  title: string;
  details: string;
  connectionConditions: string;
  links: string[];
  tags: string[];
  windows: ComparisonWindowSnapshot[];
  createdAt: string;
};

type Props = {
  isOpen: boolean;
  windows: ComparisonWindowSnapshot[];
  onClose: () => void;
  onRestore: (record: ComparisonRecord) => void;
};

export default function ComparisonRecordsDialog({
  isOpen,
  windows,
  onClose,
  onRestore,
}: Props) {
  const [records, setRecords] = useState<ComparisonRecord[]>([]);
  const [selectedRecordIds, setSelectedRecordIds] = useState<number[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [connectionConditions, setConnectionConditions] = useState("");
  const [linksText, setLinksText] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setError(null);
    invoke<ComparisonRecord[]>("list_comparison_records")
      .then((result) => {
        if (active) setRecords(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(`比較記録を読み込めませんでした: ${String(loadError)}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError("タイトルを入力してください。");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const record = await invoke<ComparisonRecord>("create_comparison_record", {
        input: {
          title: title.trim(),
          details: details.trim(),
          connectionConditions: connectionConditions.trim(),
          links: linksText
            .split(/\r?\n/)
            .map((link) => link.trim())
            .filter(Boolean),
          tags: tagsText
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          windows,
        },
      });
      setRecords((current) => [record, ...current]);
      setTitle("");
      setDetails("");
      setConnectionConditions("");
      setLinksText("");
      setTagsText("");
    } catch (saveError) {
      setError(`比較記録を保存できませんでした: ${String(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function deleteRecord(id: number) {
    setError(null);
    try {
      await invoke("delete_comparison_record", { id });
      setRecords((current) => current.filter((record) => record.id !== id));
      setSelectedRecordIds((current) => current.filter((recordId) => recordId !== id));
      setSelectedRecordId((current) => (current === id ? null : current));
    } catch (deleteError) {
      setError(`比較記録を削除できませんでした: ${String(deleteError)}`);
    }
  }

  const selectedRecords = records.filter((record) =>
    selectedRecordIds.includes(record.id),
  );
  const selectedRecord = records.find((record) => record.id === selectedRecordId);

  return (
    <CoreDialog
      isOpen={isOpen}
      onClose={onClose}
      title="比較記録"
      size="large"
      contentStyle={{ maxHeight: "85vh", overflowY: "auto" }}
    >
      <div className="space-y-6 p-2">
        <form className="comparison-record-form" onSubmit={(event) => void saveRecord(event)}>
          <h3 className="font-semibold">現在の状態を記録</h3>
          <p className="text-sm text-gray-600">
            保存時点で開いているフローティングウィンドウのページと配置、および以下の比較情報を記録します。
          </p>
          <label className="block text-sm">
            タイトル *
            <input
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={200}
            />
          </label>
          <label className="block text-sm">
            詳細
            <textarea
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              rows={3}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            接続条件・比較条件
            <textarea
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              rows={2}
              value={connectionConditions}
              onChange={(event) => setConnectionConditions(event.target.value)}
              placeholder="比較対象間の接続条件や検索条件など"
            />
          </label>
          <label className="block text-sm">
            リンク情報（1行に1件）
            <textarea
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              rows={2}
              value={linksText}
              onChange={(event) => setLinksText(event.target.value)}
              placeholder="https://..."
            />
          </label>
          <label className="block text-sm">
            タグ（カンマ区切り）
            <input
              className="mt-1 block w-full rounded border border-gray-300 p-2"
              value={tagsText}
              onChange={(event) => setTagsText(event.target.value)}
              placeholder="比較, 検証"
            />
          </label>
          <p className="text-sm text-gray-600">
            対象ウィンドウ: {windows.length}件
          </p>
          {windows.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-gray-600">
              {windows.map((window) => (
                <li key={window.windowId}>
                  {window.pageName} — {Math.round(window.width)} ×{" "}
                  {Math.round(window.height)} px
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-gray-500">
            検索欄の値・表示中のテキスト（各ウィンドウ最大20,000文字）と、表示中のCanvas画像を保存します。
          </p>
          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={saving}>
              {saving ? "保存中..." : "比較記録を保存"}
            </button>
          </div>
        </form>

        <section className="border-t border-gray-200 pt-4">
          <h3 className="mb-3 font-semibold">保存済みの比較記録</h3>
          <p className="mb-3 text-sm text-gray-600">
            比較する記録を2件選択すると、内容を並べて確認できます。
          </p>
          {loading ? (
            <p className="text-sm text-gray-500">読み込み中...</p>
          ) : records.length === 0 ? (
            <p className="text-sm text-gray-500">記録はありません。</p>
          ) : (
            <ul className="space-y-3">
              {records.map((record) => (
                <li key={record.id} className="rounded border border-gray-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        className="comparison-record-select"
                        aria-pressed={selectedRecordId === record.id}
                        onClick={() => setSelectedRecordId(record.id)}
                      >
                        {record.title}
                      </button>
                      <time className="text-xs text-gray-500">
                        {new Date(record.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          checked={selectedRecordIds.includes(record.id)}
                          disabled={
                            selectedRecordIds.length === 2 &&
                            !selectedRecordIds.includes(record.id)
                          }
                          onChange={(event) => {
                            setSelectedRecordIds((current) =>
                              event.target.checked
                                ? [...current, record.id]
                                : current.filter((id) => id !== record.id),
                            );
                          }}
                        />
                        比較
                      </label>
                      <button
                        type="button"
                        className="text-xs text-red-600"
                        onClick={() => void deleteRecord(record.id)}
                      >
                        削除
                      </button>
                    </div>
                  </div>
                  {record.details && (
                    <p className="mt-2 whitespace-pre-wrap text-sm">{record.details}</p>
                  )}
                  {record.connectionConditions && (
                    <p className="mt-2 text-sm">
                      <strong>接続・比較条件:</strong> {record.connectionConditions}
                    </p>
                  )}
                  {record.links.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-sm">
                      {record.links.map((link, index) => (
                        <li key={`${link}-${index}`}>
                          {/^https?:\/\//i.test(link) ? (
                            <a href={link} target="_blank" rel="noreferrer">
                              {link}
                            </a>
                          ) : (
                            link
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {record.tags.length > 0 && (
                    <p className="mt-2 text-sm text-gray-600">
                      タグ: {record.tags.join(", ")}
                    </p>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm">
                      記録時のウィンドウ情報（{record.windows.length}件）
                    </summary>
                    <ul className="mt-2 list-disc pl-5 text-sm text-gray-600">
                      {record.windows.map((window) => (
                        <li key={window.windowId} className="mb-2">
                          <p>
                            {window.stackOrder + 1}. {window.pageName} — 位置{" "}
                            {Math.round(window.left)}, {Math.round(window.top)} / サイズ{" "}
                            {Math.round(window.width)} × {Math.round(window.height)} px
                          </p>
                          {window.pageContent.formValues.length > 0 && (
                            <ul className="list-disc pl-5">
                              {window.pageContent.formValues.map((field, index) => (
                                <li key={`${field.label}-${index}`}>
                                  {field.label}: {field.value}
                                </li>
                              ))}
                            </ul>
                          )}
                          {window.pageContent.visibleText && (
                            <details className="mt-1">
                              <summary className="cursor-pointer">表示内容を確認</summary>
                              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap text-xs">
                                {window.pageContent.visibleText}
                              </pre>
                            </details>
                          )}
                          {window.pageContent.canvasImages.map((image, index) => (
                            <img
                              key={`${window.windowId}-canvas-${index}`}
                              className="mt-2 max-h-60 max-w-full rounded border border-gray-200 object-contain"
                              src={image}
                              alt={`${window.pageName} 保存時のグラフ・Canvas ${index + 1}`}
                            />
                          ))}
                          {window.pageContent.captureWarnings.map((warning, index) => (
                            <p
                              key={`${window.windowId}-warning-${index}`}
                              className="mt-1 text-xs text-amber-700"
                            >
                              {warning}
                            </p>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
        {selectedRecord && (
          <section className="border-t border-gray-200 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{selectedRecord.title}</h3>
                <time className="text-xs text-gray-500">
                  {new Date(selectedRecord.createdAt).toLocaleString()}
                </time>
              </div>
              <button
                type="button"
                onClick={() => onRestore(selectedRecord)}
              >
                この状態を表示
              </button>
            </div>
            <p className="whitespace-pre-wrap text-sm">
              {selectedRecord.details || "詳細なし"}
            </p>
            <p className="mt-3 whitespace-pre-wrap text-sm">
              <strong>接続・比較条件:</strong>{" "}
              {selectedRecord.connectionConditions || "未入力"}
            </p>
            <p className="mt-3 text-sm">
              <strong>リンク:</strong>{" "}
              {selectedRecord.links.length > 0
                ? selectedRecord.links.join(", ")
                : "なし"}
            </p>
            <p className="mt-3 text-sm">
              <strong>タグ:</strong>{" "}
              {selectedRecord.tags.length > 0
                ? selectedRecord.tags.join(", ")
                : "なし"}
            </p>
            <div className="mt-4 space-y-4">
              {selectedRecord.windows.map((window) => (
                <article
                  key={window.windowId}
                  className="rounded border border-gray-200 p-3"
                >
                  <h4 className="font-medium">
                    {window.stackOrder + 1}. {window.pageName}
                  </h4>
                  <p className="mt-1 text-xs text-gray-500">
                    位置 {Math.round(window.left)}, {Math.round(window.top)} / サイズ{" "}
                    {Math.round(window.width)} × {Math.round(window.height)} px
                  </p>
                  {window.pageContent.formValues.length > 0 && (
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      {window.pageContent.formValues.map((field, index) => (
                        <div key={`${field.key ?? field.label}-${index}`}>
                          <dt className="font-medium">{field.label}</dt>
                          <dd className="break-words">{field.value || "（空）"}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {window.pageContent.visibleText && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm">
                        記録時の表示内容
                      </summary>
                      <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap text-xs">
                        {window.pageContent.visibleText}
                      </pre>
                    </details>
                  )}
                  {window.pageContent.canvasImages.map((image, index) => (
                    <img
                      key={`${window.windowId}-selected-canvas-${index}`}
                      className="mt-3 max-h-72 max-w-full rounded border border-gray-200 object-contain"
                      src={image}
                      alt={`${window.pageName} 記録時の画像 ${index + 1}`}
                    />
                  ))}
                </article>
              ))}
            </div>
          </section>
        )}
        {selectedRecords.length === 2 && (
          <section className="border-t border-gray-200 pt-4">
            <h3 className="mb-3 font-semibold">比較結果</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {selectedRecords.map((record) => (
                <article
                  key={record.id}
                  className="min-w-0 rounded border border-gray-200 p-3"
                >
                  <h4 className="font-semibold">{record.title}</h4>
                  <time className="text-xs text-gray-500">
                    {new Date(record.createdAt).toLocaleString()}
                  </time>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{record.details || "詳細なし"}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">
                    <strong>接続・比較条件:</strong>{" "}
                    {record.connectionConditions || "未入力"}
                  </p>
                  <p className="mt-2 text-sm">
                    <strong>タグ:</strong>{" "}
                    {record.tags.length > 0 ? record.tags.join(", ") : "なし"}
                  </p>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm">
                      保存時の画面内容（{record.windows.length}ウィンドウ）
                    </summary>
                    <div className="mt-2 max-h-80 space-y-3 overflow-auto">
                      {record.windows.map((window) => (
                        <div
                          key={window.windowId}
                          className="rounded bg-gray-50 p-2 text-sm"
                        >
                          <strong>{window.pageName}</strong>
                          {window.pageContent.formValues.length > 0 && (
                            <ul className="mt-1 list-disc pl-5">
                              {window.pageContent.formValues.map((field, index) => (
                                <li key={`${field.label}-${index}`}>
                                  {field.label}: {field.value || "（空）"}
                                </li>
                              ))}
                            </ul>
                          )}
                          <pre className="mt-2 whitespace-pre-wrap text-xs">
                            {window.pageContent.visibleText || "表示テキストなし"}
                          </pre>
                          {window.pageContent.canvasImages.map((image, index) => (
                            <img
                              key={`${window.windowId}-compare-canvas-${index}`}
                              className="mt-2 max-h-60 max-w-full rounded border border-gray-200 object-contain"
                              src={image}
                              alt={`${window.pageName} の保存画像 ${index + 1}`}
                            />
                          ))}
                          {window.pageContent.captureWarnings.map((warning, index) => (
                            <p
                              key={`${window.windowId}-compare-warning-${index}`}
                              className="mt-1 text-xs text-amber-700"
                            >
                              {warning}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </CoreDialog>
  );
}
