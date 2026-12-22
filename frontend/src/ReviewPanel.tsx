import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import * as api from "./api";
import { boxAt, limit } from "./editorGeometry";
import MaskSurface, { type SurfaceMask } from "./MaskSurface";
import { EditorDialog, SaveSessionDialog } from "./EditorDialogs";
import { NumberField } from "./NumberField";
import {
  applyPlan,
  contains,
  freeInterval,
  grantReady,
  inside,
  ordinaryChanges,
  protectedPayload,
  resizeTimedMask,
  stepHistory,
  type EditorDraft,
  type EditorMask,
  type Grant,
  type History,
  type Interval,
} from "./editorSession";
import { materialName, statusLabels } from "./materials";
import { ReviewDiagnostics, ReviewTimeline } from "./ReviewTimeline";
import {
  IconCheck,
  IconLock,
  IconDiscard,
  IconDraw,
  IconExpand,
  IconExport,
  IconFullscreen,
  IconKeyboard,
  IconLayout,
  IconMore,
  IconPause,
  IconPlay,
  IconRedo,
  IconSave,
  IconSelect,
  IconTrash,
  IconUndo,
  IconVolume,
} from "./EditorIcons";
import {
  FRAME_MS,
  JUMP_MS,
  SECOND_MS,
  SHIFT_MASK_MS,
  resolveShortcut,
  shortcutGroups,
  type ShortcutAction,
} from "./editorShortcuts";
import { Popover, Resizer } from "./editorLayout";
import { presets, useEditorLayout } from "./editorLayoutState";
import {
  activeEvents,
  isProtected,
  kinds,
  projectTimeline,
  seconds,
  type ReviewEvent,
  type Segment,
} from "./timelineProjection";

type Props = {
  job: api.Job;
  onUnauthorized: () => void;
  session?: api.AuthSession;
  onJobUpdated?: (job: api.Job) => void;
  extras?: React.ReactNode;
  lead?: React.ReactNode;
};
type Mask = EditorMask;
type AccessRequest = Interval & {
  id: string;
  segmentId: string;
  remove?: boolean;
  selection?: Interval;
};
type OriginalClip = { grant: Grant; url: string };
type CachedClip = { url: string; size: number; timer: number };
const MAX_MASKS = 100;
const MAX_CACHED_CLIPS = 3;
const MAX_CACHED_BYTES = 96 * 1024 * 1024;
const wallClock = () => Date.now();
const spatial = (event: ReviewEvent) =>
  !!event.bbox && event.kind !== "VOICE" && event.kind !== "AUDIO_PII";
const protectedSegment = (segment?: Segment | null) =>
  !!segment && isProtected(segment.events[0]);
const localKey = (id: string) => `local:${id}`;
const clampTime = (time: number, start: number, end: number) =>
  limit(Math.round(time), start, end);

export default function ReviewPanel(props: Props) {
  const { job, onUnauthorized } = props;
  const [report, setReport] = useState<api.Review | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    api
      .getReview(job.id, request.signal)
      .then((value) => {
        if (value.preview_url !== `/jobs/${encodeURIComponent(job.id)}/preview`)
          throw new Error("Nieprawidłowy adres chronionego podglądu.");
        if (!request.signal.aborted) setReport(value);
      })
      .catch((failure) => {
        if (request.signal.aborted) return;
        if (failure instanceof api.ApiError && failure.status === 401)
          onUnauthorized();
        else
          setError(
            failure instanceof Error
              ? failure.message
              : "Podgląd jest niedostępny.",
          );
      });
    return () => request.abort();
  }, [job.id, job.version, onUnauthorized, attempt]);
  if (error)
    return (
      <section className="review-panel">
        {props.lead && <div className="editor-top">{props.lead}</div>}
        <p className="form-error" role="alert">
          {error}
        </p>
        <button
          onClick={() => {
            setError("");
            setAttempt(attempt + 1);
          }}
        >
          Ponów pobranie podglądu
        </button>
      </section>
    );
  if (
    !report ||
    report.version !== job.version ||
    report.preview_url !== `/jobs/${encodeURIComponent(job.id)}/preview`
  )
    return (
      <>
        {props.lead && <div className="editor-top">{props.lead}</div>}
        <section role="status">Wczytywanie chronionego podglądu…</section>
      </>
    );
  return (
    <Editor key={`${job.id}:${report.version}`} {...props} report={report} />
  );
}

function Editor({
  job,
  session,
  onUnauthorized,
  onJobUpdated,
  extras,
  lead,
  report,
}: Props & { report: api.Review }) {
  const [initial] = useState<EditorDraft>({
    masks: report.corrections ?? [],
    protectedPlans: [],
  });
  const [history, setHistory] = useState<History>({
    past: [],
    present: initial,
    future: [],
  });
  const [selectedId, setSelectedId] = useState<string | null>(
    initial.masks.length === 1 ? localKey(initial.masks[0].id) : null,
  );
  const [ready, setReady] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [surfaceRevision, setSurfaceRevision] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  const [access, setAccess] = useState<AccessRequest | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [batchDialog, setBatchDialog] = useState(false);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [clip, setClip] = useState<OriginalClip | null>(null);
  const [rangeMode, setRangeMode] = useState(false);
  const [range, setRange] = useState<Interval | null>(null);
  const [volume, setVolume] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [help, setHelp] = useState(false);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const sync = () =>
      setFs(
        !!monitor.current && document.fullscreenElement === monitor.current,
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const { layout, patch, set: setLayout } = useEditorLayout();
  const lastVolume = useRef(1);
  const workspace = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const monitor = useRef<HTMLDivElement>(null);
  const pendingTime = useRef<number | null>(null);
  const accessAbort = useRef<AbortController | null>(null);
  const cachedClips = useRef(new Map<string, CachedClip>());
  const duration = report.duration_ms;
  const bounds =
    report.width && report.height
      ? { width: report.width, height: report.height }
      : null;
  const { masks, protectedPlans } = history.present;
  const dirty = history.present !== initial;
  const clipStart = clip?.grant.start ?? 0;
  const projection = useMemo(
    () => projectTimeline(report.events),
    [report.events],
  );
  const allSegments = useMemo(() => {
    const replacements = new Set(masks.map((mask) => `correction-${mask.id}`));
    const locals: Segment[] = masks.map((mask, i) => ({
      id: localKey(mask.id),
      lane: mask.kind,
      label: mask.protectedId
        ? `Maska zastępcza ${i + 1}`
        : mask.operation === "remove"
          ? "Usunięcie maski"
          : `Lokalna maska ${i + 1}`,
      start: mask.start_ms,
      end: mask.end_ms,
      keyframes: mask.keyframes?.map((key) => key.at_ms),
      events: [
        {
          id: localKey(mask.id),
          kind: mask.kind,
          start_ms: mask.start_ms,
          end_ms: mask.end_ms,
          bbox: mask.bbox,
          is_placeholder: false,
          adapter: "editor-manual-mask-correction",
        },
      ],
    }));
    return [
      ...projection.segments.filter(
        (segment) => !replacements.has(segment.events[0].track_id ?? ""),
      ),
      ...locals,
    ].sort((a, b) => a.start - b.start);
  }, [masks, projection]);
  const eventToSegment = useMemo(() => {
    const links = new Map<string, Segment>();
    for (const segment of allSegments)
      for (const event of segment.events) links.set(event.id, segment);
    return links;
  }, [allSegments]);
  const selected = allSegments.find((item) => item.id === selectedId);
  const existing = masks.find((mask) => localKey(mask.id) === selectedId);
  const active = activeEvents(projection, time);
  const reviewable = job.status === "IN_REVIEW" && !playerError;

  useEffect(() => {
    const player = video.current;
    if (!ready || !player?.requestVideoFrameCallback) return;
    let callback = player.requestVideoFrameCallback(tick);
    function tick(_: number, { mediaTime }: VideoFrameCallbackMetadata) {
      if (player && !player.seeking)
        setTime(clipStart + Math.round(mediaTime * 1000));
      callback = player!.requestVideoFrameCallback(tick);
    }
    return () => player.cancelVideoFrameCallback(callback);
  }, [ready, clipStart]);
  useEffect(() => {
    const cache = cachedClips.current;
    return () => {
      accessAbort.current?.abort();
      for (const entry of cache.values()) {
        window.clearTimeout(entry.timer);
        URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, []);
  useEffect(() => {
    if (!clip) return;
    const timer = window.setTimeout(
      () => {
        video.current?.pause();
        pendingTime.current = clip.grant.start;
        setReady(false);
        setClip(null);
        setError(
          "Dostęp do klipu wygasł. Zmiany oczekują na ponowną weryfikację.",
        );
      },
      Math.max(0, clip.grant.deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [clip]);

  function commit(value: EditorDraft) {
    setHistory((state) => ({
      past: [...state.past.slice(-79), state.present],
      present: value,
      future: [],
    }));
    setAck(false);
  }
  function step(redo: boolean) {
    setHistory((state) => stepHistory(state, redo));
    setAck(false);
  }
  function closeClip(position: number) {
    video.current?.pause();
    pendingTime.current = position;
    setReady(false);
    setDrawing(false);
    setClip(null);
    setTime(position);
  }
  function seek(ms: number) {
    const player = video.current ?? audio.current;
    const next = clampTime(ms, 0, duration);
    if (clip && !inside(next, clip.grant)) {
      closeClip(next);
      return;
    }
    if (ready && player) player.currentTime = (next - clipStart) / 1000;
    else pendingTime.current = next;
    setTime(next);
  }
  function togglePlayback() {
    const player = video.current ?? audio.current;
    if (!player) return;
    if (player.paused)
      void player.play().catch(() => setError("Odtwarzanie jest niedostępne."));
    else player.pause();
  }
  function activateClip(grant: Grant, url: string, scope: AccessRequest) {
    const start = scope.selection?.start ?? grant.start;
    const player = video.current;
    player?.pause();
    if (clip?.url === url && ready && player) {
      player.currentTime = (start - grant.start) / 1000;
    } else {
      pendingTime.current = start;
      setReady(false);
    }
    setPlayerError(false);
    setDrawing(false);
    setTime(start);
    setClip({ grant, url });
    setSelectedId(scope.segmentId);
    setRange(scope.selection ?? null);
    setAccess(null);
    setBatchDialog(false);
    if (scope.remove) stageRemoval(grant, scope.selection ?? grant);
  }

  function storeClip(receipt: string, blob: Blob, deadline: number) {
    const cache = cachedClips.current;
    function discard(key: string) {
      const entry = cache.get(key);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      URL.revokeObjectURL(entry.url);
      cache.delete(key);
    }
    let bytes =
      blob.size +
      [...cache.values()].reduce((total, item) => total + item.size, 0);
    for (const [key, item] of cache) {
      if (cache.size < MAX_CACHED_CLIPS && bytes <= MAX_CACHED_BYTES) break;
      bytes -= item.size;
      discard(key);
    }
    const url = URL.createObjectURL(blob);
    cache.set(receipt, {
      url,
      size: blob.size,
      timer: window.setTimeout(
        () => discard(receipt),
        Math.max(0, deadline - wallClock()),
      ),
    });
    return url;
  }
  async function loadAccess(scope: AccessRequest, totp?: string) {
    if (!session) return;
    const controller = new AbortController();
    accessAbort.current?.abort();
    accessAbort.current = controller;
    setAccessBusy(true);
    setAccessError("");
    setError("");
    try {
      const { blob, receipt } = await api.previewUncertainty(
        job.id,
        {
          version: job.version,
          start_ms: scope.start,
          end_ms: scope.end,
          totp,
          reason: "Chroniony podgląd w sesji ręcznej korekty",
        },
        session.csrf_token,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const deadline = Number(receipt.split(".")[0]) * 1000;
      if (!Number.isFinite(deadline) || deadline <= wallClock())
        throw new Error("Dostęp do klipu wygasł.");
      const grant: Grant = {
        id: scope.id,
        segmentId: scope.segmentId,
        start: scope.start,
        end: scope.end,
        receipt,
        deadline,
        watched: false,
      };
      setGrants((items) => [
        ...items.filter((item) => item.id !== grant.id),
        grant,
      ]);
      activateClip(grant, storeClip(receipt, blob, deadline), scope);
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (
          failure instanceof api.ApiError &&
          failure.status === 401 &&
          !session.synthetic_clip_review &&
          totp
        )
          setAccessError(failure.message);
        else if (failure instanceof api.ApiError && failure.status === 401)
          onUnauthorized();
        else
          setAccessError(
            failure instanceof Error ? failure.message : "Podgląd niedostępny.",
          );
      }
    } finally {
      if (!controller.signal.aborted) setAccessBusy(false);
    }
  }
  function stageRemoval(grant: Grant, selection = range) {
    const interval =
      selection && contains(grant, selection)
        ? selection
        : (protectedPlans.find((plan) => plan.id === grant.id) ?? grant);
    commit(
      applyPlan(
        history.present,
        {
          id: grant.id,
          start: interval.start,
          end: interval.end,
          operation: "remove",
        },
        masks.filter((mask) => mask.protectedId !== grant.id),
      ),
    );
  }
  function startVerification(
    segment: Segment,
    remove = false,
    previous?: Grant,
  ) {
    if (!session || !onJobUpdated || accessBusy) return;
    const activePlan = protectedPlans.find(
      (plan) => plan.id === clip?.grant.id,
    );
    if (
      !previous &&
      clip?.grant.segmentId === segment.id &&
      clip.grant.deadline > wallClock() &&
      (!range ||
        (contains(clip.grant, range) &&
          (!activePlan || contains(activePlan, range))))
    ) {
      if (remove) stageRemoval(clip.grant);
      return;
    }
    const position = inside(time, segment) ? time : segment.start;
    const planned = protectedPlans.find(
      (plan) =>
        plan.start < segment.end &&
        segment.start < plan.end &&
        (previous
          ? plan.id === previous.id
          : range
            ? contains(plan, range)
            : inside(position, plan)),
    );
    const plannedGrant = grants.find((grant) => grant.id === planned?.id);
    const target = previous ?? plannedGrant;
    const gap = freeInterval(segment, position, protectedPlans);
    const start =
      target?.start ?? Math.max(segment.start, range?.start ?? gap.start);
    const end =
      target?.end ??
      Math.min(segment.end, start + 30_000, range?.end ?? gap.end);
    if (end <= start) {
      setError("Wybierz zakres wewnątrz chronionego segmentu.");
      return;
    }
    const same =
      target ?? grants.find((item) => item.start === start && item.end === end);
    const decisionRange = planned ?? { start, end };
    if (
      protectedPlans.some(
        (plan) =>
          plan.id !== same?.id &&
          plan.start < decisionRange.end &&
          decisionRange.start < plan.end,
      )
    ) {
      setError(
        "Zakres nachodzi na zaplanowaną decyzję. Otwórz ją z panelu masek albo wybierz rozłączny zakres.",
      );
      return;
    }
    const scope = {
      start,
      end,
      id: same?.id ?? crypto.randomUUID(),
      segmentId: segment.id,
      remove,
      selection:
        planned && target && contains(target, planned) ? planned : undefined,
    };
    setError("");
    const cachedGrant = grants.find(
      (grant) =>
        grant.segmentId === segment.id &&
        grant.deadline > wallClock() &&
        contains(grant, scope) &&
        cachedClips.current.has(grant.receipt),
    );
    const cached = cachedGrant && cachedClips.current.get(cachedGrant.receipt);
    if (cachedGrant && cached) {
      const grant = { ...cachedGrant, id: scope.id };
      setGrants((items) => [
        ...items.filter((item) => item.id !== grant.id),
        grant,
      ]);
      activateClip(grant, cached.url, {
        ...scope,
        selection:
          scope.selection ??
          (grant.start !== start || grant.end !== end
            ? { start, end }
            : undefined),
      });
      return;
    }
    video.current?.pause();
    setAccessError("");
    setAccess(scope);
    if (session.synthetic_clip_review) void loadAccess(scope);
  }
  function selectSegment(segment: Segment) {
    setSelectedId(segment.id);
    seek(segment.start);
  }
  function sourceMask(segment: Segment, event?: ReviewEvent): Mask | null {
    const reference =
      event ??
      segment.events.find(
        (item) => item.start_ms <= time && time < item.end_ms,
      ) ??
      segment.events[0];
    if (!reference.bbox || !spatial(reference) || isProtected(reference))
      return null;
    const track = reference.track_id;
    // Raw diagnostic events retain the legacy single-event target.
    return {
      id: crypto.randomUUID(),
      kind: reference.kind as Mask["kind"],
      bbox: reference.bbox,
      start_ms: segment.start,
      end_ms: segment.end,
      ...(track && !track.startsWith("correction-") && !event
        ? { track_id: track }
        : { event_id: reference.id }),
    };
  }
  function update(mask: Mask, authorized?: Grant) {
    const found = masks.some((item) => item.id === mask.id);
    if (!found && masks.length >= MAX_MASKS) {
      setError("Osiągnięto limit korekt.");
      return;
    }
    setSelectedId(localKey(mask.id));
    const updated = found
      ? masks.map((item) => (item.id === mask.id ? mask : item))
      : [...masks, mask];
    if (mask.protectedId) {
      const grant =
        authorized ?? grants.find((item) => item.id === mask.protectedId);
      if (!grant || grant.deadline <= wallClock()) {
        setError("Odnów dostęp do chronionego zakresu.");
        return;
      }
      const interval =
        protectedPlans.find((plan) => plan.id === grant.id) ??
        (range && contains(grant, range) ? range : grant);
      commit(
        applyPlan(
          history.present,
          {
            id: grant.id,
            start: interval.start,
            end: interval.end,
            operation: "replace",
          },
          updated,
        ),
      );
    } else commit({ ...history.present, masks: updated });
  }
  function add(box?: api.ReviewBox) {
    if (!bounds) return;
    let grant = clip?.grant;
    const existing = protectedPlans.find((plan) => plan.id === grant?.id);
    if (clip && grant && existing && range && !contains(existing, range)) {
      if (
        !contains(grant, range) ||
        protectedPlans.some(
          (plan) =>
            plan.start < range.end &&
            range.start < plan.end &&
            !contains(plan, range),
        )
      ) {
        setError(
          "Wybierz zakres w obrębie jednej decyzji lub poza wcześniejszymi korektami.",
        );
        return;
      }
      const target = protectedPlans.find((plan) => contains(plan, range));
      const targetGrant = grants.find((item) => item.id === target?.id);
      if (targetGrant && targetGrant.receipt !== grant.receipt) {
        setError("Otwórz autoryzowany klip zapisany przy tej decyzji.");
        return;
      }
      grant = targetGrant ?? { ...grant, id: crypto.randomUUID() };
      setClip({ ...clip, grant });
      if (!targetGrant) setGrants((items) => [...items, grant!]);
    }
    const interval =
      grant &&
      (protectedPlans.find((plan) => plan.id === grant.id) ??
        (range && contains(grant, range) ? range : grant));
    const start =
      interval?.start ?? (box ? clampTime(time, 0, duration - 1) : 0);
    update(
      {
        id: crypto.randomUUID(),
        kind: "FACE",
        event_id: null,
        start_ms: start,
        end_ms:
          interval?.end ?? (box ? Math.min(duration, start + 3000) : duration),
        ...(grant ? { protectedId: grant.id } : {}),
        bbox: box ?? {
          x: 0,
          y: 0,
          width: Math.min(120, bounds.width),
          height: Math.min(120, bounds.height),
        },
      },
      grant,
    );
  }
  function maskFor(segment: Segment) {
    return (
      masks.find(
        (mask) =>
          localKey(mask.id) === segment.id ||
          (!!mask.track_id && mask.track_id === segment.events[0].track_id) ||
          segment.events.some((event) => mask.event_id === event.id),
      ) ?? sourceMask(segment)
    );
  }
  function geometry(id: string | null, box: api.ReviewBox) {
    if (!id) {
      add(box);
      return;
    }
    const segment = allSegments.find((item) => item.id === id);
    if (segment && protectedSegment(segment)) {
      if (
        clip?.grant.segmentId === segment.id &&
        clip.grant.deadline > wallClock()
      )
        add(box);
      else startVerification(segment);
      return;
    }
    const mask = segment && maskFor(segment);
    if (!mask || mask.operation === "remove") return;
    const at = clampTime(time, mask.start_ms, mask.end_ms - 1);
    const keys = mask.keyframes ?? [];
    if (
      keys.length &&
      keys.length >= 60 &&
      !keys.some((key) => key.at_ms === at)
    ) {
      setError("Osiągnięto limit 60 klatek kluczowych maski.");
      return;
    }
    update(
      keys.length
        ? {
            ...mask,
            keyframes: [
              ...keys.filter((key) => key.at_ms !== at),
              { at_ms: at, bbox: box },
            ].sort((a, b) => a.at_ms - b.at_ms),
          }
        : { ...mask, bbox: box },
    );
  }
  function keyframe() {
    if (!selected) return;
    const mask = maskFor(selected);
    if (
      !mask ||
      mask.operation === "remove" ||
      time < mask.start_ms ||
      time >= mask.end_ms
    )
      return;
    const keys = mask.keyframes ?? [];
    if (keys.length >= 60 || keys.some((key) => key.at_ms === time)) return;
    update({
      ...mask,
      keyframes: [
        ...keys,
        { at_ms: time, bbox: boxAt(mask.bbox, keys, time) },
      ].sort((a, b) => a.at_ms - b.at_ms),
    });
  }
  function trim(segment: Segment, edge: "start" | "end", value: number) {
    if (!Number.isFinite(value)) return;
    const mask = maskFor(segment);
    if (!mask) return;
    const grant = protectedPlans.find((item) => item.id === mask.protectedId);
    const start =
      edge === "start"
        ? clampTime(value, grant?.start ?? 0, mask.end_ms - 1)
        : mask.start_ms;
    const end =
      edge === "end"
        ? clampTime(value, start + 1, grant?.end ?? duration)
        : mask.end_ms;
    const edited = resizeTimedMask(mask, start, end);
    if ((edited.keyframes?.length ?? 0) > 60) {
      setError("Przed skróceniem usuń zbędną klatkę kluczową.");
      return;
    }
    update(edited);
  }
  function applyProtectedRange() {
    if (
      !clip ||
      !range ||
      !contains(clip.grant, range) ||
      clip.grant.deadline <= wallClock()
    )
      return;
    const plan = protectedPlans.find((item) => item.id === clip.grant.id);
    if (!plan) return;
    const updated = masks.flatMap((mask) => {
      if (mask.protectedId !== plan.id) return [mask];
      const start =
        mask.start_ms === plan.start
          ? range.start
          : Math.max(mask.start_ms, range.start);
      const end =
        mask.end_ms === plan.end ? range.end : Math.min(mask.end_ms, range.end);
      return end > start ? [resizeTimedMask(mask, start, end)] : [];
    });
    if (
      plan.operation === "replace" &&
      !updated.some((mask) => mask.protectedId === plan.id)
    ) {
      setError(
        "Wybrany zakres nie zawiera żadnej zaplanowanej maski zastępczej.",
      );
      return;
    }
    if (updated.some((mask) => (mask.keyframes?.length ?? 0) > 60)) {
      setError("Przed skróceniem usuń zbędną klatkę kluczową.");
      return;
    }
    commit(applyPlan(history.present, { ...plan, ...range }, updated));
    setRange(null);
  }
  function remove() {
    if (!selected || busy) return;
    if (protectedSegment(selected)) {
      startVerification(selected, true);
      return;
    }
    // A replacement may target an automatic mask; explicit removal must also suppress that source.
    const mask = maskFor(selected);
    if (!mask) return;
    if (
      masks.some((item) => item.id === mask.id) &&
      (mask.operation === "remove" || !(mask.event_id || mask.track_id))
    ) {
      const remaining = masks.filter((item) => item.id !== mask.id);
      const group = mask.protectedId;
      commit({
        masks: remaining,
        protectedPlans:
          group && !remaining.some((item) => item.protectedId === group)
            ? protectedPlans.filter((item) => item.id !== group)
            : protectedPlans,
      });
      setSelectedId(null);
    } else update({ ...mask, operation: "remove", keyframes: [] });
  }
  function save() {
    if (!dirty || busy || !session) return;
    if (protectedPlans.length) {
      const pending = protectedPlans.find(
        (plan) =>
          !grantReady(
            grants.find((grant) => grant.id === plan.id),
            wallClock(),
          ),
      );
      if (pending) {
        setError(
          `Przed zapisem obejrzyj chroniony zakres ${seconds(pending.start)} – ${seconds(pending.end)}. Otwórz go przy zaplanowanej korekcie.`,
        );
        return;
      }
      setError("");
      setBatchDialog(true);
    } else void mutate("save");
  }
  async function mutate(
    action: "save" | "approve" | "export",
    reason?: string,
  ) {
    if (
      !session ||
      busy ||
      (action === "save" && !dirty) ||
      (action !== "save" && dirty)
    )
      return;
    setBusy(true);
    setError("");
    try {
      let updated: api.Job;
      if (action === "save") {
        const ordinary = masks.filter((mask) => !mask.protectedId);
        const args = [
          job.id,
          job.version,
          ordinary,
          session.csrf_token,
        ] as const;
        if (protectedPlans.length && !reason) return;
        updated = protectedPlans.length
          ? await api.saveCorrections(...args, {
              protected_changes: protectedPayload(
                history.present,
                grants,
                wallClock(),
              ),
              protected_reason: reason,
              protected_acknowledged: true,
            })
          : await api.saveCorrections(...args);
        setBatchDialog(false);
      } else if (action === "approve")
        updated = await api.approveJob(job.id, job.version, session.csrf_token);
      else {
        const blob = await api.exportJob(
          job.id,
          job.version,
          session.csrf_token,
        );
        api.downloadBlob(
          blob,
          `reporterswatch-${job.id}-v${job.version}.${bounds ? "mp4" : "mp3"}`,
        );
        updated = await api.getJob(job.id);
      }
      setAck(false);
      onJobUpdated?.(updated);
    } catch (failure) {
      if (failure instanceof api.ApiError && failure.status === 401)
        onUnauthorized();
      else {
        setError(
          failure instanceof Error
            ? failure.message
            : "Operacja nie powiodła się.",
        );
        if (
          failure instanceof api.ApiError &&
          [409, 410].includes(failure.status)
        ) {
          try {
            onJobUpdated?.(await api.getJob(job.id));
          } catch {
            setError("Nie można odświeżyć wersji. Wróć do listy materiałów.");
          }
        }
      }
    } finally {
      setBusy(false);
    }
  }
  function player() {
    return video.current ?? audio.current;
  }
  function stepTime(delta: number) {
    const low = clip?.grant.start ?? 0;
    const high = clip ? clip.grant.end - 1 : duration;
    seek(clampTime(time + delta, low, high));
  }
  function setLevel(next: number) {
    const level = Math.round(limit(next, 0, 1) * 100) / 100;
    setVolume(level);
    const element = player();
    if (element) element.volume = level;
  }
  function toggleMute() {
    if (clip) return;
    if (volume > 0) {
      lastVolume.current = volume;
      setLevel(0);
    } else setLevel(lastVolume.current || 1);
  }
  function toggleFullscreen() {
    if (!bounds) return;
    const operation = document.fullscreenElement
      ? document.exitFullscreen()
      : monitor.current?.requestFullscreen?.();
    void operation?.catch(() => setError("Pełny ekran jest niedostępny."));
  }
  function shiftMask(delta: number) {
    if (!selected || busy || protectedSegment(selected)) return;
    const mask = maskFor(selected);
    if (!mask || mask.operation === "remove" || mask.protectedId) return;
    const moved = Math.max(
      -mask.start_ms,
      Math.min(duration - mask.end_ms, delta),
    );
    if (!moved) return;
    update({
      ...mask,
      start_ms: mask.start_ms + moved,
      end_ms: mask.end_ms + moved,
      ...(mask.keyframes
        ? {
            keyframes: mask.keyframes.map((key) => ({
              ...key,
              at_ms: key.at_ms + moved,
            })),
          }
        : {}),
    });
  }
  function stepMask(direction: 1 | -1) {
    const masksInOrder = allSegments
      .filter(
        (segment) => spatial(segment.events[0]) && !protectedSegment(segment),
      )
      .sort((a, b) => a.start - b.start || a.end - b.end);
    if (!masksInOrder.length) return;
    const at = masksInOrder.findIndex((segment) => segment.id === selectedId);
    const next =
      masksInOrder[
        at === -1
          ? direction === 1
            ? 0
            : masksInOrder.length - 1
          : (at + direction + masksInOrder.length) % masksInOrder.length
      ];
    selectSegment(next);
  }
  function nudge(axis: "x" | "y", direction: 1 | -1, large: boolean) {
    if (!selectedBox || !editable || busy || existing?.operation === "remove")
      return;
    selectedGeometry(axis, selectedBox[axis] + direction * (large ? 10 : 1));
  }
  function run(action: ShortcutAction, large: boolean) {
    switch (action) {
      case "play":
        return togglePlayback();
      case "pause":
        return player()?.pause();
      case "seekBack":
        return stepTime(-(large ? SECOND_MS : FRAME_MS));
      case "seekForward":
        return stepTime(large ? SECOND_MS : FRAME_MS);
      case "jumpBack":
        return stepTime(-JUMP_MS);
      case "jumpForward":
        return stepTime(JUMP_MS);
      case "toStart":
        return stepTime(-duration);
      case "toEnd":
        return stepTime(duration);
      case "volumeUp":
        return clip ? undefined : setLevel(volume + 0.1);
      case "volumeDown":
        return clip ? undefined : setLevel(volume - 0.1);
      case "mute":
        return toggleMute();
      case "fullscreen":
        return toggleFullscreen();
      case "toolSelect":
        return setDrawing(false);
      case "toolDraw":
        if (!bounds || busy || !ready) return;
        video.current?.pause();
        return setDrawing(true);
      case "cancel":
        if (expanded && !drawing) setExpanded(false);
        setDrawing(false);
        setSurfaceRevision((value) => value + 1);
        return;
      case "remove":
        return remove();
      case "undo":
      case "redo":
        return busy ? undefined : step(action === "redo");
      case "save":
        return busy ? undefined : save();
      case "nudgeLeft":
        return nudge("x", -1, large);
      case "nudgeRight":
        return nudge("x", 1, large);
      case "nudgeUp":
        return nudge("y", -1, large);
      case "nudgeDown":
        return nudge("y", 1, large);
      case "shiftEarlier":
        return shiftMask(-(large ? SECOND_MS : SHIFT_MASK_MS));
      case "shiftLater":
        return shiftMask(large ? SECOND_MS : SHIFT_MASK_MS);
      case "prevMask":
        return stepMask(-1);
      case "nextMask":
        return stepMask(1);
      case "addMask":
        if (bounds && !busy && !playerError && masks.length < MAX_MASKS) add();
        return;
      case "keyframe":
        return keyframe();
      case "rangeToggle":
        if (bounds) {
          setRangeMode(!rangeMode);
          setRange(null);
        }
        return;
      case "rangeIn": {
        const end = range && range.end > time ? range.end : duration;
        if (time < end) setRange({ start: time, end });
        return;
      }
      case "rangeOut": {
        const start = range && range.start < time ? range.start : 0;
        if (time > start) setRange({ start, end: time });
        return;
      }
      case "rangeClear":
        setRange(null);
        setRangeMode(false);
        return;
      case "zoomIn":
        return setZoom((value) => Math.min(8, value * 2));
      case "zoomOut":
        return setZoom((value) => Math.max(1, value / 2));
      case "zoomFit":
        return setZoom(1);
      case "toggleDock":
        return patch({ dock: !layout.dock });
      case "toggleInspector":
        return patch({ inspector: !layout.inspector });
      case "help":
        return setHelp(true);
    }
  }
  function shortcuts(event: KeyboardEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      access ||
      batchDialog ||
      help ||
      (event.target as Element).closest(
        "input,textarea,select,[contenteditable=true],[role=separator]",
      )
    )
      return;
    const action = resolveShortcut(event.nativeEvent);
    if (!action) return;
    const interactive = (event.target as Element).closest(
      "button,a,summary,[role=button]",
    );
    if (action === "play" && interactive) return;
    if (action !== "cancel") event.preventDefault();
    run(action, event.shiftKey);
  }
  function selectedGeometry(name: keyof api.ReviewBox, value: number) {
    if (!selected || !bounds || !Number.isFinite(value)) return;
    const mask = maskFor(selected);
    if (!mask) return;
    const box = {
      ...boxAt(mask.bbox, mask.keyframes, time),
      [name]: Math.round(value),
    };
    box.x = limit(box.x, 0, bounds.width - 1);
    box.y = limit(box.y, 0, bounds.height - 1);
    box.width = limit(box.width, 1, bounds.width - box.x);
    box.height = limit(box.height, 1, bounds.height - box.y);
    geometry(selected.id, box);
  }

  const shapes: SurfaceMask[] = [];
  const activeMasks = masks.filter(
    (mask) => mask.start_ms <= time && time < mask.end_ms,
  );
  for (const event of active) {
    if (!event.bbox) continue;
    const segment = eventToSegment.get(event.id);
    if (
      !segment ||
      (isProtected(event) &&
        protectedPlans.some((plan) => inside(time, plan))) ||
      activeMasks.some(
        (mask) =>
          mask.event_id === event.id ||
          (!!mask.track_id && mask.track_id === event.track_id),
      )
    )
      continue;
    const shape = {
      id: segment.id,
      label: segment.label,
      box: event.bbox,
      locked: isProtected(event) && clip?.grant.segmentId !== segment.id,
      planned: !!clip && !isProtected(event),
    };
    if (isProtected(event)) shapes.unshift(shape);
    else shapes.push(shape);
  }
  for (const mask of activeMasks) {
    if (mask.operation !== "remove")
      shapes.push({
        id: localKey(mask.id),
        label: `Maska lokalna ${kinds[mask.kind]}`,
        box: boxAt(mask.bbox, mask.keyframes, time),
        planned: dirty || !!clip,
      });
  }
  const selectedBox = existing
    ? boxAt(existing.bbox, existing.keyframes, time)
    : (selected?.events.find(
        (item) => item.start_ms <= time && time < item.end_ms,
      )?.bbox ?? selected?.events[0].bbox);
  const editable =
    !!selected && !protectedSegment(selected) && spatial(selected.events[0]);
  const list = allSegments.filter(
    (segment) =>
      segment.id === selectedId ||
      (segment.start <= time && time < segment.end),
  );
  const protectedRanges = allSegments.filter(protectedSegment);
  const activeGrant = grants.find((item) => item.id === clip?.grant.id);
  const playerProps = {
    controlsList: "nodownload",
    src: clip?.url ?? `/api${report.preview_url}`,
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLMediaElement>) => {
      setReady(true);
      event.currentTarget.volume = volume;
      if (pendingTime.current !== null) {
        event.currentTarget.currentTime =
          (pendingTime.current - clipStart) / 1000;
        pendingTime.current = null;
      }
    },
    onError: () => {
      setReady(false);
      setPlaying(false);
      setPlayerError(true);
    },
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => {
      setPlaying(false);
      if (clip) {
        setGrants((items) =>
          items.map((item) =>
            item.receipt === clip.grant.receipt
              ? { ...item, watched: true }
              : item,
          ),
        );
        if (video.current) video.current.currentTime = 0;
        setTime(clip.grant.start);
      }
    },
    onTimeUpdate: (event: React.SyntheticEvent<HTMLMediaElement>) => {
      const player = event.currentTarget;
      if (
        player.paused ||
        !(player instanceof HTMLVideoElement) ||
        !player.requestVideoFrameCallback
      )
        setTime(clipStart + Math.round(player.currentTime * 1000));
    },
    onSeeked: (event: React.SyntheticEvent<HTMLMediaElement>) =>
      setTime(clipStart + Math.round(event.currentTarget.currentTime * 1000)),
  };
  const activePreset = presets.find((preset) =>
    (
      [
        "inspector",
        "dock",
        "diagnostics",
        "dockHeight",
        "inspectorWidth",
      ] as const
    ).every((key) => preset.layout[key] === layout[key]),
  )?.id;
  const toolbarEl = (
    <div
      className="editor-toolbar"
      role="toolbar"
      aria-label="Narzędzia edycji"
    >
      <div className="editor-group">
        <button
          className="editor-tool editor-iconbtn"
          title="Zaznacz maskę · V"
          aria-label="Zaznacz"
          aria-pressed={!drawing}
          onClick={() => setDrawing(false)}
        >
          <IconSelect />
          <span className="lbl">Zaznacz</span>
        </button>
        <button
          className="editor-tool editor-iconbtn"
          title="Przeciągnij po obrazie, aby narysować maskę · B"
          aria-label="Rysuj"
          disabled={!bounds || busy || !ready}
          aria-pressed={drawing}
          onClick={() => {
            video.current?.pause();
            setDrawing(!drawing);
          }}
        >
          <IconDraw />
          <span className="lbl">Rysuj</span>
        </button>
        <button
          className="editor-tool editor-iconbtn"
          title="Usuń lub zweryfikuj · Delete"
          aria-label="Usuń"
          disabled={
            !selected || busy || (!editable && !protectedSegment(selected))
          }
          onClick={remove}
        >
          <IconTrash />
          <span className="lbl">Usuń</span>
        </button>
      </div>
      <div className="editor-group">
        <button
          className="editor-tool editor-iconbtn"
          title="Cofnij · Ctrl+Z"
          aria-label="Cofnij"
          disabled={!history.past.length || busy}
          onClick={() => step(false)}
        >
          <IconUndo />
          <span className="lbl">Cofnij</span>
        </button>
        <button
          className="editor-tool editor-iconbtn"
          title="Ponów · Ctrl+Shift+Z"
          aria-label="Ponów"
          disabled={!history.future.length || busy}
          onClick={() => step(true)}
        >
          <IconRedo />
          <span className="lbl">Ponów</span>
        </button>
        <button
          type="button"
          className="editor-tool editor-iconbtn"
          title="Odrzuć wszystkie niezapisane zmiany"
          aria-label="Odrzuć zmiany"
          disabled={!dirty || busy}
          onClick={() => {
            setHistory({ past: [], present: initial, future: [] });
            setAck(false);
            setError("");
            setSelectedId(null);
            setGrants([]);
            setRange(null);
            if (clip) closeClip(time);
          }}
        >
          <IconDiscard />
          <span className="lbl">Odrzuć</span>
        </button>
      </div>
      <div className="editor-group editor-group-view">
        <Popover
          label="Widok i układ edytora"
          icon={<IconLayout />}
          text="Widok"
        >
          <div className="editor-menu">
            <p className="editor-menu-title">Sekcje</p>
            {(
              [
                ["inspector", "Panel masek (P)"],
                ["dock", "Oś czasu (T)"],
                ["diagnostics", "Diagnostyka wykryć"],
              ] as const
            ).map(([key, label]) => (
              <label className="editor-menu-row" key={key}>
                <input
                  type="checkbox"
                  checked={layout[key]}
                  disabled={key === "diagnostics" && !layout.inspector}
                  onChange={(event) =>
                    patch({ [key]: event.currentTarget.checked })
                  }
                />
                {label}
              </label>
            ))}
            <p className="editor-menu-title">Położenie panelu masek</p>
            <div className="editor-menu-seg">
              {(
                [
                  ["left", "Po lewej"],
                  ["right", "Po prawej"],
                ] as const
              ).map(([side, label]) => (
                <button
                  key={side}
                  type="button"
                  aria-pressed={layout.side === side}
                  onClick={() => patch({ side })}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="editor-menu-title">Gotowe układy</p>
            <div className="editor-menu-list">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={preset.id === activePreset}
                  onClick={() =>
                    setLayout((current) => ({
                      ...preset.layout,
                      side: current.side,
                    }))
                  }
                >
                  {preset.label}
                  {preset.id === activePreset && <IconCheck />}
                </button>
              ))}
            </div>
          </div>
        </Popover>
        <button
          className="editor-tool editor-iconbtn"
          type="button"
          aria-pressed={expanded}
          aria-label={expanded ? "Zwykły widok" : "Rozszerz edytor"}
          title={expanded ? "Zwykły widok" : "Rozszerz edytor"}
          onClick={() => setExpanded(!expanded)}
        >
          <IconExpand on={expanded} />
          <span className="lbl">{expanded ? "Zwiń" : "Rozszerz"}</span>
        </button>
      </div>
      {session && (
        <div className="editor-decision" id="approval-heading">
          <h3 className="editor-visually-hidden">
            Akceptacja i eksport wersji {job.version}
          </h3>
          <button
            type="button"
            className="editor-act"
            data-dirty={dirty}
            aria-label="Zapisz wszystkie korekty"
            disabled={busy || !dirty}
            onClick={save}
            title={
              busy
                ? "Trwa operacja na wersji"
                : dirty
                  ? "Zapisz wszystkie korekty · Ctrl+S"
                  : "Brak korekt do zapisania"
            }
          >
            <IconSave />
            <span className="lbl">Zapisz</span>
          </button>
          <label
            className="editor-ack"
            title="Potwierdź przejrzenie bieżącej wersji przed zatwierdzeniem"
          >
            <input
              type="checkbox"
              checked={ack}
              disabled={busy || dirty || !reviewable}
              onChange={(event) => setAck(event.target.checked)}
            />
            <span aria-hidden="true">Przejrzałem</span>
            <span className="editor-visually-hidden">
              Przejrzałem bieżącą wersję {job.version} i akceptuję ją do
              eksportu.
            </span>
          </label>
          <button
            type="button"
            className="editor-act primary"
            aria-label={`Zatwierdź wersję ${job.version}`}
            disabled={busy || dirty || !ack || !reviewable}
            title={
              dirty
                ? "Zapisz korekty przed zatwierdzeniem"
                : !reviewable
                  ? "Do akceptacji potrzebny jest działający podgląd wersji w przeglądzie"
                  : !ack
                    ? "Potwierdź przejrzenie bieżącej wersji"
                    : undefined
            }
            onClick={() => void mutate("approve")}
          >
            <IconCheck />
            <span className="lbl">Zatwierdź</span>
          </button>
          <button
            type="button"
            className="editor-act"
            aria-label={`Eksportuj wersję ${job.version}`}
            disabled={
              busy ||
              dirty ||
              !job.export_available ||
              job.approved_version !== job.version
            }
            onClick={() => void mutate("export")}
            title={
              dirty
                ? "Zapisz i zatwierdź korekty przed eksportem"
                : !job.export_available
                  ? "Zatwierdź bieżącą wersję przed eksportem"
                  : undefined
            }
          >
            <IconExport />
            <span className="lbl">Eksportuj</span>
          </button>
          <button
            type="button"
            className="editor-tool editor-iconbtn"
            aria-label="Skróty klawiszowe"
            title="Skróty klawiszowe · ?"
            onClick={() => setHelp(true)}
          >
            <IconKeyboard />
          </button>
        </div>
      )}
    </div>
  );
  const transportInMonitor = fs || !layout.dock;
  const transportEl = (
    <div
      className="editor-transport"
      data-overlay={transportInMonitor && !!bounds}
    >
      <div className="editor-transport-main">
        <button
          className="editor-tool editor-iconbtn"
          aria-label="Cofnij o 5 sekund"
          title="Cofnij o 5 s · J"
          disabled={!ready || !!clip}
          onClick={() => stepTime(-JUMP_MS)}
        >
          <span className="skip">−5 s</span>
        </button>
        <button
          className="editor-tool editor-iconbtn editor-play"
          aria-label={playing ? "Pauza" : "Odtwórz"}
          disabled={!ready}
          onClick={togglePlayback}
          title={
            playerError
              ? "Podgląd jest niedostępny"
              : ready
                ? "Odtwarzanie · Spacja"
                : "Wczytywanie podglądu"
          }
        >
          {playing ? <IconPause /> : <IconPlay />}
        </button>
        <button
          className="editor-tool editor-iconbtn"
          aria-label="Przewiń o 5 sekund"
          title="Przewiń o 5 s · L"
          disabled={!ready || !!clip}
          onClick={() => stepTime(JUMP_MS)}
        >
          <span className="skip">+5 s</span>
        </button>
      </div>
      <output>
        {seconds(time)} / {seconds(duration)}
      </output>
      <input
        type="range"
        min={clip?.grant.start ?? 0}
        max={clip ? clip.grant.end - 1 : duration}
        step={1}
        value={limit(
          time,
          clip?.grant.start ?? 0,
          clip ? clip.grant.end - 1 : duration,
        )}
        aria-label="Przewijanie odtwarzacza"
        aria-valuetext={seconds(time)}
        disabled={!ready}
        onChange={(event) => seek(event.currentTarget.valueAsNumber)}
      />
      <div className="editor-volume-group">
        <button
          type="button"
          className="editor-tool editor-iconbtn"
          aria-label={volume > 0 ? "Wycisz" : "Włącz dźwięk"}
          title={`${volume > 0 ? "Wycisz" : "Włącz dźwięk"} · M`}
          disabled={!!clip}
          onClick={toggleMute}
        >
          <IconVolume level={volume} />
        </button>
        <input
          className="editor-volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-label="Głośność"
          title="Głośność · ↑ ↓"
          disabled={!!clip}
          onChange={(event) => setLevel(event.currentTarget.valueAsNumber)}
        />
      </div>
      {bounds && (
        <button
          className="editor-tool editor-iconbtn"
          type="button"
          aria-label={fs ? "Zamknij pełny ekran" : "Pełny ekran"}
          title="Pełny ekran · F"
          onClick={toggleFullscreen}
        >
          <IconFullscreen />
        </button>
      )}
    </div>
  );
  const monitorEl = (
    <div className="editor-monitor" ref={monitor}>
      <div className="editor-screen" data-audio={!bounds}>
        {bounds ? (
          <>
            <video
              {...playerProps}
              ref={video}
              preload="metadata"
              aria-label={
                clip
                  ? "Chroniony fragment oryginału"
                  : "Chroniony podgląd wersji roboczej"
              }
            />
            <div className="review-mask-overlay editor-canvas">
              <MaskSurface
                key={surfaceRevision}
                bounds={bounds}
                masks={shapes}
                selected={selectedId}
                drawing={drawing}
                disabled={!ready || busy || playerError}
                onSelect={setSelectedId}
                onEditStart={() => video.current?.pause()}
                onChange={geometry}
                onLockedChange={(id) => {
                  const target = allSegments.find((item) => item.id === id);
                  if (target) startVerification(target);
                }}
                onCancel={() => setDrawing(false)}
              />
            </div>
          </>
        ) : (
          <audio
            {...playerProps}
            ref={audio}
            controls
            aria-label="Chroniony podgląd wersji roboczej audio"
          />
        )}
      </div>
      {transportInMonitor && transportEl}
    </div>
  );
  const diagnosticsEl = (
    <ReviewDiagnostics
      report={report}
      selected={selected ?? null}
      onSeek={seek}
      onCorrect={(event) => {
        const segment = eventToSegment.get(event.id) ?? {
          id: event.id,
          start: event.start_ms,
          end: event.end_ms,
          events: [event],
          lane: "FACE",
          label: kinds[event.kind],
        };
        const mask = sourceMask(
          { ...segment, start: event.start_ms, end: event.end_ms },
          event,
        );
        if (mask) {
          seek(event.start_ms);
          update(mask);
        }
      }}
      canCorrect={(event) =>
        !busy &&
        !isProtected(event) &&
        spatial(event) &&
        !masks.some((mask) => mask.event_id === event.id)
      }
      disabled={busy}
    />
  );
  const inspectorEl = (
    <aside
      className="editor-properties"
      id="local-heading"
      aria-label="Maski i właściwości"
      ref={inspector}
    >
      <div className="editor-properties-heading">
        <h3>Maski</h3>
      </div>
      {!bounds && <p>Korekty masek obrazu nie dotyczą pliku audio.</p>}
      {bounds && !list.some((segment) => spatial(segment.events[0])) && (
        <p className="editor-hint">
          Brak masek w bieżącej chwili. Przewiń materiał, wybierz segment na osi
          czasu albo narysuj maskę narzędziem „Rysuj" (B).
        </p>
      )}
      <div className="editor-mask-list">
        {list
          .filter((segment) => spatial(segment.events[0]))
          .map((segment) => (
            <button
              key={segment.id}
              className="editor-mask-item"
              aria-pressed={segment.id === selectedId}
              onClick={() => {
                setSelectedId(segment.id);
                if (time < segment.start || time >= segment.end)
                  seek(segment.start);
              }}
            >
              {segment.label}{" "}
              <small>
                {seconds(segment.start)} – {seconds(segment.end)}
              </small>
            </button>
          ))}
      </div>
      {selectedBox && editable && existing?.operation !== "remove" && (
        <fieldset className="editor-fields" disabled={busy}>
          <legend>Wybrana maska</legend>
          <details className="editor-advanced">
            <summary>Zaawansowane współrzędne</summary>
            <div>
              {(
                [
                  ["x", "X (px)"],
                  ["y", "Y (px)"],
                  ["width", "Szerokość (px)"],
                  ["height", "Wysokość (px)"],
                ] as const
              ).map(([field, label]) => (
                <NumberField
                  key={field}
                  label={label}
                  step={1}
                  value={selectedBox[field]}
                  onCommit={(value) => selectedGeometry(field, value)}
                />
              ))}
            </div>
          </details>
          {selected &&
            (["start", "end"] as const).map((edge) => (
              <NumberField
                key={edge}
                label={edge === "start" ? "Początek (s)" : "Koniec (s)"}
                step={0.01}
                min={0}
                value={Number((selected[edge] / 1000).toFixed(3))}
                onCommit={(value) =>
                  trim(selected, edge, Math.round(value * 1000))
                }
              />
            ))}
          <button
            className="editor-tool"
            onClick={keyframe}
            title="Dodaj pozycję i rozmiar w bieżącym czasie"
            disabled={
              !selected || time < selected.start || time >= selected.end
            }
          >
            Dodaj klatkę kluczową
          </button>
          <button
            className="editor-tool"
            aria-label={`Przesuń lokalną maskę ${existing ? masks.indexOf(existing) + 1 : 1} klawiszami strzałek`}
            onKeyDown={(event) => {
              const delta = (
                {
                  ArrowLeft: ["x", -1],
                  ArrowRight: ["x", 1],
                  ArrowUp: ["y", -1],
                  ArrowDown: ["y", 1],
                } as const
              )[event.key as "ArrowLeft"];
              if (!delta) return;
              event.preventDefault();
              selectedGeometry(
                delta[0],
                selectedBox[delta[0]] + delta[1] * (event.shiftKey ? 10 : 1),
              );
            }}
          >
            Przesuń strzałkami
          </button>
          {existing?.keyframes?.map((key) => (
            <div key={key.at_ms} className="editor-keyframe">
              <button
                type="button"
                className="editor-tool"
                onClick={() => seek(key.at_ms)}
              >
                {seconds(key.at_ms)}
              </button>
              <button
                type="button"
                className="editor-tool"
                aria-label={`Usuń klatkę kluczową ${seconds(key.at_ms)}`}
                onClick={() =>
                  update({
                    ...existing,
                    bbox: selectedBox,
                    keyframes: existing.keyframes?.filter(
                      (item) => item !== key,
                    ),
                  })
                }
              >
                ×
              </button>
            </div>
          ))}
          {!!existing?.keyframes?.length && (
            <p>Sprawdź pokrycie obiektu między klatkami kluczowymi.</p>
          )}
        </fieldset>
      )}
      {protectedRanges.length > 0 && (
        <div className="editor-protected editor-mask-list">
          <div className="editor-properties-heading">
            <h3>Chronione przedziały</h3>
          </div>
          {(protectedRanges.length <= 8
            ? protectedRanges
            : protectedRanges.filter((segment) => segment.id === selectedId)
          ).map((segment) => (
            <button
              type="button"
              className="editor-mask-item"
              key={segment.id}
              aria-label={`Zweryfikuj chroniony przedział ${seconds(segment.start)} – ${seconds(segment.end)} (${seconds(segment.end - segment.start)})`}
              aria-pressed={segment.id === selectedId}
              disabled={!session || accessBusy}
              onClick={() => {
                setSelectedId(segment.id);
                startVerification(segment);
              }}
            >
              Chroniony <IconLock />
              <small>
                {seconds(segment.start)} – {seconds(segment.end)}
              </small>
            </button>
          ))}
          {protectedRanges.length > 8 && !protectedSegment(selected) && (
            <p>Wybierz przedział na osi czasu.</p>
          )}
        </div>
      )}
      {protectedPlans.map((plan) => {
        const grant = grants.find((item) => item.id === plan.id);
        const source = protectedRanges.find(
          (segment) => segment.id === grant?.segmentId,
        );
        return (
          <div key={plan.id} className="editor-pending-protected">
            <p className="editor-mask-item static">
              {plan.operation === "remove"
                ? "Zaplanowane usunięcie"
                : "Zaplanowane zastąpienie"}{" "}
              · {seconds(plan.start)} – {seconds(plan.end)}
            </p>
            {grant && source && !grantReady(grant, wallClock()) && (
              <button
                className="editor-tool"
                type="button"
                onClick={() => {
                  if (
                    clip?.grant.id === grant.id &&
                    grant.deadline > Date.now()
                  ) {
                    seek(grant.start);
                    return;
                  }
                  startVerification(source, false, grant);
                }}
              >
                {grant.deadline <= wallClock()
                  ? "Odnów dostęp do klipu"
                  : "Otwórz klip do weryfikacji"}
              </button>
            )}
            {grant && grantReady(grant, wallClock()) && source && (
              <button
                className="editor-tool"
                type="button"
                onClick={() => startVerification(source, false, grant)}
              >
                Wróć do chronionego zakresu
              </button>
            )}
          </div>
        );
      })}
      {report.manual_verifications?.map((decision) => (
        <p key={decision.start_ms}>
          Rozstrzygnięcie ręczne · {seconds(decision.start_ms)} –{" "}
          {seconds(decision.end_ms)} ·{" "}
          {decision.boxes?.length || decision.timed_boxes?.length
            ? "Maski zastępcze"
            : "Pełna maska usunięta"}
        </p>
      ))}
      {layout.diagnostics && diagnosticsEl}
    </aside>
  );
  const inspectorResizer = (
    <Resizer
      axis="x"
      sign={layout.side === "right" ? -1 : 1}
      label="Szerokość panelu masek"
      measure={() => inspector.current?.getBoundingClientRect().width ?? 0}
      min={220}
      max={() => (workspace.current?.clientWidth ?? 1200) - 420}
      onResize={(inspectorWidth) => patch({ inspectorWidth })}
      onReset={() => patch({ inspectorWidth: null })}
    />
  );
  const timelineEl = (
    <ReviewTimeline
      zoom={zoom}
      onZoom={setZoom}
      segments={allSegments}
      duration={duration}
      time={time}
      selected={selected ?? null}
      disabled={busy}
      onSelect={selectSegment}
      onSeek={seek}
      range={range}
      rangeMode={rangeMode}
      onToggleRange={() => {
        setRangeMode(!rangeMode);
        setRange(null);
      }}
      onRange={(value) => {
        setRange(value);
        setRangeMode(false);
        seek(value.start);
      }}
      audioOnly={!bounds}
      onTrim={trim}
      canTrim={(segment) =>
        !protectedSegment(segment) && spatial(segment.events[0])
      }
    />
  );
  return (
    <section
      className="editor-workspace"
      data-expanded={expanded}
      data-side={layout.side}
      aria-labelledby="review-heading"
      tabIndex={0}
      ref={workspace}
      style={
        {
          ...(layout.inspectorWidth
            ? { "--insp-w": `${layout.inspectorWidth}px` }
            : {}),
          ...(layout.dockHeight
            ? { "--dock-h": `${layout.dockHeight}px` }
            : {}),
        } as React.CSSProperties
      }
      onKeyDown={shortcuts}
    >
      <header className="editor-top">
        <div className="editor-lead">
          {lead}
          <h2 id="review-heading" className="editor-visually-hidden">
            Przegląd wersji roboczej
          </h2>
          <strong className="editor-visually-hidden">
            {materialName(job)}
          </strong>
          <span className="editor-tag">
            v{job.version} · {statusLabels[job.status]}
          </span>
        </div>
        <div className="editor-header-actions">
          <Popover
            label="Więcej opcji materiału"
            icon={<IconMore />}
            align="right"
          >
            <div className="editor-menu editor-extras">{extras}</div>
          </Popover>
        </div>
      </header>
      {(dirty || busy) && (
        <div className="editor-status" role="status">
          {busy
            ? "Operacja w toku…"
            : "Niezapisane korekty. Nakładki są planem zmian. Dotychczasowe maski pozostają w obrazie do regeneracji."}
        </div>
      )}
      {clip && (
        <div className="editor-status editor-clip-status">
          <span>
            Chroniony oryginał · {seconds(clip.grant.start)} –{" "}
            {seconds(clip.grant.end)} · Podgląd bez dźwięku
            {activeGrant?.watched
              ? " · Klip odtworzony"
              : " · Odtwórz klip do końca przed zapisem"}
          </span>
          {range &&
            contains(clip.grant, range) &&
            protectedPlans.some((plan) => plan.id === clip.grant.id) && (
              <button
                type="button"
                className="editor-tool"
                onClick={applyProtectedRange}
              >
                Zastosuj zakres do korekty
              </button>
            )}
          <button
            className="editor-tool"
            type="button"
            onClick={() => closeClip(time)}
          >
            Wróć do wersji roboczej
          </button>
        </div>
      )}
      {(error || playerError) && (
        <p className="editor-status editor-error" role="alert">
          {error ||
            "Podgląd chroniony jest niedostępny. Brak podglądu oryginału."}
        </p>
      )}
      {toolbarEl}
      <div
        className="editor-body"
        style={{
          gridTemplateColumns: [
            ...(layout.side === "left" && layout.inspector
              ? ["var(--insp-w)", "var(--gutter)"]
              : []),
            "minmax(0, 1fr)",
            ...(layout.side === "right" && layout.inspector
              ? ["var(--gutter)", "var(--insp-w)"]
              : []),
          ].join(" "),
        }}
      >
        {layout.side === "left" && layout.inspector && (
          <>
            {inspectorEl}
            {inspectorResizer}
          </>
        )}
        <div className="editor-center">
          {monitorEl}
          {layout.dock && (
            <>
              <Resizer
                axis="y"
                sign={-1}
                label="Wysokość osi czasu"
                measure={() =>
                  dock.current?.getBoundingClientRect().height ?? 0
                }
                min={140}
                max={() => (workspace.current?.clientHeight ?? 800) - 330}
                onResize={(dockHeight) => patch({ dockHeight })}
                onReset={() => patch({ dockHeight: null })}
              />
              <div className="editor-dock" ref={dock}>
                {!transportInMonitor && transportEl}
                <div className="editor-dock-body">{timelineEl}</div>
              </div>
            </>
          )}
        </div>
        {layout.side === "right" && layout.inspector && (
          <>
            {inspectorResizer}
            {inspectorEl}
          </>
        )}
      </div>

      {access && (
        <EditorDialog
          title="Dostęp do chronionego fragmentu"
          onClose={() => {
            accessAbort.current?.abort();
            setAccessBusy(false);
            setAccess(null);
          }}
        >
          <p>
            {seconds(access.start)} – {seconds(access.end)} · podgląd bez
            dźwięku
          </p>
          {accessError && <p role="alert">{accessError}</p>}
          {session?.synthetic_clip_review ? (
            <>
              {accessBusy ? (
                <p role="status">Otwieranie chronionego klipu…</p>
              ) : (
                <button type="button" onClick={() => void loadAccess(access)}>
                  Ponów podgląd
                </button>
              )}
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                const totp = String(fields.get("totp"));
                event.currentTarget.reset();
                void loadAccess(access, totp);
              }}
            >
              <label>
                Świeży kod TOTP{" "}
                <input
                  name="totp"
                  type="password"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                  disabled={accessBusy}
                />
              </label>
              <button disabled={accessBusy}>Otwórz chroniony fragment</button>
            </form>
          )}
          <button
            type="button"
            className="editor-tool"
            onClick={() => {
              accessAbort.current?.abort();
              setAccessBusy(false);
              setAccess(null);
            }}
          >
            Anuluj
          </button>
        </EditorDialog>
      )}
      {batchDialog && (
        <SaveSessionDialog
          plans={protectedPlans}
          ordinary={ordinaryChanges(
            initial.masks,
            masks.filter((mask) => !mask.protectedId),
          )}
          busy={busy}
          error={error}
          onSave={(reason) => void mutate("save", reason)}
          onClose={() => {
            if (!busy) {
              setBatchDialog(false);
              setError("");
            }
          }}
        />
      )}
      {help && (
        <EditorDialog title="Skróty klawiszowe" onClose={() => setHelp(false)}>
          <div className="editor-shortcuts">
            {shortcutGroups.map((group) => (
              <section key={group.title}>
                <h4>{group.title}</h4>
                <dl>
                  {group.items.map((item) => (
                    <div key={item.label}>
                      <dt>
                        {item.keys.map((key, index) => (
                          <kbd key={index}>{key}</kbd>
                        ))}
                      </dt>
                      <dd>{item.label}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <div className="editor-dialog-actions">
            <button
              type="button"
              className="editor-tool"
              onClick={() => setHelp(false)}
            >
              Zamknij
            </button>
          </div>
        </EditorDialog>
      )}
    </section>
  );
}
