"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  clampCropToRequired,
  isCropped,
  move,
  moveCrop,
  rectangle,
  remapRectToCrop,
  resizeByHandle,
  unmapRectFromCrop,
  visibleAt,
  type Box,
  type Rect,
} from "./boxes";
import { t, type Locale } from "@/lib/i18n";

type Point = { x: number; y: number };
type View = Point & { zoom: number };
const fit = { x: 0, y: 0, zoom: 1 };
const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export default function PhotoBoard({
  children,
  ratio,
  boxes,
  edit,
  photoCrop,
  cropping,
  requiredCrop,
  onEdit,
  onAdd,
  onSelect,
  onCropStart,
  onCropChange,
  onCropDone,
  onCropReset,
  locale = "zh-Hant",
}: {
  children: ReactNode;
  ratio: number;
  boxes: Box[];
  edit?: Box;
  photoCrop: Rect;
  cropping: boolean;
  requiredCrop: Rect | null;
  onEdit: (box: Box) => void;
  onAdd: (box: Rect) => void;
  onSelect: (ids: number[], toggle: boolean) => void;
  onCropStart: () => void;
  onCropChange: (rect: Rect) => void;
  onCropDone: () => void;
  onCropReset: () => void;
  locale?: Locale;
}) {
  const [view, setView] = useState(fit);
  const [tool, setTool] = useState<"select" | "pan">("select");
  const [hidden, setHidden] = useState(false);
  const [marquee, setMarquee] = useState<Rect>();
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const drag = useRef<{ start: Point; view: View; box?: Box; crop?: Rect; corner?: string; second?: Point } | null>(null);
  const beforeEdit = useRef(fit);
  const wasEditing = useRef(false);
  const visible = boxes.filter(b => b.selected || visibleAt(b, view.zoom));
  const visibilityLabel = hidden ? t(locale, "board.showBoxes") : t(locale, "board.hideBoxes");

  function place(zoom: number, x: number, y: number) {
    const { width, height } = viewport.current!.getBoundingClientRect();
    const w = Math.min(width, height * ratio) * zoom;
    const clamp = (n: number, excess: number) => Math.sign(n) * Math.min(Math.abs(n), Math.max(0, excess / 2));
    setView({ zoom, x: clamp(x, w - width), y: clamp(y, w / ratio - height) });
  }

  function zoomTo(value: number) {
    const zoom = Math.max(1, Math.min(16, value));
    place(zoom, view.x * zoom / view.zoom, view.y * zoom / view.zoom);
    if (!edit) setTool(zoom === 1 ? "select" : "pan");
  }

  const editing = edit?.id;
  useEffect(() => {
    if (!edit) {
      if (wasEditing.current) setView(beforeEdit.current);
      wasEditing.current = false;
      return;
    }
    if (!wasEditing.current) beforeEdit.current = view;
    wasEditing.current = true;
    const { width, height } = viewport.current!.getBoundingClientRect();
    const base = Math.min(width, height * ratio);
    const zoom = Math.max(1, Math.min(16, 570 * width / (base * edit.w), 570 * height * ratio / (base * edit.h)));
    place(zoom, (500 - edit.x - edit.w / 2) * base * zoom / 1000,
      (500 - edit.y - edit.h / 2) * base * zoom / ratio / 1000);
    // Focus once per glyph, not while the user adjusts the crop.
  }, [editing]);

  function pointer(e: PointerEvent<HTMLDivElement>) {
    const p = { x: e.clientX, y: e.clientY };
    const active = points.current;
    if (e.type === "pointerdown") {
      if (e.button !== 0 || active.size >= 2) return;
      active.set(e.pointerId, p);
      const target = e.target as HTMLElement;
      const button = target.closest<HTMLElement>("[data-box]");
      if (e.isTrusted) (button ?? e.currentTarget).setPointerCapture(e.pointerId);
      dragged.current = active.size > 1;
      const id = Number(button?.dataset.box);
      const isCropTarget = cropping && !!target.closest("[data-crop]");
      const [start, second] = active.values();
      drag.current = {
        start,
        second,
        view,
        corner: target.dataset.corner,
        crop: isCropTarget ? photoCrop : undefined,
        box: edit ? (id === edit.id ? edit : undefined) : cropping ? undefined : boxes.find(b => b.id === id),
      };
      setMarquee(undefined);
      return;
    }
    if (!active.has(e.pointerId)) return;
    const d = drag.current;
    const end = e.type !== "pointermove";
    if (end) active.delete(e.pointerId);
    else active.set(e.pointerId, p);
    if (end) { drag.current = null; setMarquee(undefined); }
    if (!d || e.type === "pointercancel") return;
    if (d.second) {
      if (end) return;
      const [a, b] = active.values();
      const old = midpoint(d.start, d.second), now = midpoint(a, b);
      const area = e.currentTarget.getBoundingClientRect();
      const zoom = Math.min(16, Math.max(1, d.view.zoom * distance(a, b) / Math.max(1, distance(d.start, d.second))));
      const scale = zoom / d.view.zoom;
      place(zoom, now.x - old.x + d.view.x * scale + (old.x - area.left - area.width / 2) * (1 - scale),
        now.y - old.y + d.view.y * scale + (old.y - area.top - area.height / 2) * (1 - scale));
      if (!edit) setTool(zoom > 1 ? "pan" : "select");
      return;
    }
    const dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (distance(p, d.start) < 5) return;
    dragged.current = true;
    const bounds = stage.current!.getBoundingClientRect();
    const sx = 1000 / bounds.width, sy = 1000 / bounds.height;
    if (cropping && d.crop) {
      if (d.corner) onCropChange(clampCropToRequired(resizeByHandle(d.crop, d.corner, dx * sx, dy * sy), requiredCrop));
      else onCropChange(moveCrop(d.crop, dx * sx, dy * sy, requiredCrop));
    } else if (edit && d.box) {
      const rect = d.corner ? resizeByHandle(d.box, d.corner, dx * sx, dy * sy) : move(d.box, dx * sx, dy * sy);
      if (rect.w > 2 && rect.h > 2) onEdit({ ...edit, ...rect, vision: false });
    } else if (edit || cropping || tool === "pan") {
      place(d.view.zoom, d.view.x + dx, d.view.y + dy);
    } else {
      const rect = rectangle((d.start.x - bounds.left) * sx, (d.start.y - bounds.top) * sy,
        (p.x - bounds.left) * sx, (p.y - bounds.top) * sy);
      if (!end) setMarquee(rect);
      else if (rect.w > 2 && rect.h > 2) onAdd(unmapRectFromCrop(rect, photoCrop));
    }
  }

  return <div className="workbench">
    <div className="tools">
      {edit ? <strong>{t(locale, "board.adjustBox")}</strong> : cropping ? <>
        <strong>{t(locale, "board.cropPhoto")}</strong>
        {isCropped(photoCrop) && <button type="button" onClick={onCropReset}>{t(locale, "board.reset")}</button>}
        <button type="button" className="crop-done" onClick={onCropDone}>{t(locale, "board.done")}</button>
      </> : <>
        <button type="button" onClick={() => { setHidden(false); onCropStart(); }}>
          {isCropped(photoCrop) ? t(locale, "board.adjustCrop") : t(locale, "board.cropPhoto")}
        </button>
        {(visible.length > 0 || hidden) && (
          <button type="button" aria-label={visibilityLabel} title={visibilityLabel} onClick={() => setHidden(!hidden)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12Q12 -4 22 12Q12 28 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {hidden && <path d="M3 3L21 21" />}
            </svg>
            <span>{visibilityLabel}</span>
          </button>
        )}
        {view.zoom > 1 && !hidden &&
          <button aria-label={t(locale, "board.pan")} title={tool === "pan" ? t(locale, "board.stopPan") : t(locale, "board.pan")}
            aria-pressed={tool === "pan"} onClick={() => setTool(tool === "pan" ? "select" : "pan")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 13V5a1.75 1.75 0 0 1 3.5 0v5M10.5 5V3.5a1.75 1.75 0 0 1 3.5 0V10
                M14 5a1.75 1.75 0 0 1 3.5 0v6M17.5 8A1.75 1.75 0 0 1 21 8v7a7 7 0 0 1-7 7h-1
                a7 7 0 0 1-5.6-2.8L2.6 13a1.8 1.8 0 0 1 2.7-2.3L7 13" />
            </svg>
          </button>}
      </>}
      <div className="magnify">
        <button aria-label={t(locale, "board.zoomOut")} title={t(locale, "board.zoomOut")} disabled={view.zoom <= 1} onClick={() => zoomTo(view.zoom / 2)}>−</button>
        {view.zoom > 1 && <button title={t(locale, "board.zoomFit")} aria-label={t(locale, "board.zoomFit")} onClick={() => zoomTo(1)}>{Math.round(view.zoom * 100)}%</button>}
        <button aria-label={t(locale, "board.zoomIn")} title={t(locale, "board.zoomIn")} disabled={view.zoom >= 16} onClick={() => zoomTo(view.zoom * 2)}>＋</button>
      </div>
    </div>
    <div className="viewport" ref={viewport} data-tool={tool} onPointerDown={pointer} onPointerMove={pointer}
      onPointerUp={pointer} onPointerCancel={pointer}>
      <div className="stage" ref={stage} style={{
        width: `calc(min(100cqw, ${ratio * 100}cqh) * ${view.zoom})`, aspectRatio: ratio,
        transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))`,
      }}>
        {children}
        {!edit && cropping && (
          <div
            data-crop="true"
            className="outline-box editing crop-frame"
            style={position(photoCrop)}
          >
            {handles.map(c => <i key={c} data-corner={c} />)}
          </div>
        )}
        {(edit ? [edit] : hidden ? [] : visible).map(b => (
          <button key={b.id} type="button" data-box={b.id} aria-label={`${b.text || t(locale, "collect.unknownChar")} · ${b.id}`}
            aria-pressed={b.selected} className={`outline-box ${edit ? "editing" : ""}`}
            style={position(edit || cropping ? b : remapRectToCrop(b, photoCrop))} onClick={() => {
              if (!edit && !cropping && !dragged.current) onSelect([b.id], true);
            }}
            onKeyDown={e => {
              dragged.current = false;
              if (!edit) return;
              const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
              const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
              if (!dx && !dy) return;
              e.preventDefault();
              const rect = e.shiftKey ? rectangle(b.x, b.y, b.x + b.w + dx, b.y + b.h + dy) : move(b, dx, dy);
              if (rect.w > 2 && rect.h > 2) onEdit({ ...b, ...rect, vision: false });
            }}>
            {edit ? handles.map(c => <i key={c} data-corner={c} />)
              : b.selected && <span aria-hidden="true">✓</span>}
          </button>
        ))}
        {marquee && <div className="marquee" style={position(marquee)} />}
      </div>
    </div>
    {(edit || cropping || tool !== "select") && <div className="photo-hint">
      {edit ? t(locale, "board.hintEdit")
        : cropping ? t(locale, "board.hintCrop")
        : t(locale, "board.hintPan")}
    </div>}
  </div>;
}

function position({ x, y, w, h }: Rect) {
  return { left: `${x / 10}%`, top: `${y / 10}%`, width: `${w / 10}%`, height: `${h / 10}%` };
}
