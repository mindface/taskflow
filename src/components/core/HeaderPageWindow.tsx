import { useEffect, useRef, useState, type PointerEvent } from "react";
import ConceptSearch from "../../pages/ConceptSearch";
import DataLibrary from "../../pages/DataLibrary";
import { DataProvider } from "../../store/dataBox";
import { NotesProvider } from "../../store/note";
import Guidelines from "../Guidelines";
import DbInspector from "../DbInspector";
import DashBord from "../DashBord";
import Structsmake from "../../pages/Structsmake";
import Tokenizer from "../../pages/Tokenizer";
import MemoLinker from "../../pages/MemoLinker";
import Schedule from "../../pages/Schedule";
import MemoMaker from "../../pages/MemoMaker";
import WindowChecker from "../../pages/WindowChecker";
import ViewAndroidMemo from "../../pages/ViewAndroidMemo";
import LlmMemoPage from "../../pages/LlmMemo";
import UserRegister from "../../pages/UserRegister";
import ShareNotes from "../../pages/ShareNotes";
import ClipboardHistory from "../../pages/ClipboardHistory";
import SearchTotal from "../../pages/SearchTotal";
import "../../styles/headerPageWindow.css";
import type { ComparisonWindowSnapshot } from "./ComparisonRecordsDialog";

type Props = {
  windowId: string;
  pageName: string;
  title: string;
  stackIndex: number;
  isActive: boolean;
  initialSnapshot?: ComparisonWindowSnapshot;
  onClose: () => void;
  onFocus: () => void;
  onSnapshot: (snapshot: ComparisonWindowSnapshot) => void;
};

type Position = {
  left: number;
  top: number;
};

type DragState = {
  pointerX: number;
  pointerY: number;
  left: number;
  top: number;
};

type ResizeState = {
  pointerX: number;
  width: number;
};

type HeightResizeState = {
  pointerY: number;
  height: number;
};

const MIN_WIDTH = 360;
const MIN_HEIGHT = 180;
const WINDOW_MARGIN = 16;

function renderPage(pageName: string) {
  switch (pageName) {
    case "home":
      return (
        <DataProvider>
          <div className="space-y-4">
            <Guidelines />
            <DbInspector />
            <DashBord />
          </div>
        </DataProvider>
      );
    case "structsmake":
      return <Structsmake />;
    case "tokenizer":
      return <Tokenizer />;
    case "memolinker":
      return (
        <NotesProvider>
          <MemoLinker />
        </NotesProvider>
      );
    case "schedule":
      return <Schedule />;
    case "memo":
      return (
        <NotesProvider>
          <MemoMaker />
        </NotesProvider>
      );
    case "windowchecker":
      return <WindowChecker />;
    case "conceptsSearch":
      return <ConceptSearch />;
    case "viewAndroidMemo":
      return <ViewAndroidMemo />;
    case "llmMemo":
      return <LlmMemoPage />;
    case "userRegister":
      return <UserRegister />;
    case "shareNotes":
      return <ShareNotes />;
    case "clipboardHistory":
      return <ClipboardHistory />;
    case "searchTotal":
      return <SearchTotal />;
    case "dataLibrary":
      return <DataLibrary />;
    default:
      return <p>このページは表示できません。</p>;
  }
}

export default function HeaderPageWindow({
  windowId,
  pageName,
  title,
  stackIndex,
  isActive,
  initialSnapshot,
  onClose,
  onFocus,
  onSnapshot,
}: Props) {
  const [position, setPosition] = useState<Position>(() => ({
    left: initialSnapshot?.left ?? WINDOW_MARGIN + stackIndex * 28,
    top: initialSnapshot?.top ?? WINDOW_MARGIN + stackIndex * 28,
  }));
  const [width, setWidth] = useState(() =>
    initialSnapshot?.width ??
    Math.min(900, Math.max(MIN_WIDTH, window.innerWidth - WINDOW_MARGIN * 2)),
  );
  const [height, setHeight] = useState(() =>
    initialSnapshot?.height ??
      Math.min(
        600,
        Math.max(MIN_HEIGHT, window.innerHeight - WINDOW_MARGIN * 2),
      ),
  );
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  const heightResizeRef = useRef<HeightResizeState | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (initialSnapshot) {
      dialogRef.current?.focus();
      return;
    }
    const maxWidth = Math.max(MIN_WIDTH, window.innerWidth - WINDOW_MARGIN * 2);
    const initialWidth = Math.min(900, maxWidth);
    setWidth(initialWidth);
    setPosition({
      left: Math.min(
        window.innerWidth - initialWidth - WINDOW_MARGIN,
        Math.max(WINDOW_MARGIN, (window.innerWidth - initialWidth) / 2 + stackIndex * 28),
      ),
      top: Math.min(
        window.innerHeight - 80,
        Math.max(WINDOW_MARGIN, (window.innerHeight - 600) / 2 + stackIndex * 28),
      ),
    });
    dialogRef.current?.focus();
  }, [initialSnapshot, pageName]);

  useEffect(() => {
    if (!initialSnapshot) return;
    const root = dialogRef.current?.querySelector<HTMLElement>(
      ".header-page-window__content",
    );
    if (!root) return;

    const fields = root.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >("[data-comparison-key]");
    for (const savedField of initialSnapshot.pageContent?.formValues ?? []) {
      const candidates = Array.from(fields);
      const savedKey =
        savedField.key ??
        candidates.find((candidate) => {
          const label = candidate.closest(".search-field")?.querySelector("label");
          return (
            (!(candidate instanceof HTMLSelectElement) &&
              candidate.placeholder === savedField.label) ||
            label?.textContent?.trim() === savedField.label
          );
        })?.dataset.comparisonKey ??
        (pageName === "conceptsSearch" ? candidates[0]?.dataset.comparisonKey : undefined);
      if (!savedKey) continue;
      const field = candidates.find(
        (candidate) => candidate.dataset.comparisonKey === savedKey,
      );
      if (!field) continue;
      const prototype =
        field instanceof HTMLInputElement
          ? HTMLInputElement.prototype
          : field instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLSelectElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      valueSetter?.call(field, savedField.value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const searchButtons = root.querySelectorAll<HTMLButtonElement>(
      "[data-comparison-search]",
    );
    if (searchButtons.length > 0) {
      requestAnimationFrame(() => {
        searchButtons.forEach((button) => button.click());
      });
    }
  }, [initialSnapshot, pageName]);

  useEffect(() => {
    onSnapshot({
      windowId,
      pageName,
      left: position.left,
      top: position.top,
      width,
      height,
      stackOrder: stackIndex,
      pageContent: {
        visibleText: "",
        formValues: [],
        canvasImages: [],
        captureWarnings: [],
      },
    });
  }, [windowId, pageName, position, width, height, stackIndex, onSnapshot]);

  function startResizingHeight(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onFocus();
    heightResizeRef.current = { pointerY: event.clientY, height };
  }

  function resizeWindowHeight(event: PointerEvent<HTMLButtonElement>) {
    const resize = heightResizeRef.current;
    if (!resize) return;
    const maxHeight = Math.max(
      MIN_HEIGHT,
      window.innerHeight - position.top - WINDOW_MARGIN,
    );
    setHeight(
      Math.min(
        maxHeight,
        Math.max(
          Math.min(MIN_HEIGHT, maxHeight),
          resize.height + event.clientY - resize.pointerY,
        ),
      ),
    );
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const insideNestedDialog =
        event.target instanceof Element && Boolean(event.target.closest("dialog[open]"));
      if (event.key === "Escape" && isActive && !insideNestedDialog) {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive]);

  function startDragging(event: PointerEvent<HTMLDivElement>) {
    onFocus();
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    dragRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      left: position.left,
      top: position.top,
    };
  }

  function dragWindow(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const dialog = dialogRef.current;
    if (!drag || !dialog) return;
    const maxLeft = Math.max(WINDOW_MARGIN, window.innerWidth - width - WINDOW_MARGIN);
    const maxTop = Math.max(WINDOW_MARGIN, window.innerHeight - 80);
    setPosition({
      left: Math.min(maxLeft, Math.max(WINDOW_MARGIN, drag.left + event.clientX - drag.pointerX)),
      top: Math.min(maxTop, Math.max(WINDOW_MARGIN, drag.top + event.clientY - drag.pointerY)),
    });
  }

  function startResizing(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = { pointerX: event.clientX, width };
  }

  function resizeWindow(event: PointerEvent<HTMLButtonElement>) {
    const resize = resizeRef.current;
    if (!resize) return;
    const maxWidth = Math.max(
      MIN_WIDTH,
      window.innerWidth - position.left - WINDOW_MARGIN,
    );
    setWidth(
      Math.min(
        maxWidth,
        Math.max(
          Math.min(MIN_WIDTH, maxWidth),
          resize.width + event.clientX - resize.pointerX,
        ),
      ),
    );
  }

  function finishDragging() {
    dragRef.current = null;
    setIsDragging(false);
  }

  function finishResizing() {
    resizeRef.current = null;
  }

  function finishResizingHeight() {
    heightResizeRef.current = null;
  }

  function resizeByKeyboard(amount: number) {
    const maxWidth = Math.max(
      MIN_WIDTH,
      window.innerWidth - position.left - WINDOW_MARGIN,
    );
    setWidth((current) =>
      Math.min(maxWidth, Math.max(Math.min(MIN_WIDTH, maxWidth), current + amount)),
    );
  }

  function resizeHeightByKeyboard(amount: number) {
    const maxHeight = Math.max(
      MIN_HEIGHT,
      window.innerHeight - position.top - WINDOW_MARGIN,
    );
    setHeight((current) =>
      Math.min(maxHeight, Math.max(Math.min(MIN_HEIGHT, maxHeight), current + amount)),
    );
  }

  return (
    <section
      ref={dialogRef}
      className={`header-page-window${isDragging ? " is-dragging" : ""}`}
      role="dialog"
      aria-modal={false}
      aria-label={title}
      tabIndex={-1}
      data-window-id={windowId}
      onPointerDown={onFocus}
      style={{
        left: position.left,
        top: position.top,
        width,
        height,
        zIndex: 1000 + stackIndex,
      }}
    >
      <div
        className="header-page-window__titlebar"
        onPointerDown={startDragging}
        onPointerMove={dragWindow}
        onPointerUp={finishDragging}
        onPointerCancel={finishDragging}
      >
        <h2>{title}</h2>
        <button type="button" onClick={onClose} aria-label="閉じる">
          ×
        </button>
      </div>
      <div className="header-page-window__content">
        {initialSnapshot &&
          ((initialSnapshot.pageContent?.visibleText ?? "") ||
            (initialSnapshot.pageContent?.canvasImages?.length ?? 0) > 0) && (
            <details className="mb-4 rounded border border-blue-200 bg-blue-50 p-3">
              <summary className="cursor-pointer font-medium">
                記録時のスナップショットを表示
              </summary>
              <p className="mt-2 text-xs text-gray-600">
                以下は保存時点の表示内容です。検索結果は保存済み条件で再検索した現在の結果も表示されます。
              </p>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-xs">
                {initialSnapshot.pageContent?.visibleText ?? ""}
              </pre>
              {(initialSnapshot.pageContent?.canvasImages ?? []).map((image, index) => (
                <img
                  key={`${initialSnapshot.windowId}-restore-${index}`}
                  className="mt-2 max-h-72 max-w-full rounded border border-gray-200 object-contain"
                  src={image}
                  alt={`保存時のCanvas画像 ${index + 1}`}
                />
              ))}
            </details>
          )}
        {renderPage(pageName)}
      </div>
      <button
        type="button"
        className="header-page-window__resize-handle"
        aria-label="ウィンドウの幅を変更（左右の矢印キーでも変更できます）"
        title="ドラッグまたは左右の矢印キーで幅を変更"
        onPointerDown={startResizing}
        onPointerMove={resizeWindow}
        onPointerUp={finishResizing}
        onPointerCancel={finishResizing}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            resizeByKeyboard(-16);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            resizeByKeyboard(16);
          }
        }}
      />
      <button
        type="button"
        className="header-page-window__height-resize-handle"
        aria-label="ウィンドウの高さを変更（上下の矢印キーでも変更できます）"
        title="ドラッグまたは上下の矢印キーで高さを変更"
        onPointerDown={startResizingHeight}
        onPointerMove={resizeWindowHeight}
        onPointerUp={finishResizingHeight}
        onPointerCancel={finishResizingHeight}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault();
            resizeHeightByKeyboard(-16);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            resizeHeightByKeyboard(16);
          }
        }}
      />
    </section>
  );
}
