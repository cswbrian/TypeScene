"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  centerInCrop,
  clampCropToRequired,
  fromPixels,
  FULL_RECT,
  hasBoxChanges,
  initialSuggestions,
  isCropped,
  isFontTypeSlug,
  pixels,
  remapRectToCrop,
  selectedNeighbor,
  unmapRectFromCrop,
  unionRect,
  type Box,
  type FontTypeSlug,
  type Frame,
  type Rect,
  type Suggestion,
} from "./boxes";
import { matchCity, type City } from "./city-match";
import { photoMetadata, type PhotoMetadata } from "./metadata";
import {
  BLUR_SAMPLE_SIZE,
  computeNormalizedLaplacianVariance,
  evaluateCropQuality,
  LOW_RES_PX,
  type CropQuality,
} from "./quality";
import { leaveToPhoto, warnIfSaving } from "./save-lock";
import { formatCameraSummary } from "@/lib/exif";
import PlaceMap from "../place-map";
import PhotoBoard from "./photo-board";
import "./collect.css";

type UserInfo = { id: string; display_name: string; role: string; status: string };
type AiInfo = { enabled: boolean; unlimited: boolean; limit: number; used: number };
type Choices = {
  user: UserInfo;
  categories: { slug: string; name_zh: string; group_kind?: string }[];
  font_types?: { slug: string; name_zh: string }[];
  licences: { slug: string; name: string }[];
  cities: City[];
  ai: AiInfo;
};

type EditPayload = {
  id: string;
  original_url: string;
  city: string | null;
  city_key: string | null;
  country: string | null;
  date_photographed: string | null;
  category_slug: string | null;
  category_slugs?: string[];
  licence_slug: string;
  lat: number | null;
  lng: number | null;
  camera: PhotoMetadata["camera"] | null;
  occurrences: {
    label: string;
    ocr_raw_char: string;
    bbox: [number, number, number, number];
    cluster_label: string | null;
    box_source: "vision" | null;
    font_type?: string | null;
  }[];
};

type EditDraft = {
  id: string;
  licence: string;
  country: string;
  metadata: PhotoMetadata;
  boxes: Box[];
};

function isEditPayload(value: unknown): value is EditPayload {
  if (!value || typeof value !== "object") return false;
  const v = value as EditPayload;
  return typeof v.id === "string" && typeof v.original_url === "string"
    && v.original_url.startsWith("/api/media/") && Array.isArray(v.occurrences);
}

function draftFromPayload(payload: EditPayload, width: number, height: number): EditDraft {
  const categorySlugs = Array.isArray(payload.category_slugs) && payload.category_slugs.length > 0
    ? payload.category_slugs
    : payload.category_slug
      ? [payload.category_slug]
      : [];
  return {
    id: payload.id,
    licence: payload.licence_slug,
    country: payload.country ?? "",
    metadata: {
      city: payload.city || undefined,
      city_key: payload.city_key || undefined,
      date_photographed: payload.date_photographed || undefined,
      category_slug: categorySlugs[0] || undefined,
      category_slugs: categorySlugs,
      latitude: payload.lat ?? undefined,
      longitude: payload.lng ?? undefined,
      camera: payload.camera ?? undefined,
    },
    boxes: payload.occurrences.flatMap((o, i) => {
      if (!Array.isArray(o.bbox) || o.bbox.length !== 4) return [];
      return [{
        id: i + 1,
        text: o.label,
        raw: o.ocr_raw_char,
        selected: true,
        group: o.cluster_label || undefined,
        vision: o.box_source === "vision",
        ...(isFontTypeSlug(o.font_type) ? { font_type: o.font_type } : {}),
        ...fromPixels([Number(o.bbox[0]), Number(o.bbox[1]), Number(o.bbox[2]), Number(o.bbox[3])], width, height),
      }];
    }),
  };
}

const MAX_ORIGINAL_EDGE = 2400;
const MAX_CROP_EDGE = 800;

const defaultLicence = "cc-by-nc-4.0";
const licenceLabel: Record<string, string> = {
  "cc-by-4.0": "創用 CC 姓名標示 4.0",
  "cc-by-nc-4.0": "創用 CC 姓名標示—非商業性 4.0",
  "all-rights-reserved": "保留所有權利",
};
const licenceHint: Record<string, string> = {
  "cc-by-4.0": "可分享、可修改，包括商業用途；須註明出處。",
  "cc-by-nc-4.0": "可分享、可修改；須註明出處；不可商業使用。",
  "all-rights-reserved": "未經你同意，別人不可轉載。",
};
const authErrorLabel: Record<string, string> = {
  cancelled: "已取消 Google 登入。",
  invalid_state: "登入驗證已逾時，請再試一次。",
  suspended: "此帳戶已被停用，暫時無法上載相片。",
  not_configured: "尚未設定 Google 登入憑證。",
};

function draw(
  source: HTMLImageElement | HTMLCanvasElement,
  frame: Frame,
  limit: number,
  canvas = document.createElement("canvas"),
) {
  const scale = Math.min(1, limit / Math.max(frame[2], frame[3]));
  canvas.width = Math.max(1, Math.round(frame[2] * scale));
  canvas.height = Math.max(1, Math.round(frame[3] * scale));
  canvas.getContext("2d")!.drawImage(source, ...frame, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("Could not prepare image")), type, 0.92,
  ));
}

function Preview({ photo, frame, small = false }: { photo: HTMLImageElement; frame: Frame; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [x, y, w, h] = frame;
  useEffect(() => {
    draw(photo, [x, y, w, h], small ? 360 : MAX_ORIGINAL_EDGE, ref.current!);
  }, [photo, x, y, w, h, small]);
  return <canvas ref={ref} aria-label={small ? "裁切預覽" : "點選相片上的文字"} />;
}

function Workspace({ photo, source, choices, change, draft }: {
  photo: HTMLImageElement; source: File; choices: Choices; change: () => void; draft?: EditDraft;
}) {
  const [suggestions, setSuggestions] = useState<PhotoMetadata>(draft?.metadata ?? {});
  const [edits, setEdits] = useState<PhotoMetadata>({});
  const [cityOpen, setCityOpen] = useState(false);
  const [dropGps, setDropGps] = useState(false);
  const [full] = useState<Frame>(() => [0, 0, photo.naturalWidth, photo.naturalHeight]);
  const [boxes, setBoxes] = useState<Box[]>(draft?.boxes ?? []);
  const [edit, setEdit] = useState<Box>();
  const [photoCrop, setPhotoCrop] = useState<Rect>(FULL_RECT);
  const photoCropRef = useRef(photoCrop);
  photoCropRef.current = photoCrop;
  const [cropping, setCropping] = useState(false);
  const [message, setMessage] = useState<string | null>(
    draft ? "" : choices.ai.enabled ? null : "AI 辨識目前停用，你仍可自行畫框並標註。",
  );
  const recognizing = message === null;
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState("");
  const nextId = useRef((draft?.boxes.reduce((max, b) => Math.max(max, b.id), 0) ?? 0) + 1);
  const originalBoxes = useRef<Box[]>(draft?.boxes ?? []);
  const aiAbort = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const saveLock = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const trayNode = useRef<HTMLDivElement | null>(null);
  const trayScroll = useRef({ top: 0, left: 0 });
  const blurCache = useRef<Map<string, number | null>>(new Map());
  const blurCanvas = useRef<HTMLCanvasElement | null>(null);
  const selected = boxes.filter(b => b.selected);
  const editIndex = edit ? selected.findIndex(b => b.id === edit.id) : -1;
  const requiredCrop = unionRect(selected);
  const displayFrame: Frame = cropping || edit ? full : pixels(photoCrop, full[2], full[3]);
  const crop = (b: Box) => pixels(b, full[2], full[3]);
  const fontTypes = choices.font_types ?? [];
  const fontLabelBySlug = useMemo(
    () => new Map(fontTypes.map(f => [f.slug, f.name_zh])),
    [fontTypes],
  );
  const activeCategories = edits.category_slugs ?? suggestions.category_slugs ??
    (suggestions.category_slug ? [suggestions.category_slug] : []);
  const contextCategories = choices.categories.filter(c => c.group_kind !== "craft");
  const craftCategories = choices.categories.filter(c => c.group_kind === "craft");

  function getBoxQuality(b: Box): CropQuality {
    const [x, y, w, h] = crop(b);
    if (Math.min(w, h) < LOW_RES_PX || typeof document === "undefined") {
      return evaluateCropQuality(w, h);
    }
    const key = `${x},${y},${w},${h}`;
    let variance = blurCache.current.get(key);
    if (variance === undefined) {
      try {
        const canvas = blurCanvas.current ?? (blurCanvas.current = document.createElement("canvas"));
        canvas.width = BLUR_SAMPLE_SIZE;
        canvas.height = BLUR_SAMPLE_SIZE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(photo, x, y, w, h, 0, 0, BLUR_SAMPLE_SIZE, BLUR_SAMPLE_SIZE);
          const data = ctx.getImageData(0, 0, BLUR_SAMPLE_SIZE, BLUR_SAMPLE_SIZE).data;
          variance = computeNormalizedLaplacianVariance(data, BLUR_SAMPLE_SIZE, BLUR_SAMPLE_SIZE);
        } else {
          variance = null;
        }
      } catch {
        variance = null;
      }
      blurCache.current.set(key, variance);
    }
    return evaluateCropQuality(w, h, variance);
  }

  const qualityById = useMemo(() => {
    const map = new Map<number, CropQuality>();
    for (const b of selected) map.set(b.id, getBoxQuality(b));
    return map;
  }, [photo, full, selected]);

  const editQuality = edit ? getBoxQuality(edit) : null;
  const warnedCount = selected.filter(b => qualityById.get(b.id)?.badge != null).length;
  const severeCount = selected.filter(b => qualityById.get(b.id)?.level === "very-low-res").length;
  const cameraSummary = formatCameraSummary(suggestions.camera ?? null);
  const cityInput = edits.city ?? suggestions.city ?? "";
  const cityQuery = cityInput.trim().toLowerCase();
  const cityMatches = cityOpen
    ? choices.cities
        .filter(
          c =>
            c.name !== c.en &&
            (!cityQuery ||
              c.label.toLowerCase().includes(cityQuery) ||
              c.name.toLowerCase().includes(cityQuery) ||
              c.en.toLowerCase().includes(cityQuery) ||
              c.aliases?.some(a => a.toLowerCase().includes(cityQuery))),
        )
        .slice(0, 8)
    : [];

  useEffect(() => {
    if (!requiredCrop) return;
    setPhotoCrop(curr => (isCropped(curr) ? clampCropToRequired(curr, requiredCrop) : curr));
  }, [requiredCrop?.x, requiredCrop?.y, requiredCrop?.w, requiredCrop?.h]);

  async function runAi(targetCrop: Rect) {
    if (!choices.ai.enabled) return;
    aiAbort.current?.abort();
    const controller = new AbortController();
    aiAbort.current = controller;
    setMessage(null);
    try {
      const frame = pixels(targetCrop, full[2], full[3]);
      const body = await encode(draw(photo, frame, 1920), "image/jpeg");
      const response = await fetch("/api/collect/characters", {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body,
        signal: controller.signal,
      });
      if (response.status === 429) {
        const err = new Error("quota");
        err.name = "QuotaExceeded";
        throw err;
      }
      if (response.status === 401) {
        const err = new Error("auth");
        err.name = "Unauthorized";
        throw err;
      }
      if (!response.ok) throw new Error();
      const { boxes: results, category_slugs, category_slug } = await response.json() as {
        boxes: Suggestion[];
        category_slugs?: string[];
        category_slug?: string;
      };
      if (controller.signal.aborted) return;
      const incomingCats = Array.isArray(category_slugs) && category_slugs.length > 0
        ? category_slugs
        : category_slug
          ? [category_slug]
          : [];
      if (incomingCats.length > 0) {
        setSuggestions(prev => ({ ...prev, category_slugs: incomingCats, category_slug: incomingCats[0] }));
      }
      const mapped = results.map(b => ({ ...b, ...unmapRectFromCrop(b, targetCrop) }));
      // The scan was started on targetCrop; keep only boxes still inside the crop the user has now.
      const kept = mapped.filter(b => centerInCrop(b, photoCropRef.current));
      // Don't auto-select if the collector already has boxes selected or started drawing.
      const incoming = initialSuggestions(kept, nextId.current === 1)
        .map(b => ({ ...b, id: nextId.current++, raw: b.text, vision: true }));
      originalBoxes.current = incoming;
      setBoxes(previous => [...previous, ...incoming]);
      setMessage(kept.length ? "" : results.length
        ? "裁切範圍內找不到文字，請直接在相片上拖曳框選。"
        : "找不到文字，請直接在相片上拖曳框選。");
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (err instanceof Error && err.name === "QuotaExceeded") {
        setMessage(`今日 AI 辨識額度已滿（${choices.ai.limit} 次），你仍可自行畫框並標註。`);
      } else if (err instanceof Error && err.name === "Unauthorized") {
        setMessage("登入已過期，請重新整理並登入。");
      } else {
        setMessage("暫時無法提供建議。你仍可自行畫框並標註。");
      }
    }
  }

  useEffect(() => {
    if (!saving) return;
    window.addEventListener("beforeunload", warnIfSaving);
    const header = document.querySelector(".site-header");
    header?.setAttribute("inert", "");
    saveLock.current?.focus();
    return () => {
      window.removeEventListener("beforeunload", warnIfSaving);
      header?.removeAttribute("inert");
    };
  }, [saving]);

  useEffect(() => {
    if (draft) return;
    const controller = new AbortController();
    photoMetadata(source).then(metadata => {
      if (!controller.signal.aborted) setSuggestions(prev => ({ ...prev, ...metadata }));
    });
    if (choices.ai.enabled) void runAi(FULL_RECT);
    return () => {
      controller.abort();
      aiAbort.current?.abort();
    };
  }, [photo, full, source, choices.ai.enabled, draft]);

  function field(name: "city" | "date_photographed" | "category_slug") {
    return {
      name,
      value: edits[name] ?? suggestions[name] ?? "",
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setEdits({ ...edits, [name]: event.target.value }),
    };
  }

  function select(ids: number[], toggle: boolean) {
    setStatus("");
    setBoxes(all => all.map(b => ids.includes(b.id) ? { ...b, selected: !toggle || !b.selected } : b));
  }

  function changePhoto() {
    const fields = new FormData(form.current!);
    const defaultCats = (suggestions.category_slugs ?? (suggestions.category_slug ? [suggestions.category_slug] : [])).join(",");
    const currentCats = activeCategories.join(",");
    const defaults: Record<string, string> = {
      city: suggestions.city ?? "",
      city_key: suggestions.city_key ?? matchCity(suggestions.city ?? "", choices.cities)?.key ?? "",
      date_photographed: suggestions.date_photographed ?? "",
      licence_slug: defaultLicence,
      lat: !dropGps && suggestions.latitude != null ? String(suggestions.latitude) : "",
      lng: !dropGps && suggestions.longitude != null ? String(suggestions.longitude) : "",
    };
    const changed = [...fields].some(([key, value]) => key !== "rights" && key !== "category_slug" && value !== (defaults[key] ?? ""))
      || currentCats !== defaultCats
      || dropGps
      || isCropped(photoCrop)
      || hasBoxChanges(originalBoxes.current, boxes, edit);
    if (changed && !window.confirm("更換相片會捨棄目前的修改。確定要更換嗎？")) return;
    change();
  }

  function back() {
    setEdit(undefined);
    setStatus("");
  }

  function glyphReady(text: string) {
    const trimmed = text.trim();
    return !!trimmed && Array.from(trimmed).length === 1;
  }

  function commitEdit(draft = edit) {
    if (!draft || !glyphReady(draft.text)) return;
    const next = { ...draft, text: draft.text.trim() };
    const nextBoxes = boxes.some(b => b.id === draft.id)
      ? boxes.map(b => b.id === draft.id ? next : b)
      : [...boxes, next];
    setBoxes(nextBoxes);
    return nextBoxes;
  }

  function openGlyph(box: Box) {
    let list = boxes;
    if (edit && edit.id !== box.id) {
      const committed = commitEdit();
      if (!committed) return;
      list = committed;
    }
    setCropping(false);
    setEdit(list.find(b => b.id === box.id) ?? box);
  }

  function stepGlyph(step: -1 | 1) {
    if (!edit) return;
    const nextBoxes = commitEdit();
    if (!nextBoxes) return;
    const neighbor = selectedNeighbor(nextBoxes.filter(b => b.selected), edit.id, step);
    if (neighbor) setEdit(neighbor);
  }

  function finish() {
    if (!edit) return;
    const nextBoxes = commitEdit();
    if (!nextBoxes) return;
    const neighbor = selectedNeighbor(nextBoxes.filter(b => b.selected), edit.id, 1);
    if (neighbor) setEdit(neighbor);
    else back();
  }

  useLayoutEffect(() => {
    const tray = trayRef.current;
    if (!tray) {
      trayNode.current = null;
      return;
    }
    if (tray !== trayNode.current) {
      trayNode.current = tray;
      tray.scrollTop = trayScroll.current.top;
      tray.scrollLeft = trayScroll.current.left;
    }
    if (!edit) return;
    const item = tray.querySelector<HTMLElement>(`[data-id="${edit.id}"]`);
    if (!item) return;
    const trayBox = tray.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    if (itemBox.top < trayBox.top) tray.scrollTop -= trayBox.top - itemBox.top;
    else if (itemBox.bottom > trayBox.bottom) tray.scrollTop += itemBox.bottom - trayBox.bottom;
    if (itemBox.left < trayBox.left) tray.scrollLeft -= trayBox.left - itemBox.left;
    else if (itemBox.right > trayBox.right) tray.scrollLeft += itemBox.right - trayBox.right;
  }, [edit?.id, selected.length]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || edit || cropping) return;
    if (!selected.length || selected.length > 40) return setStatus("請選取 1 至 40 個字。");
    const invalid = selected.find(b => !/^\p{Script=Han}\p{Variation_Selector}?$/u.test(b.text));
    if (invalid) {
      setEdit(invalid);
      return setStatus("請輸入一個漢字，或返回相片取消選取。");
    }
    const data = new FormData(event.currentTarget);

    setSaving(true);
    setExisting("");
    setStatus("正在處理你的相片，請稍候，請勿關閉或離開此頁面。");
    let leaving = false;
    try {
      // Export cropped photo (capped at 2400px) and compute occurrence bboxes in the exported image's space.
      const exportFrame = pixels(photoCrop, full[2], full[3]);
      const originalCanvas = draw(photo, exportFrame, MAX_ORIGINAL_EDGE);
      const groups = [...new Set(selected.map(b => b.group))];
      const occurrences = selected.map(b => ({
        label: b.text,
        ocr_raw_char: b.raw ?? "",
        bbox: pixels(remapRectToCrop(b, photoCrop), originalCanvas.width, originalCanvas.height),
        cluster_id: groups.indexOf(b.group),
        cluster_label: b.group ?? "",
        box_source: b.vision ? "vision" : null,
        font_type: b.font_type ?? null,
      }));
      data.set("occurrences", JSON.stringify(occurrences));
      if (suggestions.camera) {
        data.set("metadata_json", JSON.stringify(suggestions.camera));
      }
      data.set("original", await encode(originalCanvas, "image/jpeg"), "original.jpg");
      data.set("thumb", await encode(draw(originalCanvas, [0, 0, originalCanvas.width, originalCanvas.height], 800), "image/jpeg"), "thumb.jpg");
      // Slice character crops directly from the native photo to preserve full sensor resolution.
      for (const b of selected) {
        data.append("crop", await encode(draw(photo, crop(b), MAX_CROP_EDGE), "image/jpeg"), "crop.jpg");
      }
      const response = await fetch(draft ? `/api/photos/${draft.id}` : "/api/collect", {
        method: draft ? "PATCH" : "POST",
        body: data,
      });
      if (response.status === 401) return setStatus("登入已過期，請重新整理並登入。");
      if (response.status === 413) return setStatus("相片與裁切超過限制。請減少裁切或使用較小的相片。");
      if (response.status === 429) return setStatus("今日上載額度已滿，請明天再試。");
      if (response.status === 400) return setStatus((await response.text()) || "請檢查相片、文字標註和授權。");
      if (!response.ok && response.status !== 409) throw new Error();
      const result = await response.json();
      if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") throw new Error();
      if (response.status === 409) {
        setExisting(result.id);
        return setStatus("這張相片已在檔案中。沒有作出任何更改。");
      }
      if ("status" in result && result.status === "pending") {
        setStatus("已收到你的投稿，審核後將公開顯示。");
        return;
      }
      leaving = true;
      leaveToPhoto(window, result.id);
    } catch {
      setStatus(draft ? "無法儲存。你的選取仍在。請再試一次。" : "無法發佈。你的選取仍在。請再試一次。");
    } finally {
      if (!leaving) setSaving(false);
    }
  }

  return <>
    {saving && createPortal(
      <div
        ref={saveLock}
        className="save-lock"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="save-lock-msg"
        tabIndex={-1}
      >
        <p id="save-lock-msg">正在處理你的相片，請稍候，請勿關閉或離開此頁面。</p>
      </div>,
      document.body,
    )}
    <div className="section-heading">
      <h1 className="sr-only">{draft ? "編輯相片" : "收集文字"}</h1>
      {draft ? (
        <a href={`/photos/${draft.id}`}>← 返回相片</a>
      ) : (
        <button onClick={changePhoto} disabled={saving}>更換相片</button>
      )}
    </div>
    <div className="editor" inert={saving} onKeyDown={e => {
      if (edit && e.key === "Escape" && !e.nativeEvent.isComposing) back();
    }}>
      <PhotoBoard
        ratio={displayFrame[2] / displayFrame[3]}
        boxes={boxes}
        edit={edit}
        photoCrop={photoCrop}
        cropping={cropping}
        requiredCrop={requiredCrop}
        onEdit={b => { setCropping(false); setEdit(b); }}
        onSelect={select}
        onAdd={rect => {
          setCropping(false);
          setEdit({ ...rect, id: nextId.current++, text: "", selected: true });
        }}
        onCropStart={() => { setEdit(undefined); setCropping(true); }}
        onCropChange={setPhotoCrop}
        onCropDone={() => setCropping(false)}
        onCropReset={() => setPhotoCrop(FULL_RECT)}
      >
        <Preview photo={photo} frame={displayFrame} />
      </PhotoBoard>
      <aside className={`review${edit ? " is-editing" : ""}`}>
        <p role="status" className={recognizing ? "recognizing" : undefined}>
          {recognizing ? <strong>正在辨識文字…</strong> : message}
        </p>
        {choices.ai.enabled && <p className="fine">AI 辨識結果僅供參考，請核對結果。</p>}
        {edit && <div className="adjust">
          <h2>編輯單字{editIndex >= 0 ? ` · ${editIndex + 1} / ${selected.length}` : ""}</h2>
          <Preview photo={photo} frame={crop(edit)} small />
          <div className="adjust-fields">
            <label>文字<input value={edit.text} placeholder="輸入一個漢字"
              onChange={e => {
                const val = e.target.value;
                const composing = (e.nativeEvent as InputEvent).isComposing;
                setEdit({ ...edit, text: composing ? val : (Array.from(val.trimStart())[0] ?? "") });
              }}
              onCompositionEnd={e => {
                setEdit({ ...edit, text: Array.from(e.currentTarget.value.trim())[0] ?? "" });
              }}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) finish(); }} /></label>
            {fontTypes.length > 0 && (
              <fieldset className="categories adjust-fonts">
                <legend>字體</legend>
                {fontTypes.map(f => {
                  const on = edit.font_type === f.slug;
                  return (
                    <button
                      key={f.slug}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          font_type: on ? undefined : (f.slug as FontTypeSlug),
                        })
                      }
                    >
                      {f.name_zh}
                    </button>
                  );
                })}
              </fieldset>
            )}
            {editQuality?.message && (
              <p className={`quality-note is-${editQuality.level}`}>
                {editQuality.message}
              </p>
            )}
          </div>
          <div className="actions">
            <button type="button" onClick={back}>← 返回</button>
            <button type="button" onClick={() => stepGlyph(-1)}
              disabled={!glyphReady(edit.text) || !selectedNeighbor(selected, edit.id, -1)}>上一個</button>
            <button type="button" onClick={() => stepGlyph(1)}
              disabled={!glyphReady(edit.text) || !selectedNeighbor(selected, edit.id, 1)}>下一個</button>
            <button type="button" className="primary" onClick={finish}
              disabled={!glyphReady(edit.text)}>完成</button>
          </div>
        </div>}
        {recognizing && !selected.length && !edit ? (
          <div className="tray skeleton-tray" aria-hidden="true"><i /><i /><i /></div>
        ) : <>
          <div className="tray-heading">
            <h2 aria-live="polite">已選文字 · {selected.length}</h2>
            {!!selected.length && <button type="button" onClick={() => {
              setBoxes(boxes.map(b => ({ ...b, selected: false })));
              if (edit) back();
            }}>清除選取</button>}
          </div>
          {selected.length ? (
            <div className="tray" ref={trayRef} onScroll={e => {
              trayScroll.current = { top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft };
            }}>
              {selected.map(b => {
                const item = edit?.id === b.id ? edit : b;
                const q = qualityById.get(b.id);
                const fontLabel = item.font_type ? fontLabelBySlug.get(item.font_type) : null;
                return (
                  <div key={b.id} className={`tray-item${edit?.id === b.id ? " is-editing" : ""}`} data-id={b.id}>
                    <button type="button" className="tray-edit" onClick={() => openGlyph(b)}
                      aria-label={`編輯 ${item.text || "未辨識"} · ${b.id}`}
                      aria-current={edit?.id === b.id ? "true" : undefined}>
                      <Preview photo={photo} frame={crop(item)} small />
                      {q?.badge && (
                        <span className={`tray-quality is-${q.level}`} title={q.message ?? undefined}>
                          {q.badge}
                        </span>
                      )}
                      <span className="tray-label">{item.text || "？"}
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 20h4l11-11-4-4L4 16v4Z" />
                          <path d="M13 7l4 4" />
                        </svg>
                      </span>
                      {fontLabel && <small className="tray-font">{fontLabel}</small>}
                    </button>
                    <button
                      type="button"
                      className="tray-remove"
                      aria-label={`取消選取 ${item.text || "未辨識"}`}
                      title="取消選取"
                      onClick={() => {
                        select([b.id], true);
                        if (edit?.id === b.id) back();
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          ) : !edit ? (
            <div className="empty-tray">
              <p>直接在相片上拖曳框選文字，或使用 AI 自動辨識。</p>
              {choices.ai.enabled && (
                <button type="button" onClick={() => void runAi(photoCrop)} disabled={recognizing}>
                  {isCropped(photoCrop) ? "AI 辨識裁切範圍" : "AI 重新辨識"}
                </button>
              )}
            </div>
          ) : null}
        </>}
        <form ref={form} hidden={!!edit} onSubmit={save}>
          {draft?.country ? <input type="hidden" name="country" value={draft.country} /> : null}
          <div className="details">
            <div className="city-field">
              <label>城市<input name="city" maxLength={100} placeholder="選填" autoComplete="off"
                value={cityInput}
                onFocus={() => setCityOpen(true)}
                onBlur={() => setTimeout(() => setCityOpen(false), 120)}
                onChange={e => {
                  const hit = matchCity(e.target.value, choices.cities);
                  setEdits({ ...edits, city: hit?.name ?? e.target.value, city_key: hit?.key ?? "" });
                  setCityOpen(true);
                }} /></label>
              <input type="hidden" name="city_key" value={edits.city_key ?? suggestions.city_key
                ?? matchCity(cityInput, choices.cities)?.key ?? ""} />
              {cityMatches.length > 0 && (
                <ul className="city-menu" role="listbox" aria-label="城市建議">
                  {cityMatches.map(c => (
                    <li key={c.key}>
                      <button type="button" onMouseDown={e => {
                        e.preventDefault();
                        setEdits({ ...edits, city: c.name, city_key: c.key });
                        setCityOpen(false);
                      }}>
                        <span>{c.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {suggestions.latitude != null && suggestions.longitude != null && (
              dropGps ? (
                <div className="gps-row">
                  <button type="button" onClick={() => setDropGps(false)}>恢復精確位置</button>
                </div>
              ) : <>
                <PlaceMap lat={suggestions.latitude} lng={suggestions.longitude} label={edits.city ?? suggestions.city} />
                <input type="hidden" name="lat" value={suggestions.latitude} />
                <input type="hidden" name="lng" value={suggestions.longitude} />
                <div className="gps-row">
                  <button type="button" onClick={() => setDropGps(true)}>移除精確位置</button>
                </div>
              </>
            )}
            <label>拍攝日期<input type="date" {...field("date_photographed")} /></label>
            {cameraSummary.length > 0 && (
              <p className="exif-note">相片資訊：{cameraSummary.join(" · ")}</p>
            )}
            <fieldset className="categories">
              <legend>類別（可多選）</legend>
              {activeCategories.map(slug => (
                <input key={slug} type="hidden" name="category_slug" value={slug} />
              ))}
              <div className="category-group">
                {contextCategories.map(c => {
                  const on = activeCategories.includes(c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        const next = on
                          ? activeCategories.filter(s => s !== c.slug)
                          : activeCategories.length < 4
                            ? [...activeCategories, c.slug]
                            : activeCategories;
                        setEdits({ ...edits, category_slugs: next, category_slug: next[0] ?? "" });
                      }}
                    >
                      {c.name_zh}
                    </button>
                  );
                })}
              </div>
              {craftCategories.length > 0 && (
                <div className="category-group">
                  {craftCategories.map(c => {
                    const on = activeCategories.includes(c.slug);
                    return (
                      <button
                        key={c.slug}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          const next = on
                            ? activeCategories.filter(s => s !== c.slug)
                            : activeCategories.length < 4
                              ? [...activeCategories, c.slug]
                              : activeCategories;
                          setEdits({ ...edits, category_slugs: next, category_slug: next[0] ?? "" });
                        }}
                      >
                        {c.name_zh}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <fieldset className="licence">
              <legend>授權</legend>
              {choices.licences.map(l => <label key={l.slug}>
                <input type="radio" name="licence_slug" value={l.slug} defaultChecked={l.slug === (draft?.licence || defaultLicence)} />
                <span>{licenceLabel[l.slug] ?? l.name}
                  {licenceHint[l.slug] && <small>{licenceHint[l.slug]}</small>}
                </span>
              </label>)}
            </fieldset>
          </div>
          {warnedCount > 0 && (
            <p className={severeCount > 0 ? "quality-summary is-very-low-res" : "quality-summary"}>
              {severeCount > 0
                ? `提示：有 ${severeCount} 個字裁切像素過低（低於 64 px），放大後會較模糊；你仍可照常提交。`
                : `提示：有 ${warnedCount} 個字解像度偏低或可能失焦；點選縮圖可檢視尺寸，仍可照常提交。`}
            </p>
          )}
          <div className="submit-bar">
            <button className="primary" disabled={saving || !selected.length}>
              {saving ? (draft ? "正在儲存…" : "正在提交…") : draft ? "儲存修改" : `提交 ${selected.length} 個字 →`}
            </button>
          </div>
        </form>
        <p role="status">{status}{existing && <a href={`/photos/${existing}`}> 查看相片 →</a>}</p>
      </aside>
    </div>
  </>;
}

export default function Collect() {
  const [photo, setPhoto] = useState<{ image: HTMLImageElement; source: File }>();
  const [draft, setDraft] = useState<EditDraft>();
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [suspended, setSuspended] = useState(false);
  const [choices, setChoices] = useState<Choices>();
  const picker = useRef<HTMLInputElement>(null);

  async function open(source: File) {
    setStatus("正在開啟相片……");
    const image = new Image();
    image.src = URL.createObjectURL(source);
    try {
      await image.decode();
      setPhoto({ image, source });
      setStatus("");
    } catch {
      setStatus("無法開啟這張相片。請使用 JPEG、PNG 或 WebP。");
    } finally {
      URL.revokeObjectURL(image.src);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setChoices(undefined);
    setPhoto(undefined);
    setDraft(undefined);
    setStatus("已登出。");
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (authError) {
      setStatus(authErrorLabel[authError] ?? "Google 登入失敗，請稍後再試。");
    }
    fetch("/api/collect").then(async response => {
      const body = await response.json().catch(() => null) as
        | ({ user: null; authConfigured?: boolean } | { user: UserInfo } & Partial<Choices>)
        | null;
      if (response.status === 403 && body?.user?.status === "suspended") {
        setSuspended(true);
        return;
      }
      if (!response.ok || !body) throw new Error();
      if (!body.user) {
        setAuthConfigured(Boolean("authConfigured" in body && body.authConfigured));
        return;
      }
      setChoices(body as Choices);
      const editId = params.get("edit");
      if (!editId) return;
      if (!/^[0-9a-f]{16}$/.test(editId)) {
        setStatus("找不到這張相片。");
        return;
      }
      const editRes = await fetch(`/api/photos/${editId}`);
      if (editRes.status === 401) {
        setStatus("登入已過期，請重新整理並登入。");
        return;
      }
      if (!editRes.ok) {
        setStatus(editRes.status === 403 ? "你沒有權限編輯這張相片。" : "找不到這張相片。");
        return;
      }
      try {
        const payload: unknown = await editRes.json();
        if (!isEditPayload(payload)) throw new Error();
        const imageRes = await fetch(payload.original_url);
        if (!imageRes.ok) throw new Error();
        const blob = await imageRes.blob();
        const source = new File([blob], "original.jpg", { type: blob.type || "image/jpeg" });
        const image = new Image();
        const url = URL.createObjectURL(source);
        image.src = url;
        try {
          await image.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
        // shortcut: edit recrops the published JPEG, keep the camera original if uncrop is required.
        setDraft(draftFromPayload(payload, image.naturalWidth, image.naturalHeight));
        setPhoto({ image, source });
      } catch {
        setStatus("無法開啟這張相片。");
      }
    }).catch(() => setStatus("暫時無法連線。請重新載入頁面再試。"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <main className="collect">
      <h1 className="sr-only">收集文字</h1>
      <p>載入中……</p>
    </main>;
  }

  if (suspended) {
    return <main className="collect">
      <h1 className="sr-only">收集文字</h1>
      <section className="choose-photo">
        <div>
          <h2>帳戶已停用</h2>
          <p>此帳戶目前無法上載相片。如有疑問請聯絡管理員。</p>
          <button onClick={logout}>登出</button>
        </div>
      </section>
    </main>;
  }

  if (!choices) {
    return <main className="collect">
      <h1 className="sr-only">收集文字</h1>
      <section className="choose-photo">
        <div>
          <h2>登入後即可分享你發現的文字</h2>
          <p>使用 Google 帳戶登入，即可上載街頭招牌、店舖字樣與日常文字，一同豐富字景檔案。</p>
          {authConfigured ? (
            <a className="primary-link" href="/api/auth/google">使用 Google 登入 →</a>
          ) : (
            <p className="fine">目前環境尚未設定 Google OAuth（請在 `.dev.vars` 或 Cloudflare Secrets 設定 `GOOGLE_CLIENT_ID` 與 `GOOGLE_CLIENT_SECRET`）。</p>
          )}
          <p role="status">{status}</p>
        </div>
      </section>
    </main>;
  }

  return <main className="collect">
    {photo ? <Workspace photo={photo.image} source={photo.source} choices={choices} draft={draft} change={() => {
      setPhoto(undefined);
      setDraft(undefined);
      window.history.replaceState(null, "", "/collect");
    }} /> : <>
      <h1 className="sr-only">收集文字</h1>
      <section className="choose-photo">
        <div>
          <h2>分享你發現的文字</h2>
          <p>收錄街頭招牌與日常文字。歡迎上傳書法、手寫字、舊印刷體、早期霓虹燈字及美術設計字；現代通用電腦字體恕不收錄。</p>
          <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp"
            onChange={e => { if (e.target.files?.[0]) open(e.target.files[0]); e.target.value = ""; }} />
          <button disabled={status === "正在開啟相片……"} className="primary" onClick={() => picker.current?.click()}>揀選相片 ↗</button>
          <p className="fine">上載相片後，AI 會自動辨識當中的文字。經你確認後，這些文字便會收錄到本站的字體檔案中。AI 辨識結果僅供參考，請核對結果。</p>
          <p className="fine">系統亦會自動讀取相片的 EXIF 資料（拍攝日期、相機資訊及 GPS 位置）。</p>
          {!choices.ai.unlimited && (
            <p className="fine">{`今日 AI 額度：${choices.ai.used}/${choices.ai.limit}`}</p>
          )}
          <p role="status">{status}</p>
        </div>
      </section>
    </>}
  </main>;
}
