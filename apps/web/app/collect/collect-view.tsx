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
  readingOrder,
  remapRectToCrop,
  selectedNeighbor,
  unmapRectFromCrop,
  unionRect,
  visibleAt,
  withoutDuplicates,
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
import { licenceLabel, localeHref, localizedName, t, type Locale } from "@/lib/i18n";
import PlaceMap from "../place-map";
import PhotoBoard from "./photo-board";
import "./collect.css";

type UserInfo = { id: string; display_name: string; role: string; status: string };
type AiInfo = { enabled: boolean; unlimited: boolean; limit: number; used: number };
type Choices = {
  user: UserInfo;
  categories: { slug: string; name_zh: string; name_en?: string; group_kind?: string }[];
  font_types?: { slug: string; name_zh: string; name_en?: string }[];
  licences: { slug: string; name: string }[];
  cities: City[];
  calligraphers?: string[];
  ai: AiInfo;
};

type EditorMode = "edit" | "suggest" | "review";

type EditPayload = {
  id: string;
  contributor_id?: string | null;
  original_url: string;
  city: string | null;
  city_key: string | null;
  country: string | null;
  date_photographed: string | null;
  calligrapher?: string | null;
  category_slug: string | null;
  category_slugs?: string[];
  licence_slug: string;
  status?: string;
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
  calligrapher: string;
  metadata: PhotoMetadata;
  boxes: Box[];
  status: string;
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
    status: payload.status ?? "published",
    licence: payload.licence_slug,
    country: payload.country ?? "",
    calligrapher: payload.calligrapher ?? "",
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
        raw: o.ocr_raw_char ?? "",
        selected: true,
        seq: i,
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
const VISION_PREVIEW_EDGE = 1600;

const defaultLicence = "cc-by-nc-4.0";
function qualityCopy(level: CropQuality["level"], locale: Locale) {
  if (level === "very-low-res") return { badge: t(locale, "quality.tooSmall"), message: t(locale, "quality.tooSmallMsg") };
  if (level === "low-res") return { badge: t(locale, "quality.lowRes"), message: t(locale, "quality.lowResMsg") };
  if (level === "blurry") return { badge: t(locale, "quality.blurry"), message: t(locale, "quality.blurryMsg") };
  return { badge: null, message: null };
}

function cityDisplay(city: City, locale: Locale) {
  return locale === "en" ? city.en : city.label;
}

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

function encode(canvas: HTMLCanvasElement, type: string, quality = 0.92) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("Could not prepare image")), type, quality,
  ));
}

function Preview({ photo, frame, small = false, locale = "zh-Hant" }: { photo: HTMLImageElement; frame: Frame; small?: boolean; locale?: Locale }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [x, y, w, h] = frame;
  useEffect(() => {
    draw(photo, [x, y, w, h], small ? 360 : MAX_ORIGINAL_EDGE, ref.current!);
  }, [photo, x, y, w, h, small]);
  return <canvas ref={ref} aria-label={small ? t(locale, "collect.previewCrop") : t(locale, "collect.previewSelect")} />;
}

function Elapsed({ since, locale }: { since: number; locale: Locale }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="elapsed">{t(locale, "collect.elapsed", { seconds })}</span>;
}

function Workspace({ photo, source, choices, change, draft, locale, mode = "edit", correctionId }: {
  photo: HTMLImageElement; source: File; choices: Choices; change: () => void; draft?: EditDraft; locale: Locale;
  mode?: EditorMode; correctionId?: number;
}) {
  const [suggestions, setSuggestions] = useState<PhotoMetadata>(draft?.metadata ?? {});
  const [edits, setEdits] = useState<PhotoMetadata>({});
  const [cityOpen, setCityOpen] = useState(false);
  const [calligrapherInput, setCalligrapherInput] = useState(draft?.calligrapher ?? "");
  const [calligrapherOpen, setCalligrapherOpen] = useState(false);
  const [dropGps, setDropGps] = useState(false);
  const [full] = useState<Frame>(() => [0, 0, photo.naturalWidth, photo.naturalHeight]);
  const [boxes, setBoxes] = useState<Box[]>(draft?.boxes ?? []);
  const [edit, setEdit] = useState<Box>();
  const [photoCrop, setPhotoCrop] = useState<Rect>(FULL_RECT);
  const photoCropRef = useRef(photoCrop);
  photoCropRef.current = photoCrop;
  const [cropping, setCropping] = useState(false);
  const [message, setMessage] = useState<string | null>(
    draft ? "" : choices.ai.enabled ? null : t(locale, "collect.aiDisabled"),
  );
  const recognizing = message === null;
  const [aiStartedAt, setAiStartedAt] = useState<number | null>(null);
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState("");
  // Continues across AI runs so a later run's boxes read after earlier ones.
  const nextSeq = useRef(draft?.boxes.length ?? 0);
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
  // Reading order, not AI confidence order, so the tray and Prev/Next follow the sign.
  const aspect = photo.naturalWidth / photo.naturalHeight;
  const inReadingOrder = (list: Box[]) => readingOrder(list.filter(b => b.selected), aspect);
  const selected = useMemo(() => inReadingOrder(boxes), [boxes, photo]);
  const editIndex = edit ? selected.findIndex(b => b.id === edit.id) : -1;
  const requiredCrop = unionRect(selected);
  const displayFrame: Frame = cropping || edit ? full : pixels(photoCrop, full[2], full[3]);
  const crop = (b: Box) => pixels(b, full[2], full[3]);
  const fontTypes = choices.font_types ?? [];
  const fontLabelBySlug = useMemo(
    () => new Map(fontTypes.map(f => [f.slug, localizedName(f, locale)])),
    [fontTypes, locale],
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
  const listedCity = (edits.city_key ?? suggestions.city_key)
    ? choices.cities.find(c => c.key === (edits.city_key ?? suggestions.city_key))
    : undefined;
  const cityInput = edits.city ?? (listedCity ? cityDisplay(listedCity, locale) : suggestions.city) ?? "";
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
  const calligrapherQuery = calligrapherInput.trim().toLowerCase();
  const calligrapherMatches = calligrapherOpen
    ? (choices.calligraphers ?? [])
        .filter(name => name !== calligrapherInput.trim() && (!calligrapherQuery || name.toLowerCase().includes(calligrapherQuery)))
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
    setAiStartedAt(Date.now());
    try {
      const frame = pixels(targetCrop, full[2], full[3]);
      const body = await encode(draw(photo, frame, VISION_PREVIEW_EDGE), "image/jpeg", 0.86);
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
      // The AI lists characters in reading order; remember it before ranking by confidence.
      const mapped = results.map(b => ({ ...b, ...unmapRectFromCrop(b, targetCrop), seq: nextSeq.current++ }));
      // The scan was started on targetCrop; keep only boxes still inside the crop the user has now.
      const kept = mapped.filter(b => centerInCrop(b, photoCropRef.current));
      // Skip boxes already on the photo (from an earlier run or drawn while waiting).
      const before = boxesRef.current;
      const fresh = withoutDuplicates(kept, before);
      const firstRun = before.length === 0;
      const incoming = initialSuggestions(fresh, true)
        .map(b => ({ ...b, id: nextId.current++, raw: b.text, vision: true }));
      // The first automatic run is the baseline for "unsaved changes"; later runs are edits.
      if (firstRun) originalBoxes.current = incoming;
      setBoxes(previous => [...previous, ...withoutDuplicates(incoming, previous)]);
      const picked = incoming.filter(b => b.selected).length;
      const small = incoming.filter(b => !b.selected && !visibleAt(b, 1)).length;
      setMessage(
        incoming.length
          ? t(locale, "collect.aiFound", { found: incoming.length, selected: picked })
            + (small ? t(locale, "collect.aiHiddenSmall", { count: small }) : "")
          : kept.length
            ? t(locale, "collect.aiNoNew")
            : results.length
              ? t(locale, "collect.noTextInCrop")
              : t(locale, "collect.noText"),
      );
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (err instanceof Error && err.name === "QuotaExceeded") {
        setMessage(t(locale, "collect.aiQuotaFull", { limit: choices.ai.limit }));
      } else if (err instanceof Error && err.name === "Unauthorized") {
        setMessage(t(locale, "collect.sessionExpired"));
      } else {
        setMessage(t(locale, "collect.aiUnavailable"));
      }
    }
  }

  function cancelAi() {
    aiAbort.current?.abort();
    aiAbort.current = null;
    setMessage(t(locale, "collect.aiCancelled"));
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
    if (changed && !window.confirm(t(locale, "collect.changePhotoConfirm"))) return;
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
    const neighbor = selectedNeighbor(inReadingOrder(nextBoxes), edit.id, step);
    if (neighbor) setEdit(neighbor);
  }

  function finish() {
    if (!edit) return;
    const nextBoxes = commitEdit();
    if (!nextBoxes) return;
    const neighbor = selectedNeighbor(inReadingOrder(nextBoxes), edit.id, 1);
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
    if (!selected.length || selected.length > 40) return setStatus(t(locale, "collect.needSelection"));
    const invalid = selected.find(b => !/^\p{Script=Han}\p{Variation_Selector}?$/u.test(b.text));
    if (invalid) {
      setEdit(invalid);
      return setStatus(t(locale, "collect.needHan"));
    }
    const data = new FormData(event.currentTarget);

    setSaving(true);
    setExisting("");
    setStatus(t(locale, "collect.processing"));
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
      const publishing = draft?.status === "draft"
        && event.nativeEvent instanceof SubmitEvent
        && event.nativeEvent.submitter instanceof HTMLButtonElement
        && event.nativeEvent.submitter.value === "1";
      if (publishing) data.set("publish", "1");
      if (mode === "suggest" && draft) {
        const response = await fetch(`/api/photos/${draft.id}/corrections`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            city: data.get("city"),
            city_key: data.get("city_key"),
            country: data.get("country"),
            date_photographed: data.get("date_photographed"),
            calligrapher: data.get("calligrapher"),
            category_slugs: data.getAll("category_slug"),
            lat: data.get("lat") ? Number(data.get("lat")) : null,
            lng: data.get("lng") ? Number(data.get("lng")) : null,
            occurrences,
          }),
        });
        if (response.status === 401) return setStatus(t(locale, "collect.sessionExpired"));
        if (response.status === 429) return setStatus(t(locale, "collect.pendingCap"));
        if (response.status === 409) return setStatus(t(locale, "collect.stale"));
        if (!response.ok) throw new Error();
        setStatus(t(locale, "collect.suggestionSent"));
        return;
      }
      const response = await fetch(
        mode === "review" && correctionId ? `/api/corrections/${correctionId}/approve` : draft ? `/api/photos/${draft.id}` : "/api/collect",
        {
          method: draft || mode === "review" ? (mode === "review" ? "POST" : "PATCH") : "POST",
          body: data,
        },
      );
      if (response.status === 401) return setStatus(t(locale, "collect.sessionExpired"));
      if (response.status === 413) return setStatus(t(locale, "collect.tooLarge"));
      if (response.status === 429) return setStatus(t(locale, "collect.uploadQuota"));
      if (response.status === 409 && mode === "review") return setStatus(t(locale, "collect.stale"));
      if (response.status === 400) return setStatus(locale === "en" ? t(locale, "collect.checkForm") : ((await response.text()) || t(locale, "collect.checkForm")));
      if (!response.ok && response.status !== 409) throw new Error();
      const result = await response.json();
      if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") throw new Error();
      if (response.status === 409) {
        setExisting(result.id);
        return setStatus(t(locale, "collect.duplicate"));
      }
      if ("status" in result && result.status === "pending") {
        setStatus(t(locale, "collect.pending"));
        return;
      }
      if (draft?.status === "draft" && (!("status" in result) || result.status !== "published")) {
        setStatus(t(locale, "collect.draftSaved"));
        return;
      }
      leaving = true;
      leaveToPhoto(window, result.id, localeHref(`/photos/${result.id}`, locale));
    } catch {
      setStatus(draft ? t(locale, "collect.saveFailed") : t(locale, "collect.publishFailed"));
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
        <p id="save-lock-msg">{t(locale, "collect.processing")}</p>
      </div>,
      document.body,
    )}
    <div className="section-heading">
      <h1 className="sr-only">{mode === "suggest" ? t(locale, "collect.suggestHeading") : mode === "review" ? t(locale, "collect.reviewHeading") : draft ? t(locale, "collect.editHeading") : t(locale, "collect.heading")}</h1>
      {draft && draft.status !== "draft" ? (
        <a href={localeHref(`/photos/${draft.id}`, locale)}>{t(locale, "collect.backPhoto")}</a>
      ) : draft ? null : (
        <button onClick={changePhoto} disabled={saving}>{t(locale, "collect.changePhoto")}</button>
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
        locale={locale}
      >
        <Preview photo={photo} frame={displayFrame} locale={locale} />
      </PhotoBoard>
      <aside className={`review${edit ? " is-editing" : ""}`}>
        {recognizing ? (
          <div role="status" className="recognizing">
            <strong>
              {t(locale, "collect.recognizing")}
              {aiStartedAt && <Elapsed since={aiStartedAt} locale={locale} />}
            </strong>
            <span>{t(locale, "collect.recognizingHint")}</span>
            <button type="button" onClick={cancelAi}>{t(locale, "collect.aiCancel")}</button>
          </div>
        ) : (
          <p role="status">{message}</p>
        )}
        {choices.ai.enabled && !recognizing && !edit && !cropping && isCropped(photoCrop) && selected.length > 0 && (
          <button type="button" className="ai-rerun" onClick={() => void runAi(photoCrop)}>
            {t(locale, "collect.aiCrop")}
          </button>
        )}
        {choices.ai.enabled && <p className="fine">{t(locale, "collect.aiDisclaimer")}</p>}
        {edit && <div className="adjust">
          <h2>{t(locale, "collect.editGlyph")}{editIndex >= 0 ? ` · ${editIndex + 1} / ${selected.length}` : ""}</h2>
          <Preview photo={photo} frame={crop(edit)} small locale={locale} />
          <div className="adjust-fields">
            <label>{t(locale, "collect.character")}<input value={edit.text} placeholder={t(locale, "collect.characterPlaceholder")}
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
                <legend>{t(locale, "collect.font")}</legend>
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
                      {localizedName(f, locale)}
                    </button>
                  );
                })}
              </fieldset>
            )}
            {editQuality?.message && (
              <p className={`quality-note is-${editQuality.level}`}>
                {qualityCopy(editQuality.level, locale).message}
              </p>
            )}
          </div>
          <div className="actions">
            <button type="button" onClick={back}>{t(locale, "collect.back")}</button>
            <button type="button" onClick={() => stepGlyph(-1)}
              disabled={!glyphReady(edit.text) || !selectedNeighbor(selected, edit.id, -1)}>{t(locale, "collect.prev")}</button>
            <button type="button" onClick={() => stepGlyph(1)}
              disabled={!glyphReady(edit.text) || !selectedNeighbor(selected, edit.id, 1)}>{t(locale, "collect.next")}</button>
            <button type="button" className="primary" onClick={finish}
              disabled={!glyphReady(edit.text)}>{t(locale, "collect.done")}</button>
          </div>
        </div>}
        {recognizing && !selected.length && !edit ? (
          <div className="tray skeleton-tray" aria-hidden="true"><i /><i /><i /></div>
        ) : <>
          <div className="tray-heading">
            <h2 aria-live="polite">{t(locale, "collect.selected", { count: selected.length })}</h2>
            {!!selected.length && <button type="button" onClick={() => {
              setBoxes(boxes.map(b => ({ ...b, selected: false })));
              if (edit) back();
            }}>{t(locale, "collect.clearSelection")}</button>}
          </div>
          {selected.length ? (
            <div className="tray" ref={trayRef} onScroll={e => {
              trayScroll.current = { top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft };
            }}>
              {selected.map(b => {
                const item = edit?.id === b.id ? edit : b;
                const q = qualityById.get(b.id);
                const qCopy = q ? qualityCopy(q.level, locale) : null;
                const fontLabel = item.font_type ? fontLabelBySlug.get(item.font_type) : null;
                return (
                  <div key={b.id} className={`tray-item${edit?.id === b.id ? " is-editing" : ""}`} data-id={b.id}>
                    <button type="button" className="tray-edit" onClick={() => openGlyph(b)}
                      aria-label={t(locale, "collect.editBox", { text: item.text || t(locale, "collect.unknownChar"), id: b.id })}
                      aria-current={edit?.id === b.id ? "true" : undefined}>
                      <Preview photo={photo} frame={crop(item)} small locale={locale} />
                      {qCopy?.badge && q && (
                        <span className={`tray-quality is-${q.level}`} title={qCopy.message ?? undefined}>
                          {qCopy.badge}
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
                      aria-label={t(locale, "collect.unselect", { text: item.text || t(locale, "collect.unknownChar") })}
                      title={t(locale, "collect.unselectTitle")}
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
              <p>{t(locale, "collect.emptyTray")}</p>
              {choices.ai.enabled && (
                <button type="button" onClick={() => void runAi(photoCrop)} disabled={recognizing}>
                  {isCropped(photoCrop) ? t(locale, "collect.aiCrop") : t(locale, "collect.aiAgain")}
                </button>
              )}
            </div>
          ) : null}
        </>}
        <form ref={form} hidden={!!edit} onSubmit={save}>
          {draft?.country ? <input type="hidden" name="country" value={draft.country} /> : null}
          <div className="details">
            <div className="city-field">
              <label>{t(locale, "collect.city")}<input name="city" maxLength={100} placeholder={t(locale, "collect.optional")} autoComplete="off"
                value={cityInput}
                onFocus={() => setCityOpen(true)}
                onBlur={() => setTimeout(() => setCityOpen(false), 120)}
                onChange={e => {
                  const hit = matchCity(e.target.value, choices.cities);
                  setEdits({ ...edits, city: hit ? cityDisplay(hit, locale) : e.target.value, city_key: hit?.key ?? "" });
                  setCityOpen(true);
                }} /></label>
              <input type="hidden" name="city_key" value={edits.city_key ?? suggestions.city_key
                ?? matchCity(cityInput, choices.cities)?.key ?? ""} />
              {cityMatches.length > 0 && (
                <ul className="city-menu" role="listbox" aria-label={t(locale, "collect.citySuggestions")}>
                  {cityMatches.map(c => (
                    <li key={c.key}>
                      <button type="button" onMouseDown={e => {
                        e.preventDefault();
                        setEdits({ ...edits, city: cityDisplay(c, locale), city_key: c.key });
                        setCityOpen(false);
                      }}>
                        <span>{cityDisplay(c, locale)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="city-field">
              <label>{t(locale, "collect.calligrapher")}<input name="calligrapher" maxLength={80} placeholder={t(locale, "collect.optional")} autoComplete="off"
                value={calligrapherInput}
                onFocus={() => setCalligrapherOpen(true)}
                onBlur={() => setTimeout(() => setCalligrapherOpen(false), 120)}
                onChange={e => {
                  setCalligrapherInput(e.target.value);
                  setCalligrapherOpen(true);
                }} /></label>
              {calligrapherMatches.length > 0 && (
                <ul className="city-menu" role="listbox" aria-label={t(locale, "collect.calligrapherSuggestions")}>
                  {calligrapherMatches.map(name => (
                    <li key={name}>
                      <button type="button" onMouseDown={e => {
                        e.preventDefault();
                        setCalligrapherInput(name);
                        setCalligrapherOpen(false);
                      }}>
                        <span>{name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {suggestions.latitude != null && suggestions.longitude != null && (
              dropGps ? (
                <div className="gps-row">
                  <button type="button" onClick={() => setDropGps(false)}>{t(locale, "collect.restoreGps")}</button>
                </div>
              ) : <>
                <PlaceMap lat={suggestions.latitude} lng={suggestions.longitude} label={edits.city ?? suggestions.city} locale={locale} />
                <input type="hidden" name="lat" value={suggestions.latitude} />
                <input type="hidden" name="lng" value={suggestions.longitude} />
                <div className="gps-row">
                  <button type="button" onClick={() => setDropGps(true)}>{t(locale, "collect.removeGps")}</button>
                </div>
              </>
            )}
            <label>{t(locale, "collect.date")}<input type="date" {...field("date_photographed")} /></label>
            {cameraSummary.length > 0 && (
              <p className="exif-note">{t(locale, "collect.cameraInfo", { summary: cameraSummary.join(" · ") })}</p>
            )}
            <fieldset className="categories">
              <legend>{t(locale, "collect.categories")}</legend>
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
                      {localizedName(c, locale)}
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
                        {localizedName(c, locale)}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <fieldset className="licence">
              <legend>{t(locale, "collect.licence")}</legend>
              {choices.licences.map(l => <label key={l.slug}>
                <input type="radio" name="licence_slug" value={l.slug} defaultChecked={l.slug === (draft?.licence || defaultLicence)} />
                <span>{licenceLabel(l.slug, locale) ?? l.name}
                  {(l.slug === "cc-by-4.0" || l.slug === "cc-by-nc-4.0" || l.slug === "all-rights-reserved") && (
                    <small>{t(locale, `licenceHint.${l.slug}`)}</small>
                  )}
                </span>
              </label>)}
            </fieldset>
          </div>
          {warnedCount > 0 && (
            <p className={severeCount > 0 ? "quality-summary is-very-low-res" : "quality-summary"}>
              {severeCount > 0
                ? t(locale, "collect.qualitySevere", { count: severeCount })
                : t(locale, "collect.qualityWarn", { count: warnedCount })}
            </p>
          )}
          <div className="submit-bar">
            {draft?.status === "draft" ? (
              <>
                <button type="submit" disabled={saving || !selected.length}>
                  {saving ? t(locale, "collect.saving") : t(locale, "collect.saveDraft")}
                </button>
                <button className="primary" type="submit" name="publish" value="1" disabled={saving || !selected.length}>
                  {saving ? t(locale, "collect.submitting") : t(locale, "collect.publish")}
                </button>
              </>
            ) : (
              <>
                <button className="primary" disabled={saving || !selected.length}>
                  {saving
                    ? (draft ? t(locale, "collect.saving") : t(locale, "collect.submitting"))
                    : mode === "suggest" ? t(locale, "collect.submitSuggestion")
                    : mode === "review" ? t(locale, "collect.approve")
                    : draft ? t(locale, "collect.save")
                    : t(locale, "collect.submit", { count: selected.length })}
                </button>
                {mode === "review" && correctionId ? (
                  <button type="button" disabled={saving} onClick={async () => {
                    const response = await fetch(`/api/corrections/${correctionId}/reject`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({}),
                    });
                    setStatus(response.ok ? t(locale, "collect.rejected") : t(locale, "collect.saveFailed"));
                  }}>{t(locale, "collect.reject")}</button>
                ) : null}
              </>
            )}
          </div>
        </form>
        <p role="status">{status}{existing && <a href={localeHref(`/photos/${existing}`, locale)}> {t(locale, "collect.viewPhoto")}</a>}</p>
      </aside>
    </div>
  </>;
}

export default function Collect({ locale }: { locale: Locale }) {
  const [photo, setPhoto] = useState<{ image: HTMLImageElement; source: File }>();
  const [draft, setDraft] = useState<EditDraft>();
  const [mode, setMode] = useState<EditorMode>("edit");
  const [correctionId, setCorrectionId] = useState<number>();
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [suspended, setSuspended] = useState(false);
  const [choices, setChoices] = useState<Choices>();
  const picker = useRef<HTMLInputElement>(null);

  async function open(source: File) {
    setStatus(t(locale, "collect.opening"));
    const image = new Image();
    image.src = URL.createObjectURL(source);
    try {
      await image.decode();
      setPhoto({ image, source });
      setStatus("");
    } catch {
      setStatus(t(locale, "collect.openFailed"));
    } finally {
      URL.revokeObjectURL(image.src);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setChoices(undefined);
    setPhoto(undefined);
    setDraft(undefined);
    setStatus(t(locale, "collect.loggedOut"));
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (authError) {
      setStatus(
        authError === "cancelled" || authError === "invalid_state" || authError === "suspended" || authError === "not_configured"
          ? t(locale, `collect.auth.${authError}`)
          : t(locale, "collect.authFailed"),
      );
    }
    async function openPayload(payload: EditPayload) {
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
    }
    Promise.all([fetch("/api/collect"), fetch("/api/collect/options")]).then(async ([response, optionsResponse]) => {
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
      const options = await optionsResponse.json().catch(() => null) as Partial<Choices> | null;
      if (!optionsResponse.ok || !options) throw new Error();
      setChoices({ ...body, ...options } as Choices);
      const reviewId = params.get("review");
      const suggestId = params.get("suggest");
      const editId = params.get("edit");
      const photoId = suggestId || editId;
      if (reviewId) {
        if (!/^[1-9]\d*$/.test(reviewId)) {
          setStatus(t(locale, "collect.photoMissing"));
          return;
        }
        const reviewRes = await fetch(`/api/corrections/${reviewId}`);
        if (!reviewRes.ok) {
          setStatus(t(locale, "collect.photoMissing"));
          return;
        }
        const review = await reviewRes.json() as { photo_id: string; payload: Partial<EditPayload>; stale?: boolean };
        if (review.stale) {
          setStatus(t(locale, "collect.stale"));
          return;
        }
        const editRes = await fetch(`/api/photos/${review.photo_id}`);
        if (!editRes.ok) {
          setStatus(t(locale, "collect.photoMissing"));
          return;
        }
        const payload = { ...(await editRes.json() as EditPayload), ...review.payload, id: review.photo_id };
        await openPayload(payload);
        setMode("review");
        setCorrectionId(Number(reviewId));
        return;
      }
      if (!photoId) return;
      if (!/^[0-9a-f]{16}$/.test(photoId)) {
        setStatus(t(locale, "collect.photoMissing"));
        return;
      }
      const editRes = await fetch(`/api/photos/${photoId}`);
      if (editRes.status === 401) {
        setStatus(t(locale, "collect.sessionExpired"));
        return;
      }
      if (!editRes.ok) {
        setStatus(editRes.status === 403 ? t(locale, "collect.editForbidden") : t(locale, "collect.photoMissing"));
        return;
      }
      try {
        const payload: unknown = await editRes.json();
        if (!isEditPayload(payload)) throw new Error();
        const user = body.user;
        const admin = user.role === "admin" || user.role === "founder";
        if (editId && payload.contributor_id && payload.contributor_id !== user.id && !admin) {
          setStatus(t(locale, "collect.editForbidden"));
          return;
        }
        if (suggestId && payload.contributor_id === user.id) {
          setStatus(t(locale, "collect.editForbidden"));
          return;
        }
        await openPayload(payload);
        setMode(suggestId ? "suggest" : "edit");
      } catch {
        setStatus(t(locale, "collect.openFailedShort"));
      }
    }).catch(() => setStatus(t(locale, "collect.offline")))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <main className="collect">
      <h1 className="sr-only">{t(locale, "collect.heading")}</h1>
      <p>{t(locale, "collect.loading")}</p>
    </main>;
  }

  if (suspended) {
    return <main className="collect">
      <h1 className="sr-only">{t(locale, "collect.heading")}</h1>
      <section className="choose-photo">
        <div>
          <h2>{t(locale, "collect.suspendedTitle")}</h2>
          <p>{t(locale, "collect.suspendedBody")}</p>
          <button onClick={logout}>{t(locale, "nav.signOut")}</button>
        </div>
      </section>
    </main>;
  }

  if (!choices) {
    return <main className="collect">
      <h1 className="sr-only">{t(locale, "collect.heading")}</h1>
      <section className="choose-photo">
        <div>
          <h2>{t(locale, "collect.signInTitle")}</h2>
          <p>{t(locale, "collect.signInBody")}</p>
          {authConfigured ? (
            <a className="primary-link" href="/api/auth/google">{t(locale, "collect.signIn")}</a>
          ) : (
            <p className="fine">{t(locale, "collect.oauthMissing")}</p>
          )}
          <p role="status">{status}</p>
        </div>
      </section>
    </main>;
  }

  return <main className="collect">
    {photo ? <Workspace photo={photo.image} source={photo.source} choices={choices} draft={draft} locale={locale} mode={mode} correctionId={correctionId} change={() => {
      setPhoto(undefined);
      setDraft(undefined);
      window.history.replaceState(null, "", localeHref("/collect", locale));
    }} /> : <>
      <h1 className="sr-only">{t(locale, "collect.heading")}</h1>
      <section className="choose-photo">
        <div>
          <h2>{t(locale, "collect.shareTitle")}</h2>
          <p>{t(locale, "collect.shareBody")}</p>
          <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp"
            onChange={e => { if (e.target.files?.[0]) open(e.target.files[0]); e.target.value = ""; }} />
          <button disabled={status === t(locale, "collect.opening")} className="primary" onClick={() => picker.current?.click()}>{t(locale, "collect.pickPhoto")}</button>
          <p className="fine">{t(locale, "collect.shareHint")}</p>
          <p className="fine">{t(locale, "collect.exifHint")}</p>
          {!choices.ai.unlimited && (
            <p className="fine">{t(locale, "collect.aiQuota", { used: choices.ai.used, limit: choices.ai.limit })}</p>
          )}
          <p role="status">{status}</p>
        </div>
      </section>
    </>}
  </main>;
}
