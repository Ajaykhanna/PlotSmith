import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Upload,
  AlertTriangle,
  RotateCcw,
  Type,
  Trash2,
  Eye,
} from 'lucide-react';
import {
  AddedAnnotationInfo,
  AddedTextInfo,
  ArtistTarget,
  AxesInfo,
  EditCommand,
  FigureInfo,
  FigureLegendInfo,
  NormRect,
  ReferenceMarkerInfo,
  ReferenceMarkerKind,
  ScriptTextInfo,
  SeriesInfo,
  TextArtistInfo,
  ToolMode,
  VisionMode,
  targetsEqual,
} from '../core/types';
import { VISION_MODES } from '../core/presets';
import { MathTextBar, insertTokenAtCursor } from './PublicationControls';

interface CanvasStageProps {
  scriptName: string;
  figures: FigureInfo[];
  activeFigIndex: number;
  onSelectFigure: (idx: number) => void;
  tool: ToolMode;
  visionMode: VisionMode;
  onChangeVisionMode: (mode: VisionMode) => void;
  selectedTarget: ArtistTarget | null;
  onSelectTarget: (target: ArtistTarget | null) => void;
  onCommitCommand: (cmd: EditCommand) => void;
  onRemoveAxes: (axesIndex: number) => void;
  onDeleteSeries: (axesIndex: number, series: SeriesInfo) => void;
  onUploadFile: (file: File) => void;
  onDropFiles: (files: File[]) => void;
  onOpenDataFiles: () => void;
  mountedFileNames: string[];
  canReset: boolean;
  onReset: () => void;
  compactedCount: number;
  bootProgress: { ready: boolean; stage: string; percent: number };
  isRendering: boolean;
  runtimeStatus: string | null;
  runtimeError: string | null;
  onOpenCodeEditor: () => void;
}

interface HitCandidate {
  target: ArtistTarget;
  bbox: NormRect;
  label: string;
  subKind?: 'tip' | 'text';
  seriesInfo?: SeriesInfo;
  priority?: 'high' | 'empty_label' | 'axes';
}

interface SnapGuide {
  orientation: 'h' | 'v';
  /** Normalized figure coordinate [0, 1] */
  pos: number;
  label: string;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
  target: ArtistTarget;
  subKind?: 'tip' | 'text';
  resizeCorner?: ResizeCorner;
  startNormX: number;
  startNormY: number;
  currNormX: number;
  currNormY: number;
  origBbox: NormRect;
  origAnchorX?: number;
  origAnchorY?: number;
  axesInfo?: AxesInfo;
  figureLegendInfo?: FigureLegendInfo;
  textArtistInfo?: TextArtistInfo;
  tagInfo?: AddedTextInfo;
  scriptTextInfo?: ScriptTextInfo;
  annInfo?: AddedAnnotationInfo;
  refMarkerInfo?: ReferenceMarkerInfo;
  disableSnap?: boolean;
  moved: boolean;
}

interface InlineEditState {
  target: ArtistTarget;
  bbox: NormRect;
  initialText: string;
  fontsize: number;
  fontweight: 'normal' | 'bold';
  color: string;
  pad?: number;
  posX?: number;
  posY?: number;
  tagInfo?: AddedTextInfo;
  scriptTextInfo?: ScriptTextInfo;
  annInfo?: AddedAnnotationInfo;
}

function pointInRect(x: number, y: number, r: NormRect, pad = 0.004): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToPolyline(px: number, py: number, pts: [number, number][]): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

function isNearAxesBorder(nx: number, ny: number, b: NormRect, margin = 0.014): boolean {
  const inner: NormRect = {
    x: b.x + margin,
    y: b.y + margin,
    w: Math.max(0, b.w - margin * 2),
    h: Math.max(0, b.h - margin * 2),
  };
  return pointInRect(nx, ny, b, 0.004) && !pointInRect(nx, ny, inner, 0);
}

function normToAxesCoords(nx: number, ny: number, ax: AxesInfo): [number, number] {
  const axX = (nx - ax.bbox.x) / Math.max(1e-6, ax.bbox.w);
  const axY = (ax.bbox.y + ax.bbox.h - ny) / Math.max(1e-6, ax.bbox.h);
  return [axX, axY];
}

function axesToNormCoords(axX: number, axY: number, ax: AxesInfo): [number, number] {
  const nx = ax.bbox.x + axX * ax.bbox.w;
  const ny = ax.bbox.y + ax.bbox.h - axY * ax.bbox.h;
  return [nx, ny];
}

function normToDataCoords(nx: number, ny: number, ax: AxesInfo): [number, number] {
  const [axX, axY] = normToAxesCoords(nx, ny, ax);
  let dx: number;
  if (ax.xscale === 'log' && ax.xlim[0] > 0 && ax.xlim[1] > 0) {
    const l0 = Math.log10(ax.xlim[0]);
    const l1 = Math.log10(ax.xlim[1]);
    dx = Math.pow(10, l0 + axX * (l1 - l0));
  } else {
    dx = ax.xlim[0] + axX * (ax.xlim[1] - ax.xlim[0]);
  }

  let dy: number;
  if (ax.yscale === 'log' && ax.ylim[0] > 0 && ax.ylim[1] > 0) {
    const l0 = Math.log10(ax.ylim[0]);
    const l1 = Math.log10(ax.ylim[1]);
    dy = Math.pow(10, l0 + axY * (l1 - l0));
  } else {
    dy = ax.ylim[0] + axY * (ax.ylim[1] - ax.ylim[0]);
  }
  return [dx, dy];
}

function roundNiceTick(val: number, span: number): number {
  const step = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, Math.abs(span)))) - 1);
  return Number((Math.round(val / step) * step).toPrecision(4));
}

function hitCornerHandle(nx: number, ny: number, bbox: NormRect): ResizeCorner | null {
  const corners: Array<{ id: ResizeCorner; x: number; y: number }> = [
    { id: 'nw', x: bbox.x, y: bbox.y },
    { id: 'ne', x: bbox.x + bbox.w, y: bbox.y },
    { id: 'sw', x: bbox.x, y: bbox.y + bbox.h },
    { id: 'se', x: bbox.x + bbox.w, y: bbox.y + bbox.h },
  ];
  let best: ResizeCorner | null = null;
  let bestDist = 0.015;
  for (const c of corners) {
    const d = Math.hypot(nx - c.x, ny - c.y);
    if (d <= bestDist) {
      bestDist = d;
      best = c.id;
    }
  }
  return best;
}

function computeAxesDragRect(
  ds: DragState,
  dxNorm: number,
  dyNorm: number,
  allAxes: AxesInfo[],
  disableSnap: boolean
): { rect: NormRect; guides: SnapGuide[] } {
  const minSize = 0.08;
  const minBound = 0.01;
  const maxBound = 0.99;

  if (ds.resizeCorner) {
    let left = ds.origBbox.x;
    let top = ds.origBbox.y;
    let right = ds.origBbox.x + ds.origBbox.w;
    let bottom = ds.origBbox.y + ds.origBbox.h;

    if (ds.resizeCorner === 'nw' || ds.resizeCorner === 'sw') {
      left = Math.min(right - minSize, Math.max(minBound, left + dxNorm));
    } else {
      right = Math.max(left + minSize, Math.min(maxBound, right + dxNorm));
    }

    if (ds.resizeCorner === 'nw' || ds.resizeCorner === 'ne') {
      top = Math.min(bottom - minSize, Math.max(minBound, top + dyNorm));
    } else {
      bottom = Math.max(top + minSize, Math.min(maxBound, bottom + dyNorm));
    }

    return {
      rect: { x: left, y: top, w: right - left, h: bottom - top },
      guides: [],
    };
  }

  const w = Math.min(maxBound - minBound, Math.max(minSize, ds.origBbox.w));
  const h = Math.min(maxBound - minBound, Math.max(minSize, ds.origBbox.h));
  let x = Math.min(maxBound - w, Math.max(minBound, ds.origBbox.x + dxNorm));
  let y = Math.min(maxBound - h, Math.max(minBound, ds.origBbox.y + dyNorm));
  const guides: SnapGuide[] = [];

  if (!disableSnap) {
    const thresh = 0.014;
    const siblings = allAxes.filter((a) => a.axesIndex !== ds.axesInfo?.axesIndex);

    // Snap left or right edge to sibling axes edges
    let snappedH = false;
    for (const other of siblings) {
      const otherEdgesX = [other.bbox.x, other.bbox.x + other.bbox.w];
      for (const edge of otherEdgesX) {
        if (Math.abs(x - edge) < thresh) {
          x = edge;
          guides.push({ orientation: 'v', pos: edge, label: `x=${edge.toFixed(2)}` });
          snappedH = true;
          break;
        }
        if (Math.abs(x + w - edge) < thresh) {
          x = edge - w;
          guides.push({ orientation: 'v', pos: edge, label: `x=${edge.toFixed(2)}` });
          snappedH = true;
          break;
        }
      }
      if (snappedH) break;
    }

    // Snap top or bottom edge to sibling axes edges
    let snappedV = false;
    for (const other of siblings) {
      const otherEdgesY = [other.bbox.y, other.bbox.y + other.bbox.h];
      for (const edge of otherEdgesY) {
        if (Math.abs(y - edge) < thresh) {
          y = edge;
          guides.push({ orientation: 'h', pos: edge, label: `y=${(1 - edge).toFixed(2)}` });
          snappedV = true;
          break;
        }
        if (Math.abs(y + h - edge) < thresh) {
          y = edge - h;
          guides.push({ orientation: 'h', pos: edge, label: `y=${(1 - edge).toFixed(2)}` });
          snappedV = true;
          break;
        }
      }
      if (snappedV) break;
    }

    x = Math.min(maxBound - w, Math.max(minBound, x));
    y = Math.min(maxBound - h, Math.max(minBound, y));
  }

  return { rect: { x, y, w, h }, guides };
}

function isDraggableTextKind(kind: ArtistTarget['kind']): boolean {
  return kind === 'suptitle' || kind === 'title' || kind === 'xlabel' || kind === 'ylabel';
}

function computeTextArtistDrag(
  ds: DragState,
  dxNorm: number,
  dyNorm: number,
  disableSnap: boolean
): {
  posX: number;
  posY: number;
  ghostBbox: NormRect;
  guides: SnapGuide[];
  coordLabel: 'transAxes' | 'transFigure';
} {
  const info = ds.textArtistInfo;
  const kind = ds.target.kind;
  const guides: SnapGuide[] = [];

  if (kind === 'suptitle' || !ds.axesInfo) {
    const origX = info?.posX ?? 0.5;
    const origY = info?.posY ?? 0.98;
    let posX = origX + dxNorm;
    const posY = origY - dyNorm;

    if (!disableSnap && Math.abs(posX - 0.5) < 0.015) {
      posX = 0.5;
      guides.push({ orientation: 'v', pos: 0.5, label: 'fig center' });
    }

    const actualDx = posX - origX;
    const actualDy = -(posY - origY);
    return {
      posX,
      posY,
      ghostBbox: {
        x: ds.origBbox.x + actualDx,
        y: ds.origBbox.y + actualDy,
        w: ds.origBbox.w,
        h: ds.origBbox.h,
      },
      guides,
      coordLabel: 'transFigure',
    };
  }

  const ax = ds.axesInfo;
  const axW = Math.max(1e-6, ax.bbox.w);
  const axH = Math.max(1e-6, ax.bbox.h);
  const origX = info?.posX ?? (kind === 'ylabel' ? -0.1 : 0.5);
  const origY = info?.posY ?? (kind === 'title' ? 1.05 : kind === 'xlabel' ? -0.1 : 0.5);

  let posX = origX + dxNorm / axW;
  let posY = origY - dyNorm / axH;

  if (!disableSnap) {
    const normThresh = 0.012;
    if (kind === 'title' || kind === 'xlabel') {
      const axCenterNormX = ax.bbox.x + 0.5 * axW;
      const figCenterAxX = (0.5 - ax.bbox.x) / axW;
      if (Math.abs((posX - 0.5) * axW) < normThresh) {
        posX = 0.5;
        guides.push({ orientation: 'v', pos: axCenterNormX, label: 'x=0.50' });
      } else if (kind === 'title' && Math.abs((posX - figCenterAxX) * axW) < normThresh) {
        posX = figCenterAxX;
        guides.push({ orientation: 'v', pos: 0.5, label: 'fig center' });
      }
    } else if (kind === 'ylabel') {
      const axCenterNormY = ax.bbox.y + 0.5 * axH;
      if (Math.abs((posY - 0.5) * axH) < normThresh) {
        posY = 0.5;
        guides.push({ orientation: 'h', pos: axCenterNormY, label: 'y=0.50' });
      }
    }
  }

  const actualDx = (posX - origX) * axW;
  const actualDy = -(posY - origY) * axH;
  return {
    posX,
    posY,
    ghostBbox: {
      x: ds.origBbox.x + actualDx,
      y: ds.origBbox.y + actualDy,
      w: ds.origBbox.w,
      h: ds.origBbox.h,
    },
    guides,
    coordLabel: 'transAxes',
  };
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  scriptName,
  figures,
  activeFigIndex,
  onSelectFigure,
  tool,
  visionMode,
  onChangeVisionMode,
  selectedTarget,
  onSelectTarget,
  onCommitCommand,
  onRemoveAxes,
  onDeleteSeries,
  onUploadFile,
  onDropFiles,
  onOpenDataFiles,
  mountedFileNames,
  canReset,
  onReset,
  compactedCount,
  bootProgress,
  isRendering,
  runtimeStatus,
  runtimeError,
  onOpenCodeEditor,
}) => {
  const [autoFit, setAutoFit] = useState<boolean>(true);
  const [manualZoom, setManualZoom] = useState<number>(1);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [refKind, setRefKind] = useState<ReferenceMarkerKind>('axvline');
  const [hovered, setHovered] = useState<HitCandidate | null>(null);
  const [hoveredCorner, setHoveredCorner] = useState<ResizeCorner | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [liveHud, setLiveHud] = useState<string | null>(null);
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [inlineValue, setInlineValue] = useState<string>('');
  const [pendingAnnTip, setPendingAnnTip] = useState<{
    axesIndex: number;
    xy: [number, number];
    tipNorm: [number, number];
  } | null>(null);
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);
  const [isDragOverFile, setIsDragOverFile] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  const activeFig: FigureInfo | undefined = figures[activeFigIndex] ?? figures[0];

  // Track drafting-mat viewport dimensions so Auto-Fit adapts live to window resizes & Code Drawer toggles
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewportSize((prev) =>
        Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
          ? prev
          : { w: rect.width, h: rect.height }
      );
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Re-engage Auto-Fit whenever a different script or figure is opened
  useEffect(() => {
    setAutoFit(true);
  }, [scriptName, activeFigIndex]);

  // Compute exact scale factor so the full figure (even large multi-row/multi-col grids) fits inside viewport
  const fitZoom = useMemo(() => {
    if (!activeFig || viewportSize.w <= 0 || viewportSize.h <= 0) return 1;
    const baseW = (activeFig.widthPx / Math.max(1, activeFig.dpi)) * 96;
    const baseH = (activeFig.heightPx / Math.max(1, activeFig.dpi)) * 96;
    if (baseW <= 0 || baseH <= 0) return 1;
    const pad = 48; // 24px breathing room on each side
    const availW = Math.max(160, viewportSize.w - pad);
    const availH = Math.max(160, viewportSize.h - pad);
    const rawFit = Math.min(availW / baseW, availH / baseH, 1);
    return Math.max(0.15, Math.min(1, Number(rawFit.toFixed(3))));
  }, [activeFig, viewportSize]);

  const zoom = autoFit ? fitZoom : manualZoom;

  const stepZoom = (delta: number) => {
    const base = autoFit ? fitZoom : manualZoom;
    const step = base < 0.6 ? delta * 0.65 : delta;
    const next = Math.max(0.15, Math.min(3, Number((base + step).toFixed(2))));
    setAutoFit(false);
    setManualZoom(next);
  };

  const visibleAxes = useMemo<AxesInfo[]>(
    () => (activeFig?.axes ?? []).filter((a) => a.visible !== false),
    [activeFig]
  );

  // Order visible axes with INSET first so nested inset elements take click priority over their parent PRIMARY axes
  const orderedVisibleAxes = useMemo<AxesInfo[]>(() => {
    return [...visibleAxes].sort((a, b) => {
      const rank = (role: AxesInfo['role']) => (role === 'INSET' ? 0 : role === 'COLORBAR' ? 1 : 2);
      return rank(a.role) - rank(b.role);
    });
  }, [visibleAxes]);

  // Collect all rectangular hit-testable candidates in top-most priority order
  const hitCandidates = useMemo<HitCandidate[]>(() => {
    if (!activeFig) return [];
    const list: HitCandidate[] = [];
    const fi = activeFig.figIndex;

    // 1. Studio annotations (tip handle + text box)
    for (const ax of visibleAxes) {
      for (const ann of ax.addedAnnotations) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'added_annotation', elementId: ann.elementId },
          bbox: { x: ann.tipNorm[0] - 0.012, y: ann.tipNorm[1] - 0.014, w: 0.024, h: 0.028 },
          label: `Arrow Tip (${ann.text})`,
          subKind: 'tip',
          priority: 'high',
        });
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'added_annotation', elementId: ann.elementId },
          bbox: ann.textBbox,
          label: `Annotation "${ann.text}"`,
          subKind: 'text',
          priority: 'high',
        });
      }
    }

    // 2. Studio added texts (figure-level & axes-level)
    for (const t of activeFig.addedTexts) {
      list.push({
        target: { figIndex: fi, axesIndex: null, kind: 'added_text', elementId: t.elementId },
        bbox: t.bbox,
        label: `Text "${t.text}"`,
        priority: 'high',
      });
    }
    for (const ax of visibleAxes) {
      for (const t of ax.addedTexts) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'added_text', elementId: t.elementId },
          bbox: t.bbox,
          label: `Panel Tag "${t.text}"`,
          priority: 'high',
        });
      }
    }

    // 2.5 Script-native text boxes (e.g. ax.text() stat boxes / in-plot legends)
    for (const st of activeFig.scriptTexts ?? []) {
      if (!st.visible) continue;
      const preview = st.text.split('\n')[0].slice(0, 26);
      list.push({
        target: { figIndex: fi, axesIndex: null, kind: 'script_text', elementId: st.elementId },
        bbox: st.bbox,
        label: `Text Box "${preview}"`,
        priority: 'high',
      });
    }
    for (const ax of visibleAxes) {
      for (const st of ax.scriptTexts ?? []) {
        if (!st.visible) continue;
        const preview = st.text.split('\n')[0].slice(0, 26);
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'script_text', elementId: st.elementId },
          bbox: st.bbox,
          label: `Text Box "${preview}" (Axes ${ax.axesIndex})`,
          priority: 'high',
        });
      }
    }

    // 3. Legends (figure-level fig.legend(...) and subplot-level ax.legend(...))
    for (const fl of activeFig.figureLegends ?? []) {
      if (fl.exists && fl.visible && fl.bbox.w > 0) {
        list.push({
          target: {
            figIndex: fi,
            axesIndex: null,
            kind: 'legend',
            elementId: fl.elementId,
          },
          bbox: fl.bbox,
          label:
            (activeFig.figureLegends?.length ?? 0) > 1
              ? `Figure Legend #${fl.legendIndex + 1}`
              : 'Figure Legend',
          priority: 'high',
        });
      }
    }
    for (const ax of visibleAxes) {
      if (ax.legend.exists && ax.legend.visible && ax.legend.bbox.w > 0) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'legend' },
          bbox: ax.legend.bbox,
          label: `Legend (Axes ${ax.axesIndex})`,
          priority: 'high',
        });
      }
    }

    // 3.5 Reference Lines & Shaded Regions (draggable in data coordinates)
    for (const ax of visibleAxes) {
      for (const rm of ax.referenceMarkers ?? []) {
        const isVert = rm.markerKind === 'axvline' || rm.markerKind === 'axvspan';
        const hitW = isVert ? Math.max(rm.normRect.w, 0.014) : rm.normRect.w;
        const hitH = !isVert ? Math.max(rm.normRect.h, 0.014) : rm.normRect.h;
        const hitX = isVert ? rm.normCenter[0] - hitW / 2 : rm.normRect.x;
        const hitY = !isVert ? rm.normCenter[1] - hitH / 2 : rm.normRect.y;
        list.push({
          target: {
            figIndex: fi,
            axesIndex: ax.axesIndex,
            kind: 'reference_marker',
            elementId: rm.elementId,
          },
          bbox: { x: hitX, y: hitY, w: hitW, h: hitH },
          label: `${rm.label || rm.markerKind} (${Number(rm.value.toPrecision(4))}) · Drag to move`,
          priority: 'high',
        });
      }
    }

    // 4. Suptitle & Axes text labels (title, xlabel, ylabel)
    if (!activeFig.suptitle.isEmpty) {
      list.push({
        target: { figIndex: fi, axesIndex: null, kind: 'suptitle' },
        bbox: activeFig.suptitle.bbox,
        label: 'Figure Title · Drag to move · Double-click to edit',
        priority: 'high',
      });
    }

    for (const ax of orderedVisibleAxes) {
      if (!ax.title.isEmpty) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'title' },
          bbox: ax.title.bbox,
          label: `Title (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`}) · Drag to move · Double-click to edit`,
          priority: 'high',
        });
      }
      if (!ax.xlabel.isEmpty) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'xlabel' },
          bbox: ax.xlabel.bbox,
          label: `X-Label (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`}) · Drag to move · Double-click to edit`,
          priority: 'high',
        });
      }
      if (!ax.ylabel.isEmpty) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'ylabel' },
          bbox: ax.ylabel.bbox,
          label: `Y-Label (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`}) · Drag to move · Double-click to edit`,
          priority: 'high',
        });
      }
    }

    // 5. Tick strips
    for (const ax of orderedVisibleAxes) {
      if (ax.role === 'COLORBAR') continue;
      list.push({
        target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'xticks' },
        bbox: ax.xticks.stripBbox,
        label: `X-Ticks (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`})`,
        priority: 'high',
      });
      list.push({
        target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'yticks' },
        bbox: ax.yticks.stripBbox,
        label: `Y-Ticks (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`})`,
        priority: 'high',
      });
    }

    // 6. Empty label drop zones (lower priority so they don't shadow real labels)
    if (activeFig.suptitle.isEmpty) {
      list.push({
        target: { figIndex: fi, axesIndex: null, kind: 'suptitle' },
        bbox: activeFig.suptitle.bbox,
        label: 'Figure Title (double-click to add)',
        priority: 'empty_label',
      });
    }
    for (const ax of orderedVisibleAxes) {
      if (ax.title.isEmpty && (ax.role === 'PRIMARY' || ax.role === 'INSET')) {
        list.push({
          target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'title' },
          bbox: ax.title.bbox,
          label: `Title (${ax.role === 'INSET' ? 'Inset' : `Axes ${ax.axesIndex}`}) · Double-click to add`,
          priority: 'empty_label',
        });
      }
    }

    // 7. Axes frame (INSET before PRIMARY so clicking inside an inset selects the inset)
    for (const ax of orderedVisibleAxes) {
      list.push({
        target: { figIndex: fi, axesIndex: ax.axesIndex, kind: 'axes' },
        bbox: ax.bbox,
        label: `${ax.role === 'PRIMARY' ? 'Axes' : ax.role} ${ax.axesIndex}`,
        priority: 'axes',
      });
    }

    return list;
  }, [activeFig, visibleAxes, orderedVisibleAxes]);

  const getPointerNorm = (e: React.PointerEvent | React.MouseEvent): [number, number] | null => {
    const el = stageWrapRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  };

  const findSeriesHit = (
    nx: number,
    ny: number,
    mode: 'precise' | 'area'
  ): HitCandidate | null => {
    if (!activeFig) return null;
    const fi = activeFig.figIndex;

    for (const ax of orderedVisibleAxes) {
      if (ax.role === 'COLORBAR') continue;
      if (!pointInRect(nx, ny, ax.bbox, 0.008)) continue;

      if (mode === 'precise') {
        let bestCand: HitCandidate | null = null;
        let bestDist = 0.011;

        for (const s of ax.series ?? []) {
          if (s.deleted || !s.visible) continue;

          if (s.seriesKind === 'line' && s.points && s.points.length > 0) {
            const d = distToPolyline(nx, ny, s.points);
            if (d <= bestDist) {
              bestDist = d;
              bestCand = {
                target: {
                  figIndex: fi,
                  axesIndex: ax.axesIndex,
                  kind: 'series',
                  elementId: s.elementId,
                },
                bbox: s.bbox ?? ax.bbox,
                label: `Plot "${s.label}" (Axes ${ax.axesIndex}) · Click to select`,
                seriesInfo: s,
              };
            }
          } else if (s.seriesKind === 'bar' && s.rects && s.rects.length > 0) {
            const hitBar = s.rects.some((r) => pointInRect(nx, ny, r, 0.002));
            if (hitBar) {
              return {
                target: {
                  figIndex: fi,
                  axesIndex: ax.axesIndex,
                  kind: 'series',
                  elementId: s.elementId,
                },
                bbox: s.bbox ?? ax.bbox,
                label: `Bar Plot "${s.label}" (Axes ${ax.axesIndex}) · Click to select`,
                seriesInfo: s,
              };
            }
          } else if (s.seriesKind === 'collection' && s.points && s.points.length > 0) {
            let minD = Infinity;
            for (const [px, py] of s.points) {
              const d = Math.hypot(nx - px, ny - py);
              if (d < minD) minD = d;
            }
            if (minD <= 0.013 && minD <= bestDist + 0.002) {
              bestDist = minD;
              bestCand = {
                target: {
                  figIndex: fi,
                  axesIndex: ax.axesIndex,
                  kind: 'series',
                  elementId: s.elementId,
                },
                bbox: s.bbox ?? ax.bbox,
                label: `Scatter "${s.label}" (Axes ${ax.axesIndex}) · Click to select`,
                seriesInfo: s,
              };
            }
          }
        }
        if (bestCand) return bestCand;
      } else {
        // Area-based collections (fill_between, hexbin, pcolormesh) & images (imshow):
        // leave an outer border grip around the axes frame so users can always grab/drag the subplot
        if (isNearAxesBorder(nx, ny, ax.bbox, 0.016)) continue;
        for (const s of ax.series ?? []) {
          if (s.deleted || !s.visible) continue;
          const isArea =
            s.seriesKind === 'image' ||
            (s.seriesKind === 'collection' && (!s.points || s.points.length === 0));
          if (!isArea || !s.bbox) continue;
          if (pointInRect(nx, ny, s.bbox, 0)) {
            return {
              target: {
                figIndex: fi,
                axesIndex: ax.axesIndex,
                kind: 'series',
                elementId: s.elementId,
              },
              bbox: s.bbox,
              label: `Plot "${s.label}" (Axes ${ax.axesIndex}) · Click to select`,
              seriesInfo: s,
            };
          }
        }
      }
    }
    return null;
  };

  const findHit = (nx: number, ny: number): HitCandidate | null => {
    // 1. Top-priority interactive artists (annotations, text boxes, legends, labels, ticks)
    for (const cand of hitCandidates) {
      if (cand.priority !== 'high') continue;
      if (pointInRect(nx, ny, cand.bbox, cand.subKind === 'tip' ? 0.008 : 0.004)) {
        return cand;
      }
    }

    // 2. Direct geometric hit on plotted lines, bars, or scatter points
    const preciseSeries = findSeriesHit(nx, ny, 'precise');
    if (preciseSeries) return preciseSeries;

    // 3. Empty title/suptitle drop zones
    for (const cand of hitCandidates) {
      if (cand.priority !== 'empty_label') continue;
      if (pointInRect(nx, ny, cand.bbox, 0.004)) {
        return cand;
      }
    }

    // 4. Filled area collections (hexbin/fill_between/pcolormesh) & imshow heatmaps in interior
    const areaSeries = findSeriesHit(nx, ny, 'area');
    if (areaSeries) return areaSeries;

    // 5. Axes / subplot frame
    for (const cand of hitCandidates) {
      if (cand.priority !== 'axes') continue;
      if (pointInRect(nx, ny, cand.bbox, 0.004)) {
        return cand;
      }
    }
    return null;
  };

  const findAxesAtPoint = (nx: number, ny: number, pad = 0.02): AxesInfo | null => {
    if (!activeFig) return null;
    // Prefer INSET strictly inside first, then PRIMARY (visible axes only)
    for (const ax of visibleAxes) {
      if (ax.role === 'INSET' && pointInRect(nx, ny, ax.bbox, 0.005)) return ax;
    }
    for (const ax of visibleAxes) {
      if (ax.role === 'PRIMARY' && pointInRect(nx, ny, ax.bbox, pad)) return ax;
    }
    for (const ax of visibleAxes) {
      if (pointInRect(nx, ny, ax.bbox, pad)) return ax;
    }
    return null;
  };

  // Compute smart snap guides across sibling subplots for added_text tags
  const computeSnappedAxesCoords = (
    rawAxX: number,
    rawAxY: number,
    currentAx: AxesInfo,
    elementId: string,
    disableSnap: boolean
  ): { x: number; y: number; guides: SnapGuide[] } => {
    if (!activeFig || disableSnap) return { x: rawAxX, y: rawAxY, guides: [] };

    const thresh = 0.025; // ~6px on typical subplots
    let snappedX = rawAxX;
    let snappedY = rawAxY;
    const guides: SnapGuide[] = [];

    // Standard corner presets
    const xPresets = [0.02, 0.04, 0.5, 0.96, -0.12];
    const yPresets = [0.04, 0.5, 0.96, 1.05];

    // Collect matching transAxes coordinates from sibling subplots' text tags & script text boxes
    const siblingX: number[] = [];
    const siblingY: number[] = [];
    for (const other of visibleAxes) {
      if (other.axesIndex === currentAx.axesIndex) continue;
      for (const t of other.addedTexts) {
        if (t.elementId !== elementId) {
          siblingX.push(t.x);
          siblingY.push(t.y);
        }
      }
      for (const st of other.scriptTexts ?? []) {
        siblingX.push(st.x);
        siblingY.push(st.y);
      }
    }

    let matchedSiblingX = false;
    for (const sx of siblingX) {
      if (Math.abs(rawAxX - sx) < thresh) {
        snappedX = sx;
        matchedSiblingX = true;
        const [normX] = axesToNormCoords(sx, 0.5, currentAx);
        guides.push({ orientation: 'v', pos: normX, label: `x=${sx.toFixed(2)}` });
        break;
      }
    }
    if (!matchedSiblingX) {
      for (const px of xPresets) {
        if (Math.abs(rawAxX - px) < thresh * 0.7) {
          snappedX = px;
          const [normX] = axesToNormCoords(px, 0.5, currentAx);
          guides.push({ orientation: 'v', pos: normX, label: `x=${px.toFixed(2)}` });
          break;
        }
      }
    }

    let matchedSiblingY = false;
    for (const sy of siblingY) {
      if (Math.abs(rawAxY - sy) < thresh) {
        snappedY = sy;
        matchedSiblingY = true;
        const [, normY] = axesToNormCoords(0.5, sy, currentAx);
        guides.push({ orientation: 'h', pos: normY, label: `y=${sy.toFixed(2)}` });
        break;
      }
    }
    if (!matchedSiblingY) {
      for (const py of yPresets) {
        if (Math.abs(rawAxY - py) < thresh * 0.7) {
          snappedY = py;
          const [, normY] = axesToNormCoords(0.5, py, currentAx);
          guides.push({ orientation: 'h', pos: normY, label: `y=${py.toFixed(2)}` });
          break;
        }
      }
    }

    return { x: snappedX, y: snappedY, guides };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeFig || inlineEdit) return;
    if (e.button !== 0) return;
    const pt = getPointerNorm(e);
    if (!pt) return;
    const [nx, ny] = pt;

    // TOOL: Add Text / Panel Label (T)
    if (tool === 'text') {
      const ax = findAxesAtPoint(nx, ny, 0.045);
      const id = `tag_${Date.now().toString(36).slice(-5)}`;
      const existingCount =
        activeFig.addedTexts.length +
        activeFig.axes.reduce((acc, a) => acc + a.addedTexts.length, 0);
      const defaultLabel = `(${String.fromCharCode(97 + (existingCount % 26))})`;

      if (ax) {
        const [axX, axY] = normToAxesCoords(nx, ny, ax);
        const snapped = computeSnappedAxesCoords(axX, axY, ax, id, e.altKey);
        const target: ArtistTarget = {
          figIndex: activeFig.figIndex,
          axesIndex: ax.axesIndex,
          kind: 'added_text',
          elementId: id,
        };
        onCommitCommand({
          type: 'UpsertTextTag',
          target,
          elementId: id,
          text: defaultLabel,
          x: Number(snapped.x.toFixed(4)),
          y: Number(snapped.y.toFixed(4)),
          coordSpace: 'axes',
          fontsize: 12,
          fontweight: 'bold',
          color: '#0F172A',
          ha: 'left',
          va: 'top',
          bboxEnabled: false,
          bboxColor: '#FFFFFF',
        });
        onSelectTarget(target);
      } else {
        const target: ArtistTarget = {
          figIndex: activeFig.figIndex,
          axesIndex: null,
          kind: 'added_text',
          elementId: id,
        };
        onCommitCommand({
          type: 'UpsertTextTag',
          target,
          elementId: id,
          text: defaultLabel,
          x: Number(nx.toFixed(4)),
          y: Number((1 - ny).toFixed(4)),
          coordSpace: 'figure',
          fontsize: 12,
          fontweight: 'bold',
          color: '#0F172A',
          ha: 'left',
          va: 'top',
          bboxEnabled: false,
          bboxColor: '#FFFFFF',
        });
        onSelectTarget(target);
      }
      return;
    }

    // TOOL: Arrow Annotation (A) — 2-click placement
    if (tool === 'annotate') {
      if (!pendingAnnTip) {
        const ax = findAxesAtPoint(nx, ny, 0.01);
        if (!ax) return;
        const [dx, dy] = normToDataCoords(nx, ny, ax);
        setPendingAnnTip({
          axesIndex: ax.axesIndex,
          xy: [dx, dy],
          tipNorm: [nx, ny],
        });
        return;
      } else {
        const ax = activeFig.axes[pendingAnnTip.axesIndex];
        if (!ax) {
          setPendingAnnTip(null);
          return;
        }
        const [tx, ty] = normToAxesCoords(nx, ny, ax);
        const id = `ann_${Date.now().toString(36).slice(-5)}`;
        const target: ArtistTarget = {
          figIndex: activeFig.figIndex,
          axesIndex: ax.axesIndex,
          kind: 'added_annotation',
          elementId: id,
        };
        onCommitCommand({
          type: 'UpsertAnnotation',
          target,
          elementId: id,
          text: 'Peak',
          xy: [Number(pendingAnnTip.xy[0].toPrecision(4)), Number(pendingAnnTip.xy[1].toPrecision(4))],
          xytext: [Number(tx.toFixed(4)), Number(ty.toFixed(4))],
          fontsize: 10,
          fontweight: 'bold',
          color: '#0F172A',
          arrowstyle: '->',
          arrowColor: '#0F172A',
          linewidth: 1.5,
        });
        setPendingAnnTip(null);
        onSelectTarget(target);
        return;
      }
    }

    // TOOL: Interactive Tick Editor (K)
    if (tool === 'tick') {
      // Check if clicking an xticks or yticks strip
      for (const ax of visibleAxes) {
        if (ax.role === 'COLORBAR') continue;
        const inX = pointInRect(nx, ny, ax.xticks.stripBbox, 0.012);
        const inY = pointInRect(nx, ny, ax.yticks.stripBbox, 0.012);
        if (inX || inY) {
          const axisName: 'x' | 'y' = inX ? 'x' : 'y';
          const tickInfo = axisName === 'x' ? ax.xticks : ax.yticks;
          const target: ArtistTarget = {
            figIndex: activeFig.figIndex,
            axesIndex: ax.axesIndex,
            kind: axisName === 'x' ? 'xticks' : 'yticks',
          };
          onSelectTarget(target);

          if (tickInfo.scale === 'log' || tickInfo.isDate) {
            return;
          }

          // Alt+Click removes nearest existing tick
          if (e.altKey) {
            let bestIdx = -1;
            let bestDist = 0.03;
            tickInfo.marks.forEach((m, idx) => {
              const d = Math.hypot(m.normX - nx, m.normY - ny);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = idx;
              }
            });
            if (bestIdx !== -1 && tickInfo.values.length > 1) {
              const nextVals = tickInfo.values.filter((_, idx) => idx !== bestIdx);
              onCommitCommand({
                type: 'SetTicks',
                target,
                axis: axisName,
                mode: 'manual',
                manualValues: nextVals,
                minorTicks: tickInfo.minorTicks,
                rotation: tickInfo.rotation,
                fontsize: tickInfo.fontsize,
                direction: tickInfo.direction,
              });
            }
            return;
          }

          // Regular click adds a tick at exact cursor data coordinate
          const [dx, dy] = normToDataCoords(nx, ny, ax);
          const span =
            axisName === 'x' ? ax.xlim[1] - ax.xlim[0] : ax.ylim[1] - ax.ylim[0];
          const newVal = roundNiceTick(axisName === 'x' ? dx : dy, span);
          const existing = [...tickInfo.values];
          if (!existing.some((v) => Math.abs(v - newVal) < Math.abs(span) * 0.01)) {
            existing.push(newVal);
            existing.sort((a, b) => a - b);
            onCommitCommand({
              type: 'SetTicks',
              target,
              axis: axisName,
              mode: 'manual',
              manualValues: existing,
              minorTicks: tickInfo.minorTicks,
              rotation: tickInfo.rotation,
              fontsize: tickInfo.fontsize,
              direction: tickInfo.direction,
            });
          }
          return;
        }
      }
      return;
    }

    // TOOL: Reference Lines & Shaded Regions (R)
    if (tool === 'refline') {
      const ax = findAxesAtPoint(nx, ny, 0.015);
      if (!ax || ax.role === 'COLORBAR') return;
      const [dx, dy] = normToDataCoords(nx, ny, ax);
      const id = `ref_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`;
      const isX = refKind === 'axvline' || refKind === 'axvspan';
      const isSpan = refKind === 'axvspan' || refKind === 'axhspan';
      const lim = isX ? ax.xlim : ax.ylim;
      const scale = isX ? ax.xscale : ax.yscale;
      const centerVal = isX ? dx : dy;
      let val1 = Number(centerVal.toPrecision(4));
      let val2: number | undefined = undefined;
      if (isSpan) {
        if (scale === 'log' && lim[0] > 0 && lim[1] > 0 && centerVal > 0) {
          const halfLog = (Math.log10(lim[1]) - Math.log10(lim[0])) * 0.08;
          val1 = Number(Math.pow(10, Math.log10(centerVal) - halfLog).toPrecision(4));
          val2 = Number(Math.pow(10, Math.log10(centerVal) + halfLog).toPrecision(4));
        } else {
          const half = (lim[1] - lim[0]) * 0.08;
          val1 = Number((centerVal - half).toPrecision(4));
          val2 = Number((centerVal + half).toPrecision(4));
        }
      }
      const target: ArtistTarget = {
        figIndex: activeFig.figIndex,
        axesIndex: ax.axesIndex,
        kind: 'reference_marker',
        elementId: id,
      };
      onCommitCommand({
        type: 'UpsertRefMarker',
        target,
        elementId: id,
        markerKind: refKind,
        value: val1,
        value2: val2,
        label: '',
        color: isSpan ? '#2563EB' : '#DC2626',
        linestyle: isSpan ? '-' : '--',
        linewidth: 1.5,
        alpha: isSpan ? 0.16 : 0.9,
      });
      onSelectTarget(target);
      return;
    }

    // TOOL: Select & Move (V)
    // Check if user grabbed one of the 4 corner resize handles of a currently selected subplot/inset
    if (selectedTarget?.kind === 'axes' && selectedTarget.axesIndex !== null) {
      const selAx = activeFig.axes[selectedTarget.axesIndex];
      if (selAx && selAx.visible !== false) {
        const corner = hitCornerHandle(nx, ny, selAx.bbox);
        if (corner) {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setDragState({
            target: selectedTarget,
            resizeCorner: corner,
            startNormX: nx,
            startNormY: ny,
            currNormX: nx,
            currNormY: ny,
            origBbox: selAx.bbox,
            axesInfo: selAx,
            moved: false,
          });
          return;
        }
      }
    }

    const hit = findHit(nx, ny);
    if (!hit) {
      onSelectTarget({ figIndex: activeFig.figIndex, axesIndex: null, kind: 'figure' });
      return;
    }

    onSelectTarget(hit.target);

    // Begin 60 FPS drag for draggable artists (legend, added_text, added_annotation, axes/inset)
    if (hit.target.kind === 'axes' && hit.target.axesIndex !== null) {
      const ax = activeFig.axes[hit.target.axesIndex];
      if (!ax) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: ax.bbox,
        axesInfo: ax,
        moved: false,
      });
    } else if (hit.target.kind === 'legend' && hit.target.axesIndex !== null) {
      const ax = activeFig.axes[hit.target.axesIndex];
      if (!ax) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: ax.legend.bbox,
        origAnchorX: ax.legend.anchorX,
        origAnchorY: ax.legend.anchorY,
        axesInfo: ax,
        moved: false,
      });
    } else if (hit.target.kind === 'legend' && hit.target.axesIndex === null) {
      const fl =
        (activeFig.figureLegends ?? []).find((l) => l.elementId === hit.target.elementId) ??
        activeFig.figureLegends?.[0];
      if (!fl) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: fl.bbox,
        origAnchorX: fl.anchorX,
        origAnchorY: fl.anchorY,
        figureLegendInfo: fl,
        moved: false,
      });
    } else if (hit.target.kind === 'script_text') {
      const ax = hit.target.axesIndex !== null ? activeFig.axes[hit.target.axesIndex] : undefined;
      const st = ax
        ? (ax.scriptTexts ?? []).find((t) => t.elementId === hit.target.elementId)
        : (activeFig.scriptTexts ?? []).find((t) => t.elementId === hit.target.elementId);
      if (!st) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: st.bbox,
        axesInfo: ax,
        scriptTextInfo: st,
        moved: false,
      });
    } else if (hit.target.kind === 'added_text') {
      const ax = hit.target.axesIndex !== null ? activeFig.axes[hit.target.axesIndex] : undefined;
      const tag = ax
        ? ax.addedTexts.find((t) => t.elementId === hit.target.elementId)
        : activeFig.addedTexts.find((t) => t.elementId === hit.target.elementId);
      if (!tag) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: tag.bbox,
        axesInfo: ax,
        tagInfo: tag,
        moved: false,
      });
    } else if (hit.target.kind === 'added_annotation' && hit.target.axesIndex !== null) {
      const ax = activeFig.axes[hit.target.axesIndex];
      const ann = ax?.addedAnnotations.find((a) => a.elementId === hit.target.elementId);
      if (!ax || !ann) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        subKind: hit.subKind ?? 'text',
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: ann.textBbox,
        axesInfo: ax,
        annInfo: ann,
        moved: false,
      });
    } else if (hit.target.kind === 'suptitle' && !activeFig.suptitle.isEmpty) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: activeFig.suptitle.bbox,
        textArtistInfo: activeFig.suptitle,
        moved: false,
      });
    } else if (
      (hit.target.kind === 'title' ||
        hit.target.kind === 'xlabel' ||
        hit.target.kind === 'ylabel') &&
      hit.target.axesIndex !== null
    ) {
      const ax = activeFig.axes[hit.target.axesIndex];
      const info =
        hit.target.kind === 'title'
          ? ax?.title
          : hit.target.kind === 'xlabel'
            ? ax?.xlabel
            : ax?.ylabel;
      if (!ax || !info || info.isEmpty) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: info.bbox,
        axesInfo: ax,
        textArtistInfo: info,
        moved: false,
      });
    } else if (hit.target.kind === 'reference_marker' && hit.target.axesIndex !== null) {
      const ax = activeFig.axes[hit.target.axesIndex];
      const rm = (ax?.referenceMarkers ?? []).find((m) => m.elementId === hit.target.elementId);
      if (!ax || !rm) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDragState({
        target: hit.target,
        startNormX: nx,
        startNormY: ny,
        currNormX: nx,
        currNormY: ny,
        origBbox: rm.normRect,
        axesInfo: ax,
        refMarkerInfo: rm,
        moved: false,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeFig) return;
    const pt = getPointerNorm(e);
    if (!pt) return;
    const [nx, ny] = pt;
    setCursorNorm([nx, ny]);

    if (dragState) {
      const dxNorm = nx - dragState.startNormX;
      const dyNorm = ny - dragState.startNormY;
      const moved = dragState.moved || Math.hypot(dxNorm, dyNorm) > 0.003;

      if (dragState.target.kind === 'axes' && dragState.axesInfo) {
        const { rect, guides } = computeAxesDragRect(
          dragState,
          dxNorm,
          dyNorm,
          visibleAxes,
          e.altKey
        );
        const mplY = 1 - (rect.y + rect.h);
        const roleLabel =
          dragState.axesInfo.role === 'INSET'
            ? 'Inset'
            : `Axes ${dragState.axesInfo.axesIndex}`;
        const verb = dragState.resizeCorner ? 'Resize' : 'Move';
        setSnapGuides(guides);
        setLiveHud(
          `${verb} ${roleLabel} (x=${rect.x.toFixed(2)}, y=${mplY.toFixed(2)}, w=${rect.w.toFixed(2)}, h=${rect.h.toFixed(2)})`
        );
      } else if (dragState.target.kind === 'legend' && dragState.axesInfo) {
        const ax = dragState.axesInfo;
        const nextX = (dragState.origAnchorX ?? 0) + dxNorm / Math.max(1e-6, ax.bbox.w);
        const nextY = (dragState.origAnchorY ?? 0) - dyNorm / Math.max(1e-6, ax.bbox.h);
        setLiveHud(`Legend anchor (${nextX.toFixed(2)}, ${nextY.toFixed(2)}) transAxes`);
        setSnapGuides([]);
      } else if (dragState.target.kind === 'legend' && dragState.figureLegendInfo) {
        const nextX = (dragState.origAnchorX ?? 0) + dxNorm;
        const nextY = (dragState.origAnchorY ?? 0) - dyNorm;
        setLiveHud(`Figure Legend (${nextX.toFixed(2)}, ${nextY.toFixed(2)}) transFigure`);
        setSnapGuides([]);
      } else if (dragState.target.kind === 'script_text' && dragState.scriptTextInfo) {
        const st = dragState.scriptTextInfo;
        if (st.coordSpace === 'axes' && dragState.axesInfo) {
          const ax = dragState.axesInfo;
          const rawX = st.x + dxNorm / Math.max(1e-6, ax.bbox.w);
          const rawY = st.y - dyNorm / Math.max(1e-6, ax.bbox.h);
          const snapped = computeSnappedAxesCoords(rawX, rawY, ax, st.elementId, e.altKey);
          setSnapGuides(snapped.guides);
          setLiveHud(
            `Text Box (${snapped.x.toFixed(2)}, ${snapped.y.toFixed(2)}) transAxes${
              snapped.guides.length ? ' · Snapped' : ''
            }`
          );
        } else {
          const nextX = st.x + dxNorm;
          const nextY = st.y - dyNorm;
          setSnapGuides([]);
          setLiveHud(`Text Box (${nextX.toFixed(2)}, ${nextY.toFixed(2)}) transFigure`);
        }
      } else if (dragState.target.kind === 'added_text' && dragState.tagInfo) {
        const tag = dragState.tagInfo;
        if (tag.coordSpace === 'axes' && dragState.axesInfo) {
          const ax = dragState.axesInfo;
          const rawX = tag.x + dxNorm / Math.max(1e-6, ax.bbox.w);
          const rawY = tag.y - dyNorm / Math.max(1e-6, ax.bbox.h);
          const snapped = computeSnappedAxesCoords(rawX, rawY, ax, tag.elementId, e.altKey);
          setSnapGuides(snapped.guides);
          setLiveHud(
            `Tag (${snapped.x.toFixed(2)}, ${snapped.y.toFixed(2)}) transAxes${
              snapped.guides.length ? ' · Snapped' : ''
            }`
          );
        } else {
          const nextX = tag.x + dxNorm;
          const nextY = tag.y - dyNorm;
          setSnapGuides([]);
          setLiveHud(`Tag (${nextX.toFixed(2)}, ${nextY.toFixed(2)}) transFigure`);
        }
      } else if (dragState.target.kind === 'added_annotation' && dragState.axesInfo && dragState.annInfo) {
        const ax = dragState.axesInfo;
        if (dragState.subKind === 'tip') {
          const [dataX, dataY] = normToDataCoords(nx, ny, ax);
          setLiveHud(`Arrow tip (${dataX.toPrecision(4)}, ${dataY.toPrecision(4)}) data`);
        } else {
          const nextX = dragState.annInfo.xytext[0] + dxNorm / Math.max(1e-6, ax.bbox.w);
          const nextY = dragState.annInfo.xytext[1] - dyNorm / Math.max(1e-6, ax.bbox.h);
          setLiveHud(`Callout (${nextX.toFixed(2)}, ${nextY.toFixed(2)}) transAxes`);
        }
        setSnapGuides([]);
      } else if (
        dragState.target.kind === 'reference_marker' &&
        dragState.axesInfo &&
        dragState.refMarkerInfo
      ) {
        const ax = dragState.axesInfo;
        const rm = dragState.refMarkerInfo;
        const isX = rm.markerKind === 'axvline' || rm.markerKind === 'axvspan';
        const isSpan = rm.markerKind === 'axvspan' || rm.markerKind === 'axhspan';
        const [startDataX, startDataY] = normToDataCoords(
          dragState.startNormX,
          dragState.startNormY,
          ax
        );
        const [currDataX, currDataY] = normToDataCoords(nx, ny, ax);
        const scale = isX ? ax.xscale : ax.yscale;
        if (!isSpan) {
          const val = isX ? currDataX : currDataY;
          setLiveHud(`${rm.markerKind} ${isX ? 'x' : 'y'} = ${val.toPrecision(4)}`);
        } else if (
          scale === 'log' &&
          rm.value > 0 &&
          (rm.value2 ?? rm.value) > 0 &&
          (isX ? startDataX > 0 && currDataX > 0 : startDataY > 0 && currDataY > 0)
        ) {
          const ratio = isX ? currDataX / startDataX : currDataY / startDataY;
          setLiveHud(
            `${rm.markerKind} [${(rm.value * ratio).toPrecision(4)}, ${((rm.value2 ?? rm.value) * ratio).toPrecision(4)}]`
          );
        } else {
          const delta = isX ? currDataX - startDataX : currDataY - startDataY;
          setLiveHud(
            `${rm.markerKind} [${(rm.value + delta).toPrecision(4)}, ${((rm.value2 ?? rm.value) + delta).toPrecision(4)}]`
          );
        }
        setSnapGuides([]);
      } else if (isDraggableTextKind(dragState.target.kind) && dragState.textArtistInfo) {
        const res = computeTextArtistDrag(dragState, dxNorm, dyNorm, e.altKey);
        const kindLabel =
          dragState.target.kind === 'suptitle'
            ? 'Figure Title'
            : dragState.target.kind === 'title'
              ? 'Title'
              : dragState.target.kind === 'xlabel'
                ? 'X-Label'
                : 'Y-Label';
        setSnapGuides(res.guides);
        setLiveHud(
          `${kindLabel} (${res.posX.toFixed(2)}, ${res.posY.toFixed(2)}) ${res.coordLabel}${
            res.guides.length ? ' · Snapped' : ''
          }`
        );
      }

      setDragState({ ...dragState, currNormX: nx, currNormY: ny, disableSnap: e.altKey, moved });
      return;
    }

    // Idle hover coordinate HUD for T, A, K, R modes
    if (tool === 'text' || tool === 'annotate' || tool === 'tick' || tool === 'refline') {
      setHoveredCorner(null);
      const ax = findAxesAtPoint(nx, ny, 0.03);
      if (ax) {
        if (tool === 'text') {
          const [axX, axY] = normToAxesCoords(nx, ny, ax);
          setLiveHud(`Axes ${ax.axesIndex} (${axX.toFixed(2)}, ${axY.toFixed(2)}) transAxes`);
        } else if (tool === 'refline') {
          const [dx, dy] = normToDataCoords(nx, ny, ax);
          const isX = refKind === 'axvline' || refKind === 'axvspan';
          setLiveHud(
            `Click to place ${refKind} at ${isX ? `x=${dx.toPrecision(4)}` : `y=${dy.toPrecision(4)}`}`
          );
        } else {
          const [dx, dy] = normToDataCoords(nx, ny, ax);
          setLiveHud(
            tool === 'tick'
              ? `Click spine to add · Alt+Click to remove · (${dx.toPrecision(3)}, ${dy.toPrecision(3)})`
              : pendingAnnTip
                ? `Click to place label text (${dx.toPrecision(3)}, ${dy.toPrecision(3)})`
                : `Click to anchor arrow tip (${dx.toPrecision(3)}, ${dy.toPrecision(3)})`
          );
        }
      } else {
        setLiveHud(null);
      }
      setHovered(null);
      return;
    }

    // Select mode: check corner resize handle of selected axes first
    if (selectedTarget?.kind === 'axes' && selectedTarget.axesIndex !== null) {
      const selAx = activeFig.axes[selectedTarget.axesIndex];
      if (selAx && selAx.visible !== false) {
        const corner = hitCornerHandle(nx, ny, selAx.bbox);
        if (corner) {
          setHoveredCorner(corner);
          setHovered(null);
          setLiveHud(
            `Drag corner to resize ${selAx.role === 'INSET' ? 'Inset' : `Axes ${selAx.axesIndex}`}`
          );
          return;
        }
      }
    }
    setHoveredCorner(null);

    // Select mode: instant 60 FPS hit-testing
    const hit = findHit(nx, ny);
    setHovered(hit);
    setLiveHud(hit ? (hit.target.kind === 'axes' ? `${hit.label} · Drag to move` : hit.label) : null);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const ds = dragState;
    setDragState(null);
    setSnapGuides([]);
    setLiveHud(null);

    if (!ds.moved) return;

    const dxNorm = ds.currNormX - ds.startNormX;
    const dyNorm = ds.currNormY - ds.startNormY;

    if (ds.target.kind === 'axes' && ds.axesInfo && activeFig) {
      const { rect } = computeAxesDragRect(ds, dxNorm, dyNorm, visibleAxes, e.altKey);
      const mplY = 1 - (rect.y + rect.h);
      onCommitCommand({
        type: 'MoveAxes',
        target: ds.target,
        x: Number(rect.x.toFixed(4)),
        y: Number(mplY.toFixed(4)),
        w: Number(rect.w.toFixed(4)),
        h: Number(rect.h.toFixed(4)),
      });
    } else if (ds.target.kind === 'legend' && ds.axesInfo) {
      const ax = ds.axesInfo;
      const nextX = (ds.origAnchorX ?? 0) + dxNorm / Math.max(1e-6, ax.bbox.w);
      const nextY = (ds.origAnchorY ?? 0) - dyNorm / Math.max(1e-6, ax.bbox.h);
      onCommitCommand({
        type: 'MoveLegend',
        target: ds.target,
        bboxX: Number(nextX.toFixed(4)),
        bboxY: Number(nextY.toFixed(4)),
        loc: 'lower left',
      });
    } else if (ds.target.kind === 'legend' && ds.figureLegendInfo) {
      const nextX = (ds.origAnchorX ?? 0) + dxNorm;
      const nextY = (ds.origAnchorY ?? 0) - dyNorm;
      onCommitCommand({
        type: 'MoveLegend',
        target: ds.target,
        legendIndex: ds.figureLegendInfo.legendIndex,
        bboxX: Number(nextX.toFixed(4)),
        bboxY: Number(nextY.toFixed(4)),
        loc: 'lower left',
      });
    } else if (ds.target.kind === 'script_text' && ds.scriptTextInfo) {
      const st = ds.scriptTextInfo;
      if (st.coordSpace === 'axes' && ds.axesInfo) {
        const ax = ds.axesInfo;
        const rawX = st.x + dxNorm / Math.max(1e-6, ax.bbox.w);
        const rawY = st.y - dyNorm / Math.max(1e-6, ax.bbox.h);
        const snapped = computeSnappedAxesCoords(rawX, rawY, ax, st.elementId, e.altKey);
        onCommitCommand({
          type: 'EditScriptText',
          target: ds.target,
          textIndex: st.textIndex,
          coordSpace: 'axes',
          x: Number(snapped.x.toFixed(4)),
          y: Number(snapped.y.toFixed(4)),
          needsAxesTransform: st.needsAxesTransform,
          fontsize: st.fontsize,
          fontweight: st.fontweight === 'bold' ? 'bold' : 'normal',
          color: st.color,
          ha: st.ha,
          va: st.va,
          visible: st.visible,
        });
      } else {
        onCommitCommand({
          type: 'EditScriptText',
          target: ds.target,
          textIndex: st.textIndex,
          coordSpace: 'figure',
          x: Number((st.x + dxNorm).toFixed(4)),
          y: Number((st.y - dyNorm).toFixed(4)),
          fontsize: st.fontsize,
          fontweight: st.fontweight === 'bold' ? 'bold' : 'normal',
          color: st.color,
          ha: st.ha,
          va: st.va,
          visible: st.visible,
        });
      }
    } else if (ds.target.kind === 'added_text' && ds.tagInfo) {
      const tag = ds.tagInfo;
      if (tag.coordSpace === 'axes' && ds.axesInfo) {
        const ax = ds.axesInfo;
        const rawX = tag.x + dxNorm / Math.max(1e-6, ax.bbox.w);
        const rawY = tag.y - dyNorm / Math.max(1e-6, ax.bbox.h);
        const snapped = computeSnappedAxesCoords(rawX, rawY, ax, tag.elementId, e.altKey);
        onCommitCommand({
          type: 'UpsertTextTag',
          target: ds.target,
          elementId: tag.elementId,
          text: tag.text,
          x: Number(snapped.x.toFixed(4)),
          y: Number(snapped.y.toFixed(4)),
          coordSpace: 'axes',
          fontsize: tag.fontsize,
          fontweight: tag.fontweight === 'bold' ? 'bold' : 'normal',
          color: tag.color,
          ha: tag.ha,
          va: tag.va,
          bboxEnabled: tag.bboxEnabled,
          bboxColor: tag.bboxColor,
        });
      } else {
        onCommitCommand({
          type: 'UpsertTextTag',
          target: ds.target,
          elementId: tag.elementId,
          text: tag.text,
          x: Number((tag.x + dxNorm).toFixed(4)),
          y: Number((tag.y - dyNorm).toFixed(4)),
          coordSpace: 'figure',
          fontsize: tag.fontsize,
          fontweight: tag.fontweight === 'bold' ? 'bold' : 'normal',
          color: tag.color,
          ha: tag.ha,
          va: tag.va,
          bboxEnabled: tag.bboxEnabled,
          bboxColor: tag.bboxColor,
        });
      }
    } else if (ds.target.kind === 'added_annotation' && ds.axesInfo && ds.annInfo) {
      const ax = ds.axesInfo;
      const ann = ds.annInfo;
      if (ds.subKind === 'tip') {
        const [dataX, dataY] = normToDataCoords(ds.currNormX, ds.currNormY, ax);
        onCommitCommand({
          type: 'UpsertAnnotation',
          target: ds.target,
          elementId: ann.elementId,
          text: ann.text,
          xy: [Number(dataX.toPrecision(4)), Number(dataY.toPrecision(4))],
          xytext: ann.xytext,
          fontsize: ann.fontsize,
          fontweight: ann.fontweight === 'bold' ? 'bold' : 'normal',
          color: ann.color,
          arrowstyle: ann.arrowstyle,
          arrowColor: ann.arrowColor,
          linewidth: ann.linewidth,
        });
      } else {
        const nextX = ann.xytext[0] + dxNorm / Math.max(1e-6, ax.bbox.w);
        const nextY = ann.xytext[1] - dyNorm / Math.max(1e-6, ax.bbox.h);
        onCommitCommand({
          type: 'UpsertAnnotation',
          target: ds.target,
          elementId: ann.elementId,
          text: ann.text,
          xy: ann.xy,
          xytext: [Number(nextX.toFixed(4)), Number(nextY.toFixed(4))],
          fontsize: ann.fontsize,
          fontweight: ann.fontweight === 'bold' ? 'bold' : 'normal',
          color: ann.color,
          arrowstyle: ann.arrowstyle,
          arrowColor: ann.arrowColor,
          linewidth: ann.linewidth,
        });
      }
    } else if (ds.target.kind === 'reference_marker' && ds.axesInfo && ds.refMarkerInfo) {
      const ax = ds.axesInfo;
      const rm = ds.refMarkerInfo;
      const isX = rm.markerKind === 'axvline' || rm.markerKind === 'axvspan';
      const isSpan = rm.markerKind === 'axvspan' || rm.markerKind === 'axhspan';
      const [startDataX, startDataY] = normToDataCoords(ds.startNormX, ds.startNormY, ax);
      const [currDataX, currDataY] = normToDataCoords(ds.currNormX, ds.currNormY, ax);
      const scale = isX ? ax.xscale : ax.yscale;

      let nextVal = rm.value;
      let nextVal2 = rm.value2;

      if (!isSpan) {
        nextVal = Number((isX ? currDataX : currDataY).toPrecision(5));
      } else if (
        scale === 'log' &&
        rm.value > 0 &&
        (rm.value2 ?? rm.value) > 0 &&
        (isX ? startDataX > 0 && currDataX > 0 : startDataY > 0 && currDataY > 0)
      ) {
        const ratio = isX ? currDataX / startDataX : currDataY / startDataY;
        nextVal = Number((rm.value * ratio).toPrecision(5));
        nextVal2 = Number(((rm.value2 ?? rm.value) * ratio).toPrecision(5));
      } else {
        const delta = isX ? currDataX - startDataX : currDataY - startDataY;
        nextVal = Number((rm.value + delta).toPrecision(5));
        nextVal2 = Number(((rm.value2 ?? rm.value) + delta).toPrecision(5));
      }

      onCommitCommand({
        type: 'UpsertRefMarker',
        target: ds.target,
        elementId: rm.elementId,
        markerKind: rm.markerKind,
        value: nextVal,
        value2: isSpan ? nextVal2 : undefined,
        label: rm.label,
        color: rm.color,
        linestyle: rm.linestyle,
        linewidth: rm.linewidth,
        alpha: rm.alpha,
      });
    } else if (isDraggableTextKind(ds.target.kind) && ds.textArtistInfo) {
      const info = ds.textArtistInfo;
      const res = computeTextArtistDrag(ds, dxNorm, dyNorm, e.altKey);
      onCommitCommand({
        type: 'SetText',
        target: ds.target,
        text: info.text,
        fontsize: info.fontsize,
        fontweight: info.fontweight === 'bold' ? 'bold' : 'normal',
        color: info.color,
        pad: ds.target.kind === 'suptitle' ? undefined : info.pad,
        posX: Number(res.posX.toFixed(4)),
        posY: Number(res.posY.toFixed(4)),
      });
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeFig || tool !== 'select') return;
    const pt = getPointerNorm(e);
    if (!pt) return;
    const hit = findHit(pt[0], pt[1]);
    if (!hit) return;

    const t = hit.target;
    if (t.kind === 'suptitle') {
      const s = activeFig.suptitle;
      setInlineEdit({
        target: t,
        bbox: s.bbox,
        initialText: s.text,
        fontsize: s.fontsize,
        fontweight: s.fontweight === 'bold' ? 'bold' : 'normal',
        color: s.color,
        ...(s.hasCustomPos && s.posX !== undefined && s.posY !== undefined
          ? { posX: s.posX, posY: s.posY }
          : {}),
      });
      setInlineValue(s.text);
      return;
    }

    if ((t.kind === 'title' || t.kind === 'xlabel' || t.kind === 'ylabel') && t.axesIndex !== null) {
      const ax = activeFig.axes[t.axesIndex];
      if (!ax) return;
      const info = t.kind === 'title' ? ax.title : t.kind === 'xlabel' ? ax.xlabel : ax.ylabel;
      setInlineEdit({
        target: t,
        bbox: info.bbox,
        initialText: info.text,
        fontsize: info.fontsize,
        fontweight: info.fontweight === 'bold' ? 'bold' : 'normal',
        color: info.color,
        pad: info.pad,
        ...(info.hasCustomPos && info.posX !== undefined && info.posY !== undefined
          ? { posX: info.posX, posY: info.posY }
          : {}),
      });
      setInlineValue(info.text);
      return;
    }

    if (t.kind === 'script_text') {
      const ax = t.axesIndex !== null ? activeFig.axes[t.axesIndex] : undefined;
      const st = ax
        ? (ax.scriptTexts ?? []).find((x) => x.elementId === t.elementId)
        : (activeFig.scriptTexts ?? []).find((x) => x.elementId === t.elementId);
      if (!st || st.text.includes('\n')) return;
      setInlineEdit({
        target: t,
        bbox: st.bbox,
        initialText: st.text,
        fontsize: st.fontsize,
        fontweight: st.fontweight === 'bold' ? 'bold' : 'normal',
        color: st.color,
        scriptTextInfo: st,
      });
      setInlineValue(st.text);
      return;
    }

    if (t.kind === 'added_text') {
      const ax = t.axesIndex !== null ? activeFig.axes[t.axesIndex] : undefined;
      const tag = ax
        ? ax.addedTexts.find((x) => x.elementId === t.elementId)
        : activeFig.addedTexts.find((x) => x.elementId === t.elementId);
      if (!tag) return;
      setInlineEdit({
        target: t,
        bbox: tag.bbox,
        initialText: tag.text,
        fontsize: tag.fontsize,
        fontweight: tag.fontweight === 'bold' ? 'bold' : 'normal',
        color: tag.color,
        tagInfo: tag,
      });
      setInlineValue(tag.text);
      return;
    }

    if (t.kind === 'added_annotation' && t.axesIndex !== null) {
      const ax = activeFig.axes[t.axesIndex];
      const ann = ax?.addedAnnotations.find((a) => a.elementId === t.elementId);
      if (!ann) return;
      setInlineEdit({
        target: t,
        bbox: ann.textBbox,
        initialText: ann.text,
        fontsize: ann.fontsize,
        fontweight: ann.fontweight === 'bold' ? 'bold' : 'normal',
        color: ann.color,
        annInfo: ann,
      });
      setInlineValue(ann.text);
    }
  };

  const commitInlineEdit = () => {
    if (!inlineEdit) return;
    const val = inlineValue;
    if (val !== inlineEdit.initialText) {
      if (inlineEdit.scriptTextInfo) {
        const st = inlineEdit.scriptTextInfo;
        onCommitCommand({
          type: 'EditScriptText',
          target: inlineEdit.target,
          textIndex: st.textIndex,
          coordSpace: st.coordSpace,
          x: st.x,
          y: st.y,
          needsAxesTransform: st.needsAxesTransform,
          text: val,
          fontsize: st.fontsize,
          fontweight: inlineEdit.fontweight,
          color: inlineEdit.color,
          ha: st.ha,
          va: st.va,
          visible: st.visible,
        });
      } else if (inlineEdit.tagInfo) {
        const tag = inlineEdit.tagInfo;
        onCommitCommand({
          type: 'UpsertTextTag',
          target: inlineEdit.target,
          elementId: tag.elementId,
          text: val,
          x: tag.x,
          y: tag.y,
          coordSpace: tag.coordSpace,
          fontsize: tag.fontsize,
          fontweight: inlineEdit.fontweight,
          color: inlineEdit.color,
          ha: tag.ha,
          va: tag.va,
          bboxEnabled: tag.bboxEnabled,
          bboxColor: tag.bboxColor,
        });
      } else if (inlineEdit.annInfo) {
        const ann = inlineEdit.annInfo;
        onCommitCommand({
          type: 'UpsertAnnotation',
          target: inlineEdit.target,
          elementId: ann.elementId,
          text: val,
          xy: ann.xy,
          xytext: ann.xytext,
          fontsize: ann.fontsize,
          fontweight: inlineEdit.fontweight,
          color: inlineEdit.color,
          arrowstyle: ann.arrowstyle,
          arrowColor: ann.arrowColor,
          linewidth: ann.linewidth,
        });
      } else {
        onCommitCommand({
          type: 'SetText',
          target: inlineEdit.target,
          text: val,
          fontsize: inlineEdit.fontsize,
          fontweight: inlineEdit.fontweight,
          color: inlineEdit.color,
          pad: inlineEdit.pad,
          ...(inlineEdit.posX !== undefined && inlineEdit.posY !== undefined
            ? { posX: inlineEdit.posX, posY: inlineEdit.posY }
            : {}),
        });
      }
    }
    setInlineEdit(null);
  };

  // Selected series object (for geometric highlight & quick Delete Plot action)
  const selectedSeries = useMemo<{ axes: AxesInfo; series: SeriesInfo } | null>(() => {
    if (
      !selectedTarget ||
      !activeFig ||
      selectedTarget.figIndex !== activeFig.figIndex ||
      selectedTarget.kind !== 'series' ||
      selectedTarget.axesIndex === null
    ) {
      return null;
    }
    const ax = activeFig.axes[selectedTarget.axesIndex];
    if (!ax || ax.visible === false) return null;
    const s = (ax.series ?? []).find((item) => item.elementId === selectedTarget.elementId);
    if (!s || s.deleted) return null;
    return { axes: ax, series: s };
  }, [selectedTarget, activeFig]);

  const openInlineTitleEditor = (axesIndex: number | null) => {
    if (!activeFig) return;
    if (axesIndex === null) {
      const s = activeFig.suptitle;
      const target: ArtistTarget = { figIndex: activeFig.figIndex, axesIndex: null, kind: 'suptitle' };
      onSelectTarget(target);
      setInlineEdit({
        target,
        bbox: s.bbox,
        initialText: s.text,
        fontsize: s.fontsize,
        fontweight: s.fontweight === 'bold' ? 'bold' : 'normal',
        color: s.color,
        ...(s.hasCustomPos && s.posX !== undefined && s.posY !== undefined
          ? { posX: s.posX, posY: s.posY }
          : {}),
      });
      setInlineValue(s.text);
      return;
    }
    const ax = activeFig.axes[axesIndex];
    if (!ax || ax.visible === false) return;
    const info = ax.title;
    const target: ArtistTarget = { figIndex: activeFig.figIndex, axesIndex, kind: 'title' };
    onSelectTarget(target);
    setInlineEdit({
      target,
      bbox: info.bbox,
      initialText: info.text,
      fontsize: info.fontsize,
      fontweight: info.fontweight === 'bold' ? 'bold' : 'normal',
      color: info.color,
      pad: info.pad,
      ...(info.hasCustomPos && info.posX !== undefined && info.posY !== undefined
        ? { posX: info.posX, posY: info.posY }
        : {}),
    });
    setInlineValue(info.text);
  };

  // Determine selected bounding box for overlay rendering
  const selectedBbox = useMemo<NormRect | null>(() => {
    if (!selectedTarget || !activeFig || selectedTarget.figIndex !== activeFig.figIndex) return null;
    if (selectedTarget.kind === 'figure') return { x: 0.005, y: 0.005, w: 0.99, h: 0.99 };
    if (selectedTarget.kind === 'series') return null; // Rendered via geometric series overlay
    const found = hitCandidates.find(
      (c) => targetsEqual(c.target, selectedTarget) && c.subKind !== 'tip'
    );
    return found?.bbox ?? null;
  }, [selectedTarget, activeFig, hitCandidates]);

  // Compute live drag ghost bbox
  const dragGhostBbox = useMemo<NormRect | null>(() => {
    if (!dragState || !dragState.moved) return null;
    if (dragState.subKind === 'tip') return null;
    const dx = dragState.currNormX - dragState.startNormX;
    const dy = dragState.currNormY - dragState.startNormY;
    if (dragState.target.kind === 'axes' && activeFig) {
      return computeAxesDragRect(dragState, dx, dy, visibleAxes, false).rect;
    }
    if (dragState.target.kind === 'reference_marker' && dragState.refMarkerInfo && dragState.axesInfo) {
      const rm = dragState.refMarkerInfo;
      const axB = dragState.axesInfo.bbox;
      const isVert = rm.markerKind === 'axvline' || rm.markerKind === 'axvspan';
      if (isVert) {
        const nextX = Math.max(axB.x, Math.min(axB.x + axB.w - dragState.origBbox.w, dragState.origBbox.x + dx));
        return { x: nextX, y: axB.y, w: Math.max(0.004, dragState.origBbox.w), h: axB.h };
      }
      const nextY = Math.max(axB.y, Math.min(axB.y + axB.h - dragState.origBbox.h, dragState.origBbox.y + dy));
      return { x: axB.x, y: nextY, w: axB.w, h: Math.max(0.004, dragState.origBbox.h) };
    }
    if (isDraggableTextKind(dragState.target.kind) && dragState.textArtistInfo) {
      return computeTextArtistDrag(dragState, dx, dy, Boolean(dragState.disableSnap)).ghostBbox;
    }
    return {
      x: dragState.origBbox.x + dx,
      y: dragState.origBbox.y + dy,
      w: dragState.origBbox.w,
      h: dragState.origBbox.h,
    };
  }, [dragState, activeFig, visibleAxes]);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverFile(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      onDropFiles(dropped);
    }
  };

  const cursorClass =
    tool === 'text' || tool === 'annotate' || tool === 'tick' || tool === 'refline'
      ? 'cursor-crosshair'
      : dragState?.resizeCorner === 'nw' || dragState?.resizeCorner === 'se' || hoveredCorner === 'nw' || hoveredCorner === 'se'
        ? 'cursor-nwse-resize'
        : dragState?.resizeCorner === 'ne' || dragState?.resizeCorner === 'sw' || hoveredCorner === 'ne' || hoveredCorner === 'sw'
          ? 'cursor-nesw-resize'
          : dragState?.moved
            ? 'cursor-grabbing'
            : hovered &&
                (hovered.target.kind === 'legend' ||
                  hovered.target.kind === 'script_text' ||
                  hovered.target.kind === 'added_text' ||
                  hovered.target.kind === 'added_annotation' ||
                  hovered.target.kind === 'reference_marker' ||
                  hovered.target.kind === 'axes' ||
                  (hovered.priority === 'high' && isDraggableTextKind(hovered.target.kind)))
              ? 'cursor-grab'
              : hovered
                ? 'cursor-pointer'
                : 'cursor-default';

  return (
    <section
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#F8FAFC] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOverFile(true);
      }}
      onDragLeave={() => setIsDragOverFile(false)}
      onDrop={handleFileDrop}
    >
      {/* Quiet workspace sub-header bar (no pill clutter, clean typographic metadata) */}
      <div className="h-10 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
          <span className="font-mono font-medium text-slate-900 truncate">{scriptName}</span>
          {activeFig && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {activeFig.figsize[0].toFixed(1)} × {activeFig.figsize[1].toFixed(1)} in
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {Math.round(activeFig.dpi)} DPI
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {compactedCount} {compactedCount === 1 ? 'edit' : 'edits'}
              </span>
            </>
          )}
          {(isRendering || runtimeStatus) && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-blue-600 font-medium whitespace-nowrap">
                {runtimeStatus ?? 'Updating…'}
              </span>
            </>
          )}
        </div>

        {/* Multi-figure switcher + zoom + upload .py */}
        <div className="flex items-center gap-3 shrink-0">
          {figures.length > 1 && (
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
              {figures.map((f, idx) => (
                <button
                  key={f.figNumber}
                  type="button"
                  onClick={() => onSelectFigure(idx)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    idx === activeFigIndex
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Figure {f.figNumber}
                </button>
              ))}
            </div>
          )}

          {/* Live Colorblind / Grayscale Vision Preview Selector */}
          <div
            className={`inline-flex items-center gap-1.5 border rounded-md px-2 py-0.5 ${
              visionMode !== 'normal'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
            title="Live Color Vision & Print Legibility Preview (preview only, exports unaffected)"
          >
            <Eye
              className={`w-3.5 h-3.5 shrink-0 ${
                visionMode !== 'normal' ? 'text-amber-600' : 'text-slate-400'
              }`}
            />
            <select
              aria-label="Color vision preview mode"
              value={visionMode}
              onChange={(e) => onChangeVisionMode(e.target.value as VisionMode)}
              className="text-xs font-medium bg-transparent outline-none cursor-pointer pr-0.5"
            >
              {VISION_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-0.5 border border-slate-200 rounded-md px-1 py-0.5 bg-white">
            <button
              type="button"
              onClick={() => stepZoom(-0.15)}
              title="Zoom Out"
              aria-label="Zoom Out"
              className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!autoFit && Math.abs(manualZoom - 1) < 0.01) {
                  setAutoFit(true);
                } else {
                  setAutoFit(false);
                  setManualZoom(1);
                }
              }}
              title={
                !autoFit && Math.abs(manualZoom - 1) < 0.01
                  ? 'Switch to Auto-Fit'
                  : 'View at 100% actual size'
              }
              aria-label="Toggle 100% zoom"
              className="text-xs font-mono tabular-nums text-slate-700 hover:text-slate-950 w-10 text-center cursor-pointer rounded hover:bg-slate-100 py-0.5"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(0.15)}
              title="Zoom In"
              aria-label="Zoom In"
              className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setAutoFit(true)}
              title="Auto-Fit figure to viewport"
              aria-label="Auto-Fit figure to viewport"
              aria-pressed={autoFit}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ml-0.5 border-l border-slate-200 pl-1.5 ${
                autoFit
                  ? 'text-blue-700 bg-blue-50'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              Fit
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".py"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={onReset}
            disabled={!canReset}
            title="Reset all visual edits back to original script"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              canReset
                ? 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50 hover:text-slate-900 cursor-pointer'
                : 'text-slate-300 bg-slate-50 border-slate-100 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            Load .py
          </button>
        </div>
      </div>

      {/* Contextual Selection Action Bar: Add Titles, Remove Subplots, Delete Plots */}
      {bootProgress.ready && !runtimeError && activeFig && (
        <div className="h-9 bg-slate-50/90 border-b border-slate-200 px-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
            {selectedSeries ? (
              <>
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0 border border-slate-300"
                  style={{ backgroundColor: selectedSeries.series.color }}
                />
                <span className="font-medium text-slate-900 truncate">
                  Plot: {selectedSeries.series.label}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500 whitespace-nowrap">
                  Axes {selectedSeries.axes.axesIndex}
                </span>
              </>
            ) : selectedTarget && selectedTarget.axesIndex !== null ? (
              (() => {
                const ax = activeFig.axes[selectedTarget.axesIndex];
                if (!ax || ax.visible === false) {
                  return <span className="font-medium text-slate-800">Figure {activeFig.figNumber}</span>;
                }
                const roleLabel =
                  ax.role === 'INSET'
                    ? `Inset Plot (Axes ${ax.axesIndex})`
                    : `Subplot · Axes ${ax.axesIndex}`;
                return (
                  <>
                    <span className="font-medium text-slate-900 truncate">{roleLabel}</span>
                    {ax.title.text && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-500 truncate">{ax.title.text}</span>
                      </>
                    )}
                  </>
                );
              })()
            ) : (
              <>
                <span className="font-medium text-slate-900 whitespace-nowrap">
                  Figure {activeFig.figNumber}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500 truncate">
                  Click any curve, bar, or subplot to edit or delete
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {tool === 'refline' && (
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-white border border-blue-200 rounded-md mr-1">
                {(
                  [
                    ['axvline', 'V-Line'],
                    ['axhline', 'H-Line'],
                    ['axvspan', 'V-Band'],
                    ['axhspan', 'H-Band'],
                  ] as const
                ).map(([rk, lbl]) => (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => setRefKind(rk)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      refKind === rk
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => openInlineTitleEditor(null)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Type className="w-3.5 h-3.5 text-slate-500" />
              {activeFig.suptitle.isEmpty ? 'Add Figure Title' : 'Edit Figure Title'}
            </button>

            {selectedTarget &&
              selectedTarget.axesIndex !== null &&
              activeFig.axes[selectedTarget.axesIndex]?.visible !== false && (
                <>
                  <button
                    type="button"
                    onClick={() => openInlineTitleEditor(selectedTarget.axesIndex)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Type className="w-3.5 h-3.5 text-blue-600" />
                    {activeFig.axes[selectedTarget.axesIndex]?.title.isEmpty
                      ? 'Add Subplot Title'
                      : 'Edit Subplot Title'}
                  </button>

                  {selectedTarget.kind === 'reference_marker' && selectedTarget.elementId ? (
                    <button
                      type="button"
                      onClick={() => {
                        onCommitCommand({
                          type: 'DeleteRefMarker',
                          target: selectedTarget,
                          elementId: selectedTarget.elementId!,
                        });
                        onSelectTarget({
                          figIndex: activeFig.figIndex,
                          axesIndex: selectedTarget.axesIndex,
                          kind: 'axes',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Marker
                    </button>
                  ) : selectedSeries ? (
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteSeries(selectedSeries.axes.axesIndex, selectedSeries.series)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Plot
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveAxes(selectedTarget.axesIndex!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Subplot
                    </button>
                  )}
                </>
              )}
          </div>
        </div>
      )}

      {/* Main Drafting Mat Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto stage-mat flex p-6 relative"
      >
        {!bootProgress.ready ? (
          <div className="m-auto bg-white border border-slate-200 rounded-lg p-6 w-full max-w-md">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Starting Matplotlib Python Engine
            </h2>
            <p className="text-xs text-slate-600 mt-1.5">{bootProgress.stage}</p>
            <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${bootProgress.percent}%` }}
              />
            </div>
            <p className="text-xs font-mono tabular-nums text-slate-400 mt-2">
              {bootProgress.percent}% · Client-side WebAssembly Python + Matplotlib
            </p>
          </div>
        ) : runtimeError ? (
          <div className="m-auto bg-white border border-red-200 rounded-lg p-6 w-full max-w-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Python Script Execution Error
                </h3>
                <pre className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-red-700 overflow-x-auto whitespace-pre-wrap max-h-60">
                  {runtimeError}
                </pre>
                {/FileNotFoundError|No such file|OSError/i.test(runtimeError) && (
                  <p className="mt-2.5 text-xs text-slate-600">
                    {mountedFileNames.length > 0 ? (
                      <>
                        Mounted in workspace:{' '}
                        <span className="font-mono text-slate-800">
                          {mountedFileNames.join(', ')}
                        </span>
                      </>
                    ) : (
                      'No data files are currently mounted in the workspace. Upload the required dataset file(s) below.'
                    )}
                  </p>
                )}
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCodeEditor}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    Edit Script Source
                  </button>
                  {/FileNotFoundError|No such file|OSError/i.test(runtimeError) && (
                    <button
                      type="button"
                      onClick={onOpenDataFiles}
                      className="px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer"
                    >
                      Upload Data Files
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : activeFig ? (
          <div
            ref={stageWrapRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (!dragState) {
                setHovered(null);
                setLiveHud(null);
                setCursorNorm(null);
              }
            }}
            onDoubleClick={handleDoubleClick}
            className={`m-auto relative bg-white border border-slate-200 shadow-xs select-none shrink-0 ${cursorClass}`}
            style={{
              width: `${Math.round((activeFig.widthPx / activeFig.dpi) * 96 * zoom)}px`,
              aspectRatio: `${activeFig.widthPx} / ${activeFig.heightPx}`,
            }}
          >
            {/* Hidden SVG Colorblind / Grayscale Filter Definitions (Preview only) */}
            <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
              <defs>
                {VISION_MODES.filter((m) => m.matrix).map((m) => (
                  <filter key={m.id} id={`plotsmith-vision-${m.id}`}>
                    <feColorMatrix type="matrix" values={m.matrix} />
                  </filter>
                ))}
              </defs>
            </svg>

            {/* Layer 1: Authentic Rendered Matplotlib Figure */}
            <img
              src={`data:image/png;base64,${activeFig.imageBase64}`}
              alt={`Matplotlib Figure ${activeFig.figNumber}`}
              draggable={false}
              className="w-full h-full block pointer-events-none"
              style={{
                filter:
                  visionMode !== 'normal' ? `url(#plotsmith-vision-${visionMode})` : undefined,
              }}
            />

            {/* Layer 2: Transparent 60 FPS Interactive SVG Overlay (zero Matplotlib redraws!) */}
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
            >
              {/* Tick editor spine & tick mark affordances in K mode */}
              {tool === 'tick' &&
                visibleAxes
                  .filter((ax) => ax.role !== 'COLORBAR')
                  .map((ax) => (
                    <g key={`ticks-guide-${ax.axesIndex}`}>
                      <rect
                        x={ax.xticks.stripBbox.x * 1000}
                        y={ax.xticks.stripBbox.y * 1000}
                        width={ax.xticks.stripBbox.w * 1000}
                        height={ax.xticks.stripBbox.h * 1000}
                        fill="rgba(37, 99, 235, 0.06)"
                        stroke="#2563EB"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        vectorEffect="non-scaling-stroke"
                      />
                      <rect
                        x={ax.yticks.stripBbox.x * 1000}
                        y={ax.yticks.stripBbox.y * 1000}
                        width={ax.yticks.stripBbox.w * 1000}
                        height={ax.yticks.stripBbox.h * 1000}
                        fill="rgba(37, 99, 235, 0.06)"
                        stroke="#2563EB"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        vectorEffect="non-scaling-stroke"
                      />
                      {ax.xticks.marks.map((m, i) => (
                        <circle
                          key={`xt-${ax.axesIndex}-${i}`}
                          cx={m.normX * 1000}
                          cy={m.normY * 1000}
                          r={4}
                          fill="#2563EB"
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {ax.yticks.marks.map((m, i) => (
                        <circle
                          key={`yt-${ax.axesIndex}-${i}`}
                          cx={m.normX * 1000}
                          cy={m.normY * 1000}
                          r={4}
                          fill="#2563EB"
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  ))}

              {/* Hover outline (geometric for hovered plot series, box for all other artists) */}
              {hovered && !dragState && !targetsEqual(hovered.target, selectedTarget) && (
                hovered.target.kind === 'series' && hovered.seriesInfo ? (
                  <g>
                    {hovered.seriesInfo.seriesKind === 'line' &&
                    hovered.seriesInfo.points &&
                    hovered.seriesInfo.points.length > 1 ? (
                      <polyline
                        points={hovered.seriesInfo.points
                          .map(([px, py]) => `${px * 1000},${py * 1000}`)
                          .join(' ')}
                        fill="none"
                        stroke="#3B82F6"
                        strokeWidth={4.5}
                        strokeOpacity={0.55}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : hovered.seriesInfo.seriesKind === 'bar' &&
                      hovered.seriesInfo.rects &&
                      hovered.seriesInfo.rects.length > 0 ? (
                      hovered.seriesInfo.rects.map((r, i) => (
                        <rect
                          key={`hov-bar-${i}`}
                          x={r.x * 1000}
                          y={r.y * 1000}
                          width={Math.max(2, r.w * 1000)}
                          height={Math.max(2, r.h * 1000)}
                          fill="rgba(59, 130, 246, 0.14)"
                          stroke="#3B82F6"
                          strokeWidth={1.5}
                          strokeDasharray="4 2"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))
                    ) : hovered.seriesInfo.seriesKind === 'collection' &&
                      hovered.seriesInfo.points &&
                      hovered.seriesInfo.points.length > 0 ? (
                      hovered.seriesInfo.points.map(([px, py], i) => (
                        <circle
                          key={`hov-pt-${i}`}
                          cx={px * 1000}
                          cy={py * 1000}
                          r={4.5}
                          fill="rgba(59, 130, 246, 0.18)"
                          stroke="#3B82F6"
                          strokeWidth={1.25}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))
                    ) : (
                      <rect
                        x={hovered.bbox.x * 1000}
                        y={hovered.bbox.y * 1000}
                        width={Math.max(4, hovered.bbox.w * 1000)}
                        height={Math.max(4, hovered.bbox.h * 1000)}
                        fill="rgba(37, 99, 235, 0.06)"
                        stroke="#3B82F6"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </g>
                ) : (
                  <rect
                    x={hovered.bbox.x * 1000}
                    y={hovered.bbox.y * 1000}
                    width={Math.max(4, hovered.bbox.w * 1000)}
                    height={Math.max(4, hovered.bbox.h * 1000)}
                    fill="rgba(37, 99, 235, 0.05)"
                    stroke="#3B82F6"
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                  />
                )
              )}

              {/* Selected plot series geometric highlight */}
              {selectedSeries && (
                <g>
                  {selectedSeries.series.seriesKind === 'line' &&
                  selectedSeries.series.points &&
                  selectedSeries.series.points.length > 1 ? (
                    <>
                      <polyline
                        points={selectedSeries.series.points
                          .map(([px, py]) => `${px * 1000},${py * 1000}`)
                          .join(' ')}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={6}
                        strokeOpacity={0.85}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      <polyline
                        points={selectedSeries.series.points
                          .map(([px, py]) => `${px * 1000},${py * 1000}`)
                          .join(' ')}
                        fill="none"
                        stroke="#2563EB"
                        strokeWidth={2.5}
                        strokeDasharray="6 3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      {[
                        selectedSeries.series.points[0],
                        selectedSeries.series.points[selectedSeries.series.points.length - 1],
                      ].map(([px, py], i) => (
                        <circle
                          key={`sel-ln-end-${i}`}
                          cx={px * 1000}
                          cy={py * 1000}
                          r={4.5}
                          fill="#FFFFFF"
                          stroke="#2563EB"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </>
                  ) : selectedSeries.series.seriesKind === 'bar' &&
                    selectedSeries.series.rects &&
                    selectedSeries.series.rects.length > 0 ? (
                    selectedSeries.series.rects.map((r, i) => (
                      <rect
                        key={`sel-bar-${i}`}
                        x={r.x * 1000}
                        y={r.y * 1000}
                        width={Math.max(2, r.w * 1000)}
                        height={Math.max(2, r.h * 1000)}
                        fill="rgba(37, 99, 235, 0.14)"
                        stroke="#2563EB"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))
                  ) : selectedSeries.series.seriesKind === 'collection' &&
                    selectedSeries.series.points &&
                    selectedSeries.series.points.length > 0 ? (
                    selectedSeries.series.points.map(([px, py], i) => (
                      <circle
                        key={`sel-pt-${i}`}
                        cx={px * 1000}
                        cy={py * 1000}
                        r={5}
                        fill="rgba(37, 99, 235, 0.16)"
                        stroke="#2563EB"
                        strokeWidth={1.75}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))
                  ) : selectedSeries.series.bbox ? (
                    <rect
                      x={selectedSeries.series.bbox.x * 1000}
                      y={selectedSeries.series.bbox.y * 1000}
                      width={Math.max(6, selectedSeries.series.bbox.w * 1000)}
                      height={Math.max(6, selectedSeries.series.bbox.h * 1000)}
                      fill="rgba(37, 99, 235, 0.08)"
                      stroke="#2563EB"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : null}
                </g>
              )}

              {/* Active selection bounding box & corner handles */}
              {selectedBbox && (
                <g>
                  <rect
                    x={(dragGhostBbox ?? selectedBbox).x * 1000}
                    y={(dragGhostBbox ?? selectedBbox).y * 1000}
                    width={Math.max(6, (dragGhostBbox ?? selectedBbox).w * 1000)}
                    height={Math.max(6, (dragGhostBbox ?? selectedBbox).h * 1000)}
                    fill={dragGhostBbox ? 'rgba(37, 99, 235, 0.10)' : 'rgba(37, 99, 235, 0.04)'}
                    stroke="#2563EB"
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* Corner handles */}
                  {(
                    [
                      ['nw', 0, 0],
                      ['ne', 1, 0],
                      ['sw', 0, 1],
                      ['se', 1, 1],
                    ] as Array<[ResizeCorner, number, number]>
                  ).map(([cornerId, cx, cy]) => {
                    const box = dragGhostBbox ?? selectedBbox;
                    const isAxes = selectedTarget?.kind === 'axes';
                    const isActiveCorner =
                      isAxes && (hoveredCorner === cornerId || dragState?.resizeCorner === cornerId);
                    const sz = isAxes ? 8 : 6;
                    return (
                      <rect
                        key={cornerId}
                        x={(box.x + cx * box.w) * 1000 - sz / 2}
                        y={(box.y + cy * box.h) * 1000 - sz / 2}
                        width={sz}
                        height={sz}
                        fill={isActiveCorner ? '#2563EB' : '#FFFFFF'}
                        stroke="#2563EB"
                        strokeWidth={1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                </g>
              )}

              {/* Annotation tip drag handle for selected annotation */}
              {selectedTarget?.kind === 'added_annotation' &&
                selectedTarget.axesIndex !== null &&
                (() => {
                  const ax = activeFig.axes[selectedTarget.axesIndex];
                  const ann = ax?.addedAnnotations.find(
                    (a) => a.elementId === selectedTarget.elementId
                  );
                  if (!ann) return null;
                  const tx =
                    dragState?.subKind === 'tip' ? dragState.currNormX : ann.tipNorm[0];
                  const ty =
                    dragState?.subKind === 'tip' ? dragState.currNormY : ann.tipNorm[1];
                  return (
                    <g>
                      {dragState?.moved && (
                        <line
                          x1={(dragGhostBbox ? dragGhostBbox.x + dragGhostBbox.w / 2 : ann.textBbox.x + ann.textBbox.w / 2) * 1000}
                          y1={(dragGhostBbox ? dragGhostBbox.y + dragGhostBbox.h / 2 : ann.textBbox.y + ann.textBbox.h / 2) * 1000}
                          x2={tx * 1000}
                          y2={ty * 1000}
                          stroke="#2563EB"
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      <circle
                        cx={tx * 1000}
                        cy={ty * 1000}
                        r={5}
                        fill="#FFFFFF"
                        stroke="#2563EB"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                })()}

              {/* Two-click live arrow annotation placement preview */}
              {pendingAnnTip && cursorNorm && (
                <g>
                  <line
                    x1={cursorNorm[0] * 1000}
                    y1={cursorNorm[1] * 1000}
                    x2={pendingAnnTip.tipNorm[0] * 1000}
                    y2={pendingAnnTip.tipNorm[1] * 1000}
                    stroke="#2563EB"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle
                    cx={pendingAnnTip.tipNorm[0] * 1000}
                    cy={pendingAnnTip.tipNorm[1] * 1000}
                    r={5}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )}

              {/* Laser-Cyan Smart Snap Alignment Guides across sibling subplots */}
              {snapGuides.map((g, idx) =>
                g.orientation === 'v' ? (
                  <line
                    key={`snap-v-${idx}`}
                    x1={g.pos * 1000}
                    y1={0}
                    x2={g.pos * 1000}
                    y2={1000}
                    stroke="#06B6D4"
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : (
                  <line
                    key={`snap-h-${idx}`}
                    x1={0}
                    y1={g.pos * 1000}
                    x2={1000}
                    y2={g.pos * 1000}
                    stroke="#06B6D4"
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                    vectorEffect="non-scaling-stroke"
                  />
                )
              )}
            </svg>

            {/* Floating Inline Text Editor (Double-Click) with MathText Symbol Helper */}
            {inlineEdit && (
              <div
                className="absolute z-30"
                style={{
                  left: `${Math.max(2, Math.min(62, inlineEdit.bbox.x * 100))}%`,
                  top: `${Math.max(1, inlineEdit.bbox.y * 100)}%`,
                  minWidth: `${Math.max(24, inlineEdit.bbox.w * 100)}%`,
                }}
              >
                <input
                  ref={inlineInputRef}
                  type="text"
                  autoFocus
                  value={inlineValue}
                  onChange={(e) => setInlineValue(e.target.value)}
                  onBlur={commitInlineEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineEdit();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setInlineEdit(null);
                    }
                  }}
                  style={{ fontSize: `${Math.max(12, inlineEdit.fontsize * zoom)}px` }}
                  className="w-full px-2 py-0.5 bg-white text-slate-900 border-2 border-blue-600 rounded shadow-sm outline-none font-sans"
                />
                <div className="mt-1 px-1.5 py-1 bg-white border border-slate-200 rounded shadow-md max-w-xs">
                  <MathTextBar
                    compact
                    onInsert={(tok) =>
                      insertTokenAtCursor(inlineInputRef.current, inlineValue, tok, setInlineValue)
                    }
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-center max-w-sm">
            <p className="text-sm font-medium text-slate-900">No figure captured</p>
            <p className="text-xs text-slate-500 mt-1">
              Ensure your script creates at least one Matplotlib figure using plt.figure() or plt.subplots().
            </p>
          </div>
        )}

        {/* Quiet Corner Live Coordinate & Interaction HUD */}
        {liveHud && (
          <div className="fixed md:absolute bottom-3 left-3 bg-slate-900/90 text-white px-2.5 py-1 rounded text-xs font-mono tabular-nums pointer-events-none z-20">
            {liveHud}
          </div>
        )}

        {/* File Drag-and-Drop Overlay */}
        {isDragOverFile && (
          <div className="absolute inset-3 border-2 border-dashed border-blue-600 bg-blue-50/80 rounded-lg flex items-center justify-center z-40 pointer-events-none">
            <div className="text-center">
              <p className="font-display text-sm font-semibold text-blue-900">
                Drop a Matplotlib .py script or data files (.csv, .npy, .npz, .json)
              </p>
              <p className="text-xs text-blue-700 mt-1">
                Data files mount directly in Python&apos;s working directory; synced .py blocks hydrate automatically
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
