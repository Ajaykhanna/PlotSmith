export type ArtistKind =
  | 'figure'
  | 'axes'
  | 'series'
  | 'title'
  | 'suptitle'
  | 'xlabel'
  | 'ylabel'
  | 'legend'
  | 'xticks'
  | 'yticks'
  | 'script_text'
  | 'added_text'
  | 'added_annotation'
  | 'reference_marker';

export type AxesRole = 'PRIMARY' | 'COLORBAR' | 'TWIN' | 'INSET';

export type ToolMode = 'select' | 'text' | 'annotate' | 'tick' | 'refline';

export type VisionMode = 'normal' | 'deuteranopia' | 'protanopia' | 'tritanopia' | 'grayscale';
export type FontFamilyValue = 'sans-serif' | 'serif' | 'monospace';
export type ReferenceMarkerKind = 'axvline' | 'axhline' | 'axvspan' | 'axhspan';

export type SeriesKind = 'line' | 'collection' | 'bar' | 'image';
export type LineStyleValue = '-' | '--' | ':' | '-.' | 'None';
export type MarkerValue = '' | 'o' | 's' | '^' | 'D' | 'x' | '+';

export interface SeriesInfo {
  elementId: string;
  seriesKind: SeriesKind;
  artistIndex: number;
  label: string;
  color: string;
  linestyle?: LineStyleValue;
  linewidth?: number;
  marker?: MarkerValue;
  markersize?: number;
  alpha: number;
  visible: boolean;
  deleted?: boolean;
  /** Tight normalized bounding box in figure coordinates (top-left origin) */
  bbox?: NormRect;
  /** Sampled normalized vertices for line curves or scatter point clouds */
  points?: [number, number][];
  /** Individual normalized bar patch rectangles for BarContainer series */
  rects?: NormRect[];
}

export interface ArtistTarget {
  figIndex: number;
  axesIndex: number | null;
  kind: ArtistKind;
  elementId?: string;
}

export interface NormRect {
  /** Left edge in [0, 1] relative to figure width (top-left origin) */
  x: number;
  /** Top edge in [0, 1] relative to figure height (top-left origin) */
  y: number;
  /** Width in [0, 1] */
  w: number;
  /** Height in [0, 1] */
  h: number;
}

export interface TextArtistInfo {
  text: string;
  fontsize: number;
  fontweight: string;
  color: string;
  pad?: number;
  /** Anchor position in ax.transAxes (title/xlabel/ylabel) or fig.transFigure (suptitle) */
  posX?: number;
  posY?: number;
  /** True when positioned at explicit custom coordinates instead of auto padding */
  hasCustomPos?: boolean;
  bbox: NormRect;
  isEmpty?: boolean;
}

export interface LegendInfo {
  exists: boolean;
  visible: boolean;
  bbox: NormRect;
  anchorX: number;
  anchorY: number;
  loc: string;
  frameOn: boolean;
  ncol: number;
  fontsize: number;
  title: string;
}

export interface FigureLegendInfo extends LegendInfo {
  legendIndex: number;
  elementId: string;
}

export interface TickMarkInfo {
  value: number;
  label: string;
  /** Normalized x in [0, 1] top-left origin */
  normX: number;
  /** Normalized y in [0, 1] top-left origin */
  normY: number;
}

export interface AxisTickInfo {
  mode: 'auto' | 'interval' | 'count' | 'manual';
  values: number[];
  labels: string[];
  marks: TickMarkInfo[];
  stripBbox: NormRect;
  minorTicks: boolean;
  rotation: number;
  fontsize: number;
  direction: 'in' | 'out' | 'inout';
  scale: string;
  isDate: boolean;
}

export interface SpinesGridInfo {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  gridVisible: boolean;
  gridLinestyle: string;
  gridAlpha: number;
}

export interface ScriptTextInfo {
  elementId: string;
  textIndex: number;
  text: string;
  x: number;
  y: number;
  coordSpace: 'axes' | 'figure';
  needsAxesTransform: boolean;
  fontsize: number;
  fontweight: string;
  color: string;
  ha: 'left' | 'center' | 'right';
  va: 'top' | 'center' | 'bottom';
  visible: boolean;
  hasBbox: boolean;
  bbox: NormRect;
}

export interface AddedTextInfo {
  elementId: string;
  text: string;
  x: number;
  y: number;
  coordSpace: 'axes' | 'figure';
  fontsize: number;
  fontweight: string;
  color: string;
  ha: 'left' | 'center' | 'right';
  va: 'top' | 'center' | 'bottom';
  bboxEnabled: boolean;
  bboxColor: string;
  bbox: NormRect;
}

export interface AddedAnnotationInfo {
  elementId: string;
  text: string;
  xy: [number, number];
  xytext: [number, number];
  fontsize: number;
  fontweight: string;
  color: string;
  arrowstyle: string;
  arrowColor: string;
  linewidth: number;
  tipNorm: [number, number];
  textBbox: NormRect;
}

export interface ReferenceMarkerInfo {
  elementId: string;
  markerKind: ReferenceMarkerKind;
  value: number;
  value2?: number;
  label: string;
  color: string;
  linestyle: LineStyleValue;
  linewidth: number;
  alpha: number;
  /** Normalized overlay geometry inside figure [0, 1] top-left origin */
  normRect: NormRect;
  /** Center normalized x or y of line / band */
  normCenter: [number, number];
}

export interface MappableInfo {
  hostAxesIndex: number;
  mappableKind: 'image' | 'collection';
  artistIndex: number;
  cmap: string;
  vmin: number;
  vmax: number;
  colorbarAxesIndex?: number;
}

export interface AxesInfo {
  axesIndex: number;
  role: AxesRole;
  visible: boolean;
  bbox: NormRect;
  /** Exact Matplotlib figure-fraction bounds [left, bottom, width, height] */
  posBounds: [number, number, number, number];
  xlim: [number, number];
  ylim: [number, number];
  xscale: string;
  yscale: string;
  xIsDate: boolean;
  yIsDate: boolean;
  title: TextArtistInfo;
  xlabel: TextArtistInfo;
  ylabel: TextArtistInfo;
  legend: LegendInfo;
  xticks: AxisTickInfo;
  yticks: AxisTickInfo;
  spinesGrid: SpinesGridInfo;
  series: SeriesInfo[];
  scriptTexts: ScriptTextInfo[];
  addedTexts: AddedTextInfo[];
  addedAnnotations: AddedAnnotationInfo[];
  referenceMarkers?: ReferenceMarkerInfo[];
  mappable?: MappableInfo | null;
  /** For TWIN axes, index of the co-located PRIMARY axes; for PRIMARY axes, indices of co-located TWINs */
  pairedAxesIndex?: number | null;
}

export interface MarginsInfo {
  left: number;
  right: number;
  top: number;
  bottom: number;
  wspace: number;
  hspace: number;
}

export interface FigureInfo {
  figIndex: number;
  figNumber: number;
  widthPx: number;
  heightPx: number;
  dpi: number;
  figsize: [number, number];
  fontFamily?: FontFamilyValue;
  layoutEngine: string | null;
  margins: MarginsInfo;
  suptitle: TextArtistInfo;
  axes: AxesInfo[];
  figureLegends?: FigureLegendInfo[];
  scriptTexts: ScriptTextInfo[];
  addedTexts: AddedTextInfo[];
  imageBase64: string;
}

export interface RecordedExport {
  filename: string;
  format?: string;
  dpi?: number;
  bboxInches?: string | null;
  transparent?: boolean;
}

export interface SceneGraph {
  figures: FigureInfo[];
  recordedExports: RecordedExport[];
  insertionLine: number;
  insertionIndent: string;
  stdout: string;
}

/* ==================== Atomic Edit Commands ==================== */

export interface SetTextCommand {
  type: 'SetText';
  target: ArtistTarget;
  text: string;
  fontsize: number;
  fontweight: 'normal' | 'bold';
  color: string;
  pad?: number;
  posX?: number;
  posY?: number;
}

export interface MoveLegendCommand {
  type: 'MoveLegend';
  target: ArtistTarget;
  legendIndex?: number;
  bboxX: number;
  bboxY: number;
  loc: string;
}

export interface StyleLegendCommand {
  type: 'StyleLegend';
  target: ArtistTarget;
  legendIndex?: number;
  frameOn: boolean;
  ncol: number;
  fontsize: number;
  title: string;
  visible: boolean;
}

export interface StyleSeriesCommand {
  type: 'StyleSeries';
  target: ArtistTarget;
  seriesKind: SeriesKind;
  artistIndex: number;
  color: string;
  linestyle?: LineStyleValue;
  linewidth?: number;
  marker?: MarkerValue;
  markersize?: number;
  alpha: number;
  visible: boolean;
}

export interface UpsertTextTagCommand {
  type: 'UpsertTextTag';
  target: ArtistTarget;
  elementId: string;
  text: string;
  x: number;
  y: number;
  coordSpace: 'axes' | 'figure';
  fontsize: number;
  fontweight: 'normal' | 'bold';
  color: string;
  ha: 'left' | 'center' | 'right';
  va: 'top' | 'center' | 'bottom';
  bboxEnabled: boolean;
  bboxColor: string;
}

export interface DeleteTextTagCommand {
  type: 'DeleteTextTag';
  target: ArtistTarget;
  elementId: string;
}

export interface UpsertAnnotationCommand {
  type: 'UpsertAnnotation';
  target: ArtistTarget;
  elementId: string;
  text: string;
  xy: [number, number];
  xytext: [number, number];
  fontsize: number;
  fontweight: 'normal' | 'bold';
  color: string;
  arrowstyle: string;
  arrowColor: string;
  linewidth: number;
}

export interface DeleteAnnotationCommand {
  type: 'DeleteAnnotation';
  target: ArtistTarget;
  elementId: string;
}

export interface SetTicksCommand {
  type: 'SetTicks';
  target: ArtistTarget;
  axis: 'x' | 'y';
  mode: 'auto' | 'interval' | 'count' | 'manual';
  interval?: number;
  count?: number;
  manualValues?: number[];
  manualLabels?: string[];
  minorTicks: boolean;
  rotation: number;
  fontsize: number;
  direction: 'in' | 'out' | 'inout';
}

export interface SetAxisLimitsCommand {
  type: 'SetAxisLimits';
  target: ArtistTarget;
  axis: 'x' | 'y';
  min: number;
  max: number;
}

export interface SetSpinesGridCommand {
  type: 'SetSpinesGrid';
  target: ArtistTarget;
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  gridVisible: boolean;
  gridLinestyle: string;
  gridAlpha: number;
}

export interface SetMarginsCommand {
  type: 'SetMargins';
  target: ArtistTarget;
  left: number;
  right: number;
  top: number;
  bottom: number;
  wspace: number;
  hspace: number;
}

export interface MoveAxesCommand {
  type: 'MoveAxes';
  target: ArtistTarget;
  /** Figure-fraction bounds [left, bottom, width, height] (bottom-left origin) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EditScriptTextCommand {
  type: 'EditScriptText';
  target: ArtistTarget;
  textIndex: number;
  coordSpace: 'axes' | 'figure';
  x: number;
  y: number;
  needsAxesTransform?: boolean;
  text?: string;
  fontsize: number;
  fontweight: 'normal' | 'bold';
  color: string;
  ha: 'left' | 'center' | 'right';
  va: 'top' | 'center' | 'bottom';
  visible: boolean;
}

export interface DeleteSeriesCommand {
  type: 'DeleteSeries';
  target: ArtistTarget;
  seriesKind: SeriesKind;
  artistIndex: number;
  deleted: boolean;
}

export interface RemoveAxesCommand {
  type: 'RemoveAxes';
  target: ArtistTarget;
  removed: boolean;
}

export interface SetFigureSizeCommand {
  type: 'SetFigureSize';
  target: ArtistTarget;
  widthInches: number;
  heightInches: number;
}

export interface SetFontFamilyCommand {
  type: 'SetFontFamily';
  target: ArtistTarget;
  fontFamily: FontFamilyValue;
}

export interface StyleMappableCommand {
  type: 'StyleMappable';
  target: ArtistTarget;
  hostAxesIndex: number;
  mappableKind: 'image' | 'collection';
  artistIndex: number;
  cmap: string;
  vmin: number;
  vmax: number;
}

export interface UpsertRefMarkerCommand {
  type: 'UpsertRefMarker';
  target: ArtistTarget;
  elementId: string;
  markerKind: ReferenceMarkerKind;
  value: number;
  value2?: number;
  label: string;
  color: string;
  linestyle: LineStyleValue;
  linewidth: number;
  alpha: number;
}

export interface DeleteRefMarkerCommand {
  type: 'DeleteRefMarker';
  target: ArtistTarget;
  elementId: string;
}

export interface SetManagedSavefigCommand {
  type: 'SetManagedSavefig';
  target: ArtistTarget;
  filename: string;
  dpi: number;
  bboxInches: 'tight' | null;
  padInches: number;
  transparent: boolean;
  enabled: boolean;
}

export type EditCommand =
  | SetFigureSizeCommand
  | SetFontFamilyCommand
  | StyleMappableCommand
  | UpsertRefMarkerCommand
  | DeleteRefMarkerCommand
  | SetTextCommand
  | MoveLegendCommand
  | StyleLegendCommand
  | StyleSeriesCommand
  | DeleteSeriesCommand
  | RemoveAxesCommand
  | UpsertTextTagCommand
  | DeleteTextTagCommand
  | UpsertAnnotationCommand
  | DeleteAnnotationCommand
  | SetTicksCommand
  | SetAxisLimitsCommand
  | SetSpinesGridCommand
  | SetMarginsCommand
  | MoveAxesCommand
  | EditScriptTextCommand
  | SetManagedSavefigCommand;

export interface SavedScript {
  id: string;
  name: string;
  description: string;
  source: string;
  isBuiltin?: boolean;
  updatedAt: number;
}

export interface MountedDataFile {
  name: string;
  size: number;
  uploadedAt: number;
}

export interface ParityResult {
  passed: boolean;
  mae: number;
  maxDelta: number;
  matchPercent: number;
  studioPng: string;
  standalonePng: string;
  diffPng: string;
  error?: string;
}

export interface ExportOptions {
  format: 'pdf' | 'svg' | 'eps' | 'png' | 'tiff';
  filename: string;
  dpi: number;
  bboxInches: 'tight' | null;
  padInches: number;
  transparent: boolean;
  syncToScript: boolean;
}

export interface ConflictInfo {
  scriptName: string;
  baseScript: string;
  fullSource: string;
  storedHash: string;
  computedHash: string;
  hydratedCommands: EditCommand[];
}

export function targetKey(t: ArtistTarget): string {
  return `${t.figIndex}:${t.axesIndex ?? 'fig'}:${t.kind}:${t.elementId ?? ''}`;
}

export function targetsEqual(a: ArtistTarget | null, b: ArtistTarget | null): boolean {
  if (!a || !b) return false;
  return (
    a.figIndex === b.figIndex &&
    a.axesIndex === b.axesIndex &&
    a.kind === b.kind &&
    (a.elementId ?? '') === (b.elementId ?? '')
  );
}
