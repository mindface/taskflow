import paths from "../../json/path.json";

import { useUIContext } from "../../store/ui";
import { useCallback, useRef, useState } from "react";
import HeaderPageWindow from "./HeaderPageWindow";
import ComparisonRecordsDialog, {
  type ComparisonRecord,
  type ComparisonWindowSnapshot,
} from "./ComparisonRecordsDialog";

const MAX_CANVAS_SNAPSHOT_BYTES = 5 * 1024 * 1024;
const MAX_WINDOW_CANVAS_BYTES = 1024 * 1024;

type HeaderWindow = {
  id: string;
  pageName: string;
  initialSnapshot?: ComparisonWindowSnapshot;
};

function WindowPage() {
  const { state } = useUIContext();
  const { viewtype: activePath } = state;
  const [windows, setWindows] = useState<HeaderWindow[]>([]);
  const windowSnapshotsRef = useRef<Record<string, ComparisonWindowSnapshot>>({});
  const [isComparisonDialogOpen, setIsComparisonDialogOpen] = useState(false);
  const [recordingSnapshot, setRecordingSnapshot] = useState<
    ComparisonWindowSnapshot[]
  >([]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openPage = (pageName: string) => {
    // triggerRef.current = trigger;
    setWindows((current) => [...current, { id: crypto.randomUUID(), pageName }]);
  };

  const closeWindow = useCallback((id: string) => {
    setWindows((current) => current.filter((window) => window.id !== id));
    delete windowSnapshotsRef.current[id];
    if (windows.length === 1) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, [windows.length]);

  const reportWindowSnapshot = useCallback(
    (snapshot: ComparisonWindowSnapshot) => {
      windowSnapshotsRef.current[snapshot.windowId] = snapshot;
    },
    [],
  );

  const focusWindow = useCallback((id: string) => {
    setWindows((current) => {
      const index = current.findIndex((window) => window.id === id);
      if (index < 0 || index === current.length - 1) return current;
      const next = [...current];
      const [focusedWindow] = next.splice(index, 1);
      next.push(focusedWindow);
      return next;
    });
  }, []);

  const activePage = windows[windows.length - 1]?.pageName;
  const comparisonSnapshot = windows.map((headerWindow, stackOrder) => {
    const snapshot = windowSnapshotsRef.current[headerWindow.id];
    return (
      (snapshot && { ...snapshot, stackOrder }) ?? {
        windowId: headerWindow.id,
        pageName: headerWindow.pageName,
        left: 16 + stackOrder * 28,
        top: 16 + stackOrder * 28,
        width: Math.min(900, Math.max(360, globalThis.innerWidth - 32)),
        height: Math.min(600, Math.max(180, globalThis.innerHeight - 32)),
        stackOrder,
        pageContent: {
          visibleText: "",
          formValues: [],
          canvasImages: [],
          captureWarnings: [],
        },
      }
    );
  });

  const openComparisonDialog = () => {
    let capturedCanvasBytes = 0;
    const windowElements = new Map(
      Array.from(
        document.querySelectorAll<HTMLElement>(
          ".header-page-window[data-window-id]",
        ),
      ).map((element) => [element.dataset.windowId ?? "", element]),
    );
    const snapshot = comparisonSnapshot.map((windowSnapshot) => {
      const windowElement = windowElements.get(windowSnapshot.windowId);
      const element = windowElement?.querySelector<HTMLElement>(
        ".header-page-window__content",
      );
      if (!element) return windowSnapshot;

      const searchFields = Array.from(
        element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          "[data-comparison-state] input, [data-comparison-state] textarea, [data-comparison-state] select",
        ),
      )
        .filter((field) => {
          if (field instanceof HTMLInputElement) {
            return !["password", "hidden", "file"].includes(field.type);
          }
          return true;
        })
        .map((field) => ({
          key: field.dataset.comparisonKey ?? field.name ?? "",
          label:
            field.closest(".search-field")?.querySelector("label")?.textContent?.trim() ??
            field.getAttribute("aria-label") ??
            field.labels?.[0]?.innerText.trim() ??
            field.getAttribute("placeholder") ??
            field.name ??
            "検索条件",
          value: field.value,
        }));
      const canvasImages: string[] = [];
      const captureWarnings: string[] = [];
      for (const canvas of element.querySelectorAll("canvas")) {
        try {
          if (canvas.width === 0 || canvas.height === 0) continue;
          const scale = Math.min(1, 1200 / canvas.width, 900 / canvas.height);
          const snapshotCanvas = document.createElement("canvas");
          snapshotCanvas.width = Math.max(1, Math.round(canvas.width * scale));
          snapshotCanvas.height = Math.max(1, Math.round(canvas.height * scale));
          const context = snapshotCanvas.getContext("2d");
          if (!context) {
            captureWarnings.push("Canvas画像の保存用コンテキストを作成できませんでした。");
            continue;
          }
          context.drawImage(
            canvas,
            0,
            0,
            snapshotCanvas.width,
            snapshotCanvas.height,
          );
          const image = snapshotCanvas.toDataURL("image/jpeg", 0.8);
          const imageBytes = Math.ceil((image.length * 3) / 4);
          if (
            imageBytes > MAX_WINDOW_CANVAS_BYTES ||
            capturedCanvasBytes + imageBytes > MAX_CANVAS_SNAPSHOT_BYTES
          ) {
            captureWarnings.push("画像サイズ上限を超えたため、このCanvas画像は保存しません。");
            continue;
          }
          canvasImages.push(image);
          capturedCanvasBytes += imageBytes;
        } catch (captureError) {
          captureWarnings.push(`Canvas画像を取得できませんでした: ${String(captureError)}`);
        }
      }

      return {
        ...windowSnapshot,
        pageContent: {
          visibleText: (element.innerText ?? "").slice(0, 20_000),
          formValues: searchFields,
          canvasImages,
          captureWarnings,
        },
      };
    });
    setRecordingSnapshot(snapshot);
    setIsComparisonDialogOpen(true);
  };

  const restoreRecord = (record: ComparisonRecord) => {
    const restoredWindows = [...record.windows]
      .sort((left, right) => left.stackOrder - right.stackOrder)
      .map((snapshot) => ({
        id: crypto.randomUUID(),
        pageName: snapshot.pageName,
        initialSnapshot: snapshot,
      }));
    windowSnapshotsRef.current = {};
    setWindows(restoredWindows);
    setIsComparisonDialogOpen(false);
  };

  return (
    <header className="window-page">
      <ul className="list flex flex-wrap gap-4 mb-4" role="menubar">
        {paths.map((item) => (
          <li
            key={item.id}
            className={[
              "item",
              item.name === (activePage ?? activePath) ? "active" : "",
            ].join(" ")}
          >
            <div
              className="item-link p-4 rounded cursor-pointer bg-white shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              aria-haspopup="dialog"
              onClick={(event) => openPage(item.name)}
            >
              <h2 className="text-lg pb-2">{item.label ?? item.name}</h2>
              <p>{item.description}</p>
             </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="ml-3"
        onClick={openComparisonDialog}
      >
        比較記録
      </button>
      <ComparisonRecordsDialog
        isOpen={isComparisonDialogOpen}
        windows={recordingSnapshot}
        onClose={() => setIsComparisonDialogOpen(false)}
        onRestore={restoreRecord}
      />
      {windows.length > 0 && (
        <div className="header-page-window-layer">
          {windows.map((window, index) => (
            <HeaderPageWindow
              key={window.id}
              windowId={window.id}
              pageName={window.pageName}
              initialSnapshot={window.initialSnapshot}
              title={
                paths.find((item) => item.name === window.pageName)?.label ??
                window.pageName
              }
              stackIndex={index}
              isActive={index === windows.length - 1}
              onClose={() => closeWindow(window.id)}
              onFocus={() => focusWindow(window.id)}
              onSnapshot={reportWindowSnapshot}
            />
          ))}
        </div>
      )}
    </header>
  );
}

export default WindowPage;
