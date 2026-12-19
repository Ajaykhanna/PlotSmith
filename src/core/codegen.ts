import {
  EditCommand,
  FigureInfo,
  FontFamilyValue,
  LineStyleValue,
  MarkerValue,
  ReferenceMarkerKind,
} from './types';

export const BEGIN_MARKER = '# >>> PLOTSMITH:BEGIN';
export const END_MARKER = '# <<< PLOTSMITH:END';

// Support PLOTSMITH, BYMATPLOT, and MPLSTUDIO markers when reading scripts
const BEGIN_REGEX = /^([ \t]*)# >>> (?:PLOTSMITH|BYMATPLOT|MPLSTUDIO):BEGIN.*$/;
const END_REGEX = /^([ \t]*)# <<< (?:PLOTSMITH|BYMATPLOT|MPLSTUDIO):END.*$/;
const HASH_REGEX = /^[ \t]*# @(?:plotsmith|bymatplot|mplstudio):hash\s+sha256:([0-9a-fA-F]+)\s*$/;
const STATE_REGEX = /^[ \t]*# @(?:plotsmith|bymatplot|mplstudio):state\s+([A-Za-z0-9+/=_-]+)\s*$/;

/**
 * Pure synchronous SHA-256 implementation returning lowercase hex string
 * so live code preview + hash comments update synchronously on every edit.
 */
export function sha256Hex(message: string): string {
  const utf8 = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = view.getUint32(i + t * 4, false);
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
      const s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function pyStr(s: string): string {
  return JSON.stringify(s);
}

function pyNum(n: number, decimals = 4): string {
  if (!Number.isFinite(n)) return '0.0';
  const rounded = Number(n.toFixed(decimals));
  return Number.isInteger(rounded) ? `${rounded}.0` : `${rounded}`;
}

function pyInt(n: number, min = 0, max = 1_000_000): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

const VALID_TARGET_KINDS = new Set([
  'figure',
  'suptitle',
  'axes',
  'title',
  'xlabel',
  'ylabel',
  'legend',
  'xticks',
  'yticks',
  'series',
  'script_text',
  'added_text',
  'added_annotation',
  'reference_marker',
]);

const VALID_SERIES_KINDS = new Set(['line', 'bar', 'collection', 'image']);
const VALID_FONT_WEIGHTS = new Set(['normal', 'bold']);
const VALID_FONT_FAMILIES = new Set<FontFamilyValue>(['sans-serif', 'serif', 'monospace']);
const VALID_REF_KINDS = new Set<ReferenceMarkerKind>(['axvline', 'axhline', 'axvspan', 'axhspan']);
const VALID_HA = new Set(['left', 'center', 'right']);
const VALID_VA = new Set(['top', 'center', 'bottom']);
const VALID_COORD_SPACE = new Set(['axes', 'figure']);
const VALID_TICK_MODES = new Set(['auto', 'interval', 'count', 'manual']);
const VALID_TICK_DIRS = new Set(['in', 'out', 'inout']);
const VALID_GRID_LS = new Set(['-', '--', ':', '-.']);
const VALID_LINE_STYLES = new Set<LineStyleValue>(['-', '--', ':', '-.', 'None']);
const VALID_MARKERS = new Set<MarkerValue>(['', 'o', 's', '^', 'D', 'x', '+']);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000;
}

function isStr(v: unknown, maxLen = 4000): v is string {
  return typeof v === 'string' && v.length <= maxLen;
}

function sanitizeTarget(raw: unknown): EditCommand['target'] | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (!isNonNegInt(t.figIndex)) return null;
  if (t.axesIndex !== null && !isNonNegInt(t.axesIndex)) return null;
  if (typeof t.kind !== 'string' || !VALID_TARGET_KINDS.has(t.kind)) return null;
  if (t.elementId !== undefined && !isStr(t.elementId, 256)) return null;
  return {
    figIndex: t.figIndex,
    axesIndex: t.axesIndex,
    kind: t.kind as EditCommand['target']['kind'],
    ...(t.elementId !== undefined ? { elementId: t.elementId } : {}),
  };
}

function sanitizeCommand(raw: unknown): EditCommand | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const target = sanitizeTarget(c.target);
  if (!target || typeof c.type !== 'string') return null;

  switch (c.type) {
    case 'SetFigureSize':
      if (!isFiniteNum(c.widthInches) || !isFiniteNum(c.heightInches)) return null;
      return {
        type: 'SetFigureSize',
        target,
        widthInches: Math.max(1.5, Math.min(24, c.widthInches)),
        heightInches: Math.max(1.0, Math.min(24, c.heightInches)),
      };

    case 'SetFontFamily':
      if (
        typeof c.fontFamily !== 'string' ||
        !VALID_FONT_FAMILIES.has(c.fontFamily as FontFamilyValue)
      ) {
        return null;
      }
      return {
        type: 'SetFontFamily',
        target,
        fontFamily: c.fontFamily as FontFamilyValue,
      };

    case 'StyleMappable':
      if (
        !isNonNegInt(c.hostAxesIndex) ||
        (c.mappableKind !== 'image' && c.mappableKind !== 'collection') ||
        !isNonNegInt(c.artistIndex) ||
        !isStr(c.cmap, 64) ||
        !isFiniteNum(c.vmin) ||
        !isFiniteNum(c.vmax)
      ) {
        return null;
      }
      return {
        type: 'StyleMappable',
        target,
        hostAxesIndex: c.hostAxesIndex,
        mappableKind: c.mappableKind,
        artistIndex: c.artistIndex,
        cmap: c.cmap,
        vmin: c.vmin,
        vmax: c.vmax,
      };

    case 'UpsertRefMarker':
      if (
        !isStr(c.elementId, 256) ||
        typeof c.markerKind !== 'string' ||
        !VALID_REF_KINDS.has(c.markerKind as ReferenceMarkerKind) ||
        !isFiniteNum(c.value) ||
        !isStr(c.label, 512) ||
        !isStr(c.color, 64) ||
        typeof c.linestyle !== 'string' ||
        !VALID_LINE_STYLES.has(c.linestyle as LineStyleValue) ||
        !isFiniteNum(c.linewidth) ||
        !isFiniteNum(c.alpha)
      ) {
        return null;
      }
      if (c.value2 !== undefined && !isFiniteNum(c.value2)) return null;
      return {
        type: 'UpsertRefMarker',
        target,
        elementId: c.elementId,
        markerKind: c.markerKind as ReferenceMarkerKind,
        value: c.value,
        ...(c.value2 !== undefined ? { value2: c.value2 } : {}),
        label: c.label,
        color: c.color,
        linestyle: c.linestyle as LineStyleValue,
        linewidth: c.linewidth,
        alpha: c.alpha,
      };

    case 'DeleteRefMarker':
      if (!isStr(c.elementId, 256)) return null;
      return { type: 'DeleteRefMarker', target, elementId: c.elementId };

    case 'SetMargins':
      if (
        !isFiniteNum(c.left) ||
        !isFiniteNum(c.right) ||
        !isFiniteNum(c.top) ||
        !isFiniteNum(c.bottom) ||
        !isFiniteNum(c.wspace) ||
        !isFiniteNum(c.hspace)
      ) {
        return null;
      }
      return {
        type: 'SetMargins',
        target,
        left: c.left,
        right: c.right,
        top: c.top,
        bottom: c.bottom,
        wspace: c.wspace,
        hspace: c.hspace,
      };

    case 'MoveAxes':
      if (!isFiniteNum(c.x) || !isFiniteNum(c.y) || !isFiniteNum(c.w) || !isFiniteNum(c.h)) {
        return null;
      }
      return { type: 'MoveAxes', target, x: c.x, y: c.y, w: c.w, h: c.h };

    case 'SetText':
      if (
        !isStr(c.text) ||
        !isFiniteNum(c.fontsize) ||
        typeof c.fontweight !== 'string' ||
        !VALID_FONT_WEIGHTS.has(c.fontweight) ||
        !isStr(c.color, 64)
      ) {
        return null;
      }
      if (c.pad !== undefined && !isFiniteNum(c.pad)) return null;
      if (c.posX !== undefined && !isFiniteNum(c.posX)) return null;
      if (c.posY !== undefined && !isFiniteNum(c.posY)) return null;
      return {
        type: 'SetText',
        target,
        text: c.text,
        fontsize: c.fontsize,
        fontweight: c.fontweight as 'normal' | 'bold',
        color: c.color,
        ...(c.pad !== undefined ? { pad: c.pad } : {}),
        ...(c.posX !== undefined ? { posX: c.posX } : {}),
        ...(c.posY !== undefined ? { posY: c.posY } : {}),
      };

    case 'SetAxisLimits':
      if ((c.axis !== 'x' && c.axis !== 'y') || !isFiniteNum(c.min) || !isFiniteNum(c.max)) {
        return null;
      }
      return { type: 'SetAxisLimits', target, axis: c.axis, min: c.min, max: c.max };

    case 'SetTicks': {
      if (
        (c.axis !== 'x' && c.axis !== 'y') ||
        typeof c.mode !== 'string' ||
        !VALID_TICK_MODES.has(c.mode) ||
        typeof c.minorTicks !== 'boolean' ||
        !isFiniteNum(c.rotation) ||
        !isFiniteNum(c.fontsize) ||
        typeof c.direction !== 'string' ||
        !VALID_TICK_DIRS.has(c.direction)
      ) {
        return null;
      }
      if (c.interval !== undefined && !isFiniteNum(c.interval)) return null;
      if (c.count !== undefined && !isFiniteNum(c.count)) return null;
      let manualValues: number[] | undefined;
      if (c.manualValues !== undefined) {
        if (!Array.isArray(c.manualValues) || c.manualValues.length > 500 || !c.manualValues.every(isFiniteNum)) {
          return null;
        }
        manualValues = c.manualValues;
      }
      let manualLabels: string[] | undefined;
      if (c.manualLabels !== undefined) {
        if (!Array.isArray(c.manualLabels) || c.manualLabels.length > 500 || !c.manualLabels.every((l) => isStr(l, 256))) {
          return null;
        }
        manualLabels = c.manualLabels;
      }
      return {
        type: 'SetTicks',
        target,
        axis: c.axis,
        mode: c.mode as 'auto' | 'interval' | 'count' | 'manual',
        ...(c.interval !== undefined ? { interval: c.interval } : {}),
        ...(c.count !== undefined ? { count: pyInt(c.count, 2, 200) } : {}),
        ...(manualValues !== undefined ? { manualValues } : {}),
        ...(manualLabels !== undefined ? { manualLabels } : {}),
        minorTicks: c.minorTicks,
        rotation: c.rotation,
        fontsize: c.fontsize,
        direction: c.direction as 'in' | 'out' | 'inout',
      };
    }

    case 'SetSpinesGrid':
      if (
        typeof c.top !== 'boolean' ||
        typeof c.right !== 'boolean' ||
        typeof c.bottom !== 'boolean' ||
        typeof c.left !== 'boolean' ||
        typeof c.gridVisible !== 'boolean' ||
        typeof c.gridLinestyle !== 'string' ||
        !VALID_GRID_LS.has(c.gridLinestyle) ||
        !isFiniteNum(c.gridAlpha)
      ) {
        return null;
      }
      return {
        type: 'SetSpinesGrid',
        target,
        top: c.top,
        right: c.right,
        bottom: c.bottom,
        left: c.left,
        gridVisible: c.gridVisible,
        gridLinestyle: c.gridLinestyle as '-' | '--' | ':' | '-.',
        gridAlpha: c.gridAlpha,
      };

    case 'StyleSeries':
      if (
        typeof c.seriesKind !== 'string' ||
        !VALID_SERIES_KINDS.has(c.seriesKind) ||
        !isNonNegInt(c.artistIndex) ||
        !isStr(c.color, 64) ||
        !isFiniteNum(c.alpha) ||
        typeof c.visible !== 'boolean'
      ) {
        return null;
      }
      if (
        c.linestyle !== undefined &&
        (typeof c.linestyle !== 'string' || !VALID_LINE_STYLES.has(c.linestyle as LineStyleValue))
      ) {
        return null;
      }
      if (c.linewidth !== undefined && !isFiniteNum(c.linewidth)) return null;
      if (
        c.marker !== undefined &&
        (typeof c.marker !== 'string' || !VALID_MARKERS.has(c.marker as MarkerValue))
      ) {
        return null;
      }
      if (c.markersize !== undefined && !isFiniteNum(c.markersize)) return null;
      return {
        type: 'StyleSeries',
        target,
        seriesKind: c.seriesKind as 'line' | 'bar' | 'collection' | 'image',
        artistIndex: c.artistIndex,
        color: c.color,
        ...(c.linestyle !== undefined ? { linestyle: c.linestyle as LineStyleValue } : {}),
        ...(c.linewidth !== undefined ? { linewidth: c.linewidth } : {}),
        ...(c.marker !== undefined ? { marker: c.marker as MarkerValue } : {}),
        ...(c.markersize !== undefined ? { markersize: c.markersize } : {}),
        alpha: c.alpha,
        visible: c.visible,
      };

    case 'DeleteSeries':
      if (
        typeof c.seriesKind !== 'string' ||
        !VALID_SERIES_KINDS.has(c.seriesKind) ||
        !isNonNegInt(c.artistIndex) ||
        typeof c.deleted !== 'boolean'
      ) {
        return null;
      }
      return {
        type: 'DeleteSeries',
        target,
        seriesKind: c.seriesKind as 'line' | 'bar' | 'collection' | 'image',
        artistIndex: c.artistIndex,
        deleted: c.deleted,
      };

    case 'RemoveAxes':
      if (typeof c.removed !== 'boolean') return null;
      return { type: 'RemoveAxes', target, removed: c.removed };

    case 'EditScriptText':
      if (
        !isNonNegInt(c.textIndex) ||
        !isFiniteNum(c.x) ||
        !isFiniteNum(c.y) ||
        typeof c.coordSpace !== 'string' ||
        !VALID_COORD_SPACE.has(c.coordSpace) ||
        typeof c.needsAxesTransform !== 'boolean' ||
        !isFiniteNum(c.fontsize) ||
        typeof c.fontweight !== 'string' ||
        !VALID_FONT_WEIGHTS.has(c.fontweight) ||
        !isStr(c.color, 64) ||
        typeof c.ha !== 'string' ||
        !VALID_HA.has(c.ha) ||
        typeof c.va !== 'string' ||
        !VALID_VA.has(c.va) ||
        typeof c.visible !== 'boolean'
      ) {
        return null;
      }
      if (c.text !== undefined && !isStr(c.text)) return null;
      return {
        type: 'EditScriptText',
        target,
        textIndex: c.textIndex,
        ...(c.text !== undefined ? { text: c.text } : {}),
        x: c.x,
        y: c.y,
        coordSpace: c.coordSpace as 'axes' | 'figure',
        needsAxesTransform: c.needsAxesTransform,
        fontsize: c.fontsize,
        fontweight: c.fontweight as 'normal' | 'bold',
        color: c.color,
        ha: c.ha as 'left' | 'center' | 'right',
        va: c.va as 'top' | 'center' | 'bottom',
        visible: c.visible,
      };

    case 'MoveLegend':
      if (!isStr(c.loc, 32) || !isFiniteNum(c.bboxX) || !isFiniteNum(c.bboxY)) return null;
      return {
        type: 'MoveLegend',
        target,
        ...(isNonNegInt(c.legendIndex) ? { legendIndex: c.legendIndex } : {}),
        loc: c.loc,
        bboxX: c.bboxX,
        bboxY: c.bboxY,
      };

    case 'StyleLegend':
      if (
        typeof c.visible !== 'boolean' ||
        typeof c.frameOn !== 'boolean' ||
        !isFiniteNum(c.ncol) ||
        !isFiniteNum(c.fontsize) ||
        !isStr(c.title, 512)
      ) {
        return null;
      }
      return {
        type: 'StyleLegend',
        target,
        ...(isNonNegInt(c.legendIndex) ? { legendIndex: c.legendIndex } : {}),
        visible: c.visible,
        frameOn: c.frameOn,
        ncol: pyInt(c.ncol, 1, 20),
        fontsize: c.fontsize,
        title: c.title,
      };

    case 'UpsertTextTag':
      if (
        !isStr(c.elementId, 256) ||
        !isStr(c.text) ||
        !isFiniteNum(c.x) ||
        !isFiniteNum(c.y) ||
        typeof c.coordSpace !== 'string' ||
        !VALID_COORD_SPACE.has(c.coordSpace) ||
        !isFiniteNum(c.fontsize) ||
        typeof c.fontweight !== 'string' ||
        !VALID_FONT_WEIGHTS.has(c.fontweight) ||
        !isStr(c.color, 64) ||
        typeof c.ha !== 'string' ||
        !VALID_HA.has(c.ha) ||
        typeof c.va !== 'string' ||
        !VALID_VA.has(c.va) ||
        typeof c.bboxEnabled !== 'boolean' ||
        !isStr(c.bboxColor, 64)
      ) {
        return null;
      }
      return {
        type: 'UpsertTextTag',
        target,
        elementId: c.elementId,
        text: c.text,
        x: c.x,
        y: c.y,
        coordSpace: c.coordSpace as 'axes' | 'figure',
        fontsize: c.fontsize,
        fontweight: c.fontweight as 'normal' | 'bold',
        color: c.color,
        ha: c.ha as 'left' | 'center' | 'right',
        va: c.va as 'top' | 'center' | 'bottom',
        bboxEnabled: c.bboxEnabled,
        bboxColor: c.bboxColor,
      };

    case 'DeleteTextTag':
      if (!isStr(c.elementId, 256)) return null;
      return { type: 'DeleteTextTag', target, elementId: c.elementId };

    case 'UpsertAnnotation':
      if (
        !isStr(c.elementId, 256) ||
        !isStr(c.text) ||
        !Array.isArray(c.xy) ||
        c.xy.length !== 2 ||
        !isFiniteNum(c.xy[0]) ||
        !isFiniteNum(c.xy[1]) ||
        !Array.isArray(c.xytext) ||
        c.xytext.length !== 2 ||
        !isFiniteNum(c.xytext[0]) ||
        !isFiniteNum(c.xytext[1]) ||
        !isFiniteNum(c.fontsize) ||
        typeof c.fontweight !== 'string' ||
        !VALID_FONT_WEIGHTS.has(c.fontweight) ||
        !isStr(c.color, 64) ||
        !isStr(c.arrowstyle, 32) ||
        !isStr(c.arrowColor, 64) ||
        !isFiniteNum(c.linewidth)
      ) {
        return null;
      }
      return {
        type: 'UpsertAnnotation',
        target,
        elementId: c.elementId,
        text: c.text,
        xy: [c.xy[0], c.xy[1]],
        xytext: [c.xytext[0], c.xytext[1]],
        fontsize: c.fontsize,
        fontweight: c.fontweight as 'normal' | 'bold',
        color: c.color,
        arrowstyle: c.arrowstyle,
        arrowColor: c.arrowColor,
        linewidth: c.linewidth,
      };

    case 'DeleteAnnotation':
      if (!isStr(c.elementId, 256)) return null;
      return { type: 'DeleteAnnotation', target, elementId: c.elementId };

    case 'SetManagedSavefig':
      if (
        !isStr(c.filename, 256) ||
        !isFiniteNum(c.dpi) ||
        (c.bboxInches !== 'tight' && c.bboxInches !== null) ||
        !isFiniteNum(c.padInches) ||
        typeof c.transparent !== 'boolean' ||
        typeof c.enabled !== 'boolean'
      ) {
        return null;
      }
      return {
        type: 'SetManagedSavefig',
        target,
        filename: c.filename,
        dpi: pyInt(c.dpi, 72, 1200),
        bboxInches: c.bboxInches,
        padInches: c.padInches,
        transparent: c.transparent,
        enabled: c.enabled,
      };

    default:
      return null;
  }
}

function encodeStateBase64(commands: EditCommand[]): string {
  const payload = JSON.stringify({ version: 1, commands });
  const bytes = new TextEncoder().encode(payload);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeStateBase64(b64: string): EditCommand[] {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text);
    if (parsed && Array.isArray(parsed.commands)) {
      const validated: EditCommand[] = [];
      for (const item of parsed.commands.slice(0, 2000)) {
        const clean = sanitizeCommand(item);
        if (clean) validated.push(clean);
      }
      return validated;
    }
  } catch {
    // ignore malformed state
  }
  return [];
}

/**
 * Emit standalone vanilla Matplotlib Python code inside a strictly bounded
 * `# >>> BYMATPLOT:BEGIN ... # <<< BYMATPLOT:END` block.
 */
export function emitFencedBlock(
  compacted: EditCommand[],
  figures: FigureInfo[],
  indent = ''
): { block: string; hash: string; bodyLines: string[] } {
  if (compacted.length === 0) {
    return { block: '', hash: '', bodyLines: [] };
  }

  const multiFigure = figures.length > 1;
  const needsTicker = compacted.some((c) => c.type === 'SetTicks');

  const body: string[] = [];
  body.push('import matplotlib.pyplot as _bymp_plt');
  if (needsTicker) {
    body.push('import matplotlib.ticker as _bymp_ticker');
  }
  body.push('');

  // Group commands by figIndex
  const figIndices = Array.from(new Set(compacted.map((c) => pyInt(c.target.figIndex)))).sort(
    (a, b) => a - b
  );

  for (const figIdx of figIndices) {
    const figInfo = figures[figIdx];
    const figNum = pyInt(figInfo?.figNumber ?? figIdx + 1, 1);
    const figVar = multiFigure ? `_bymp_fig_${figIdx}` : '_bymp_fig';
    const axesVar = multiFigure ? `_bymp_axes_${figIdx}` : '_bymp_axes';

    if (multiFigure) {
      body.push(`# Figure ${figNum}`);
      body.push(`${figVar} = _bymp_plt.figure(${figNum})`);
    } else {
      body.push(`${figVar} = _bymp_plt.gcf()`);
    }

    const figCmds = compacted.filter((c) => pyInt(c.target.figIndex) === figIdx);
    const needsAxesList = figCmds.some((c) => c.target.axesIndex !== null);
    if (needsAxesList) {
      const hasInset = figInfo?.axes.some((a) => a.role === 'INSET');
      if (hasInset) {
        body.push(
          `${axesVar} = [_a for _p in ${figVar}.get_axes() for _a in (_p, *getattr(_p, "child_axes", []))]`
        );
      } else {
        body.push(`${axesVar} = ${figVar}.get_axes()`);
      }
    }

    let currentAxesHeader: number | null = null;

    for (const cmd of figCmds) {
      const safeAxIdx = cmd.target.axesIndex !== null ? pyInt(cmd.target.axesIndex) : null;
      if (safeAxIdx !== null && safeAxIdx !== currentAxesHeader) {
        currentAxesHeader = safeAxIdx;
        body.push('');
        body.push(`# Axes ${currentAxesHeader}`);
      }

      const axExpr = safeAxIdx !== null ? `${axesVar}[${safeAxIdx}]` : figVar;

      switch (cmd.type) {
        case 'SetFigureSize': {
          body.push(
            `${figVar}.set_size_inches(${pyNum(cmd.widthInches, 3)}, ${pyNum(cmd.heightInches, 3)}, forward=True)`
          );
          break;
        }

        case 'SetFontFamily': {
          body.push('');
          body.push(`# Apply font family across figure`);
          body.push(
            `for _bymp_txt in ${figVar}.findobj(match=lambda _o: hasattr(_o, "set_fontfamily")):`
          );
          body.push(`    _bymp_txt.set_fontfamily(${pyStr(cmd.fontFamily)})`);
          break;
        }

        case 'SetMargins': {
          body.push(`${figVar}.set_layout_engine(None)`);
          body.push(
            `${figVar}.subplots_adjust(` +
              `left=${pyNum(cmd.left, 3)}, right=${pyNum(cmd.right, 3)}, ` +
              `top=${pyNum(cmd.top, 3)}, bottom=${pyNum(cmd.bottom, 3)}, ` +
              `wspace=${pyNum(cmd.wspace, 3)}, hspace=${pyNum(cmd.hspace, 3)})`
          );
          break;
        }

        case 'MoveAxes': {
          body.push(`if ${figVar}.get_layout_engine() is not None:`);
          body.push(`    ${figVar}.draw_without_rendering()`);
          body.push(`    ${figVar}.set_layout_engine(None)`);
          body.push(`${axExpr}.set_axes_locator(None)`);
          body.push(
            `${axExpr}.set_position([${pyNum(cmd.x, 4)}, ${pyNum(cmd.y, 4)}, ${pyNum(cmd.w, 4)}, ${pyNum(cmd.h, 4)}])`
          );
          break;
        }

        case 'SetText': {
          const hasPos = cmd.posX !== undefined && cmd.posY !== undefined;
          if (cmd.target.kind === 'suptitle') {
            const posArgs = hasPos
              ? `, x=${pyNum(cmd.posX!, 4)}, y=${pyNum(cmd.posY!, 4)}`
              : '';
            body.push(
              `${figVar}.suptitle(${pyStr(cmd.text)}, fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}${posArgs})`
            );
          } else if (cmd.target.kind === 'title') {
            if (hasPos) {
              body.push(
                `${axExpr}.set_title(${pyStr(cmd.text)}, fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}, x=${pyNum(cmd.posX!, 4)}, y=${pyNum(cmd.posY!, 4)}, pad=0.0)`
              );
            } else {
              const padArg = cmd.pad !== undefined ? `, pad=${pyNum(cmd.pad, 1)}` : '';
              body.push(
                `${axExpr}.set_title(${pyStr(cmd.text)}, fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}${padArg})`
              );
            }
          } else if (cmd.target.kind === 'xlabel') {
            const padArg = !hasPos && cmd.pad !== undefined ? `, labelpad=${pyNum(cmd.pad, 1)}` : '';
            body.push(
              `${axExpr}.set_xlabel(${pyStr(cmd.text)}, fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}${padArg})`
            );
            if (hasPos) {
              body.push(
                `${axExpr}.xaxis.set_label_coords(${pyNum(cmd.posX!, 4)}, ${pyNum(cmd.posY!, 4)})`
              );
            }
          } else if (cmd.target.kind === 'ylabel') {
            const padArg = !hasPos && cmd.pad !== undefined ? `, labelpad=${pyNum(cmd.pad, 1)}` : '';
            body.push(
              `${axExpr}.set_ylabel(${pyStr(cmd.text)}, fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}${padArg})`
            );
            if (hasPos) {
              body.push(
                `${axExpr}.yaxis.set_label_coords(${pyNum(cmd.posX!, 4)}, ${pyNum(cmd.posY!, 4)})`
              );
            }
          }
          break;
        }

        case 'SetAxisLimits': {
          const fn = cmd.axis === 'x' ? 'set_xlim' : 'set_ylim';
          body.push(`${axExpr}.${fn}(${pyNum(cmd.min, 4)}, ${pyNum(cmd.max, 4)})`);
          break;
        }

        case 'SetTicks': {
          const axisObj = cmd.axis === 'x' ? `${axExpr}.xaxis` : `${axExpr}.yaxis`;
          if (cmd.mode === 'interval' && cmd.interval && cmd.interval > 0) {
            body.push(
              `${axisObj}.set_major_locator(_bymp_ticker.MultipleLocator(${pyNum(cmd.interval, 4)}))`
            );
          } else if (cmd.mode === 'count' && cmd.count && cmd.count >= 2) {
            body.push(
              `${axisObj}.set_major_locator(_bymp_ticker.MaxNLocator(nbins=${pyInt(cmd.count, 2, 200)}))`
            );
          } else if (cmd.mode === 'manual' && cmd.manualValues) {
            const vals = `[${cmd.manualValues.map((v) => pyNum(v, 4)).join(', ')}]`;
            const setter = cmd.axis === 'x' ? 'set_xticks' : 'set_yticks';
            if (cmd.manualLabels && cmd.manualLabels.length === cmd.manualValues.length) {
              const lbls = `[${cmd.manualLabels.map((l) => pyStr(l)).join(', ')}]`;
              body.push(`${axExpr}.${setter}(${vals}, labels=${lbls})`);
            } else {
              body.push(`${axExpr}.${setter}(${vals})`);
            }
          }
          body.push(
            `${axExpr}.tick_params(axis=${pyStr(cmd.axis)}, labelsize=${pyNum(cmd.fontsize, 1)}, labelrotation=${pyNum(cmd.rotation, 1)}, direction=${pyStr(cmd.direction)})`
          );
          if (cmd.minorTicks) {
            body.push(`${axExpr}.minorticks_on()`);
          } else {
            body.push(`${axisObj}.set_minor_locator(_bymp_ticker.NullLocator())`);
          }
          break;
        }

        case 'SetSpinesGrid': {
          body.push(`${axExpr}.spines["top"].set_visible(${cmd.top ? 'True' : 'False'})`);
          body.push(`${axExpr}.spines["right"].set_visible(${cmd.right ? 'True' : 'False'})`);
          body.push(`${axExpr}.spines["bottom"].set_visible(${cmd.bottom ? 'True' : 'False'})`);
          body.push(`${axExpr}.spines["left"].set_visible(${cmd.left ? 'True' : 'False'})`);
          if (cmd.gridVisible) {
            body.push(
              `${axExpr}.grid(True, linestyle=${pyStr(cmd.gridLinestyle)}, alpha=${pyNum(cmd.gridAlpha, 2)})`
            );
          } else {
            body.push(`${axExpr}.grid(False)`);
          }
          break;
        }

        case 'StyleSeries': {
          const sIdx = pyInt(cmd.artistIndex);
          const legVar = `_bymp_sleg_${figIdx}_${safeAxIdx ?? 0}_${sIdx}`;
          if (cmd.seriesKind === 'line') {
            const v = `_bymp_ln_${sIdx}`;
            body.push(`if ${sIdx} < len(${axExpr}.get_lines()):`);
            body.push(`    ${v} = ${axExpr}.get_lines()[${sIdx}]`);
            body.push(`    ${v}.set_color(${pyStr(cmd.color)})`);
            if (cmd.linestyle !== undefined) {
              body.push(`    ${v}.set_linestyle(${pyStr(cmd.linestyle)})`);
            }
            if (cmd.linewidth !== undefined) {
              body.push(`    ${v}.set_linewidth(${pyNum(cmd.linewidth, 2)})`);
            }
            if (cmd.marker !== undefined) {
              body.push(`    ${v}.set_marker(${pyStr(cmd.marker)})`);
            }
            if (cmd.markersize !== undefined) {
              body.push(`    ${v}.set_markersize(${pyNum(cmd.markersize, 1)})`);
            }
            body.push(`    ${v}.set_alpha(${pyNum(cmd.alpha, 2)})`);
            body.push(`    ${v}.set_visible(${cmd.visible ? 'True' : 'False'})`);
            body.push(`    ${legVar} = ${axExpr}.get_legend()`);
            body.push(`    if ${legVar} is not None:`);
            body.push(`        for _h, _t in zip(${legVar}.legend_handles, ${legVar}.get_texts()):`);
            body.push(`            if _t.get_text() == ${v}.get_label() and hasattr(_h, "set_linestyle"):`);
            body.push(`                _h.set_color(${pyStr(cmd.color)})`);
            if (cmd.linestyle !== undefined) {
              body.push(`                _h.set_linestyle(${pyStr(cmd.linestyle)})`);
            }
            if (cmd.linewidth !== undefined) {
              body.push(`                _h.set_linewidth(${pyNum(cmd.linewidth, 2)})`);
            }
            if (cmd.marker !== undefined) {
              body.push(`                _h.set_marker(${pyStr(cmd.marker)})`);
            }
            body.push(`                _h.set_alpha(${pyNum(cmd.alpha, 2)})`);
          } else if (cmd.seriesKind === 'collection') {
            const v = `_bymp_col_${sIdx}`;
            body.push(`if ${sIdx} < len(${axExpr}.collections):`);
            body.push(`    ${v} = ${axExpr}.collections[${sIdx}]`);
            body.push(`    ${v}.set_facecolor(${pyStr(cmd.color)})`);
            body.push(`    ${v}.set_edgecolor(${pyStr(cmd.color)})`);
            body.push(`    ${v}.set_alpha(${pyNum(cmd.alpha, 2)})`);
            body.push(`    ${v}.set_visible(${cmd.visible ? 'True' : 'False'})`);
            body.push(`    ${legVar} = ${axExpr}.get_legend()`);
            body.push(`    if ${legVar} is not None:`);
            body.push(`        for _h, _t in zip(${legVar}.legend_handles, ${legVar}.get_texts()):`);
            body.push(`            if _t.get_text() == ${v}.get_label():`);
            body.push(`                if hasattr(_h, "set_facecolor"): _h.set_facecolor(${pyStr(cmd.color)})`);
            body.push(`                if hasattr(_h, "set_edgecolor"): _h.set_edgecolor(${pyStr(cmd.color)})`);
            body.push(`                _h.set_alpha(${pyNum(cmd.alpha, 2)})`);
          } else if (cmd.seriesKind === 'bar') {
            const v = `_bymp_bar_${sIdx}`;
            body.push(`if ${sIdx} < len(${axExpr}.containers):`);
            body.push(`    ${v} = ${axExpr}.containers[${sIdx}]`);
            body.push(`    for _p in getattr(${v}, "patches", []):`);
            body.push(`        _p.set_facecolor(${pyStr(cmd.color)})`);
            body.push(`        _p.set_alpha(${pyNum(cmd.alpha, 2)})`);
            body.push(`        _p.set_visible(${cmd.visible ? 'True' : 'False'})`);
            body.push(`    ${legVar} = ${axExpr}.get_legend()`);
            body.push(`    if ${legVar} is not None:`);
            body.push(`        for _h, _t in zip(${legVar}.legend_handles, ${legVar}.get_texts()):`);
            body.push(`            if _t.get_text() == ${v}.get_label():`);
            body.push(`                for _p in (getattr(_h, "patches", None) or [_h]):`);
            body.push(`                    if hasattr(_p, "set_facecolor"): _p.set_facecolor(${pyStr(cmd.color)})`);
            body.push(`                    _p.set_alpha(${pyNum(cmd.alpha, 2)})`);
          } else if (cmd.seriesKind === 'image') {
            const v = `_bymp_img_${sIdx}`;
            body.push(`if ${sIdx} < len(${axExpr}.images):`);
            body.push(`    ${v} = ${axExpr}.images[${sIdx}]`);
            body.push(`    ${v}.set_alpha(${pyNum(cmd.alpha, 2)})`);
            body.push(`    ${v}.set_visible(${cmd.visible ? 'True' : 'False'})`);
          }
          break;
        }

        case 'StyleMappable': {
          const hostIdx = pyInt(cmd.hostAxesIndex);
          const sIdx = pyInt(cmd.artistIndex);
          const hostAxExpr = `${axesVar}[${hostIdx}]`;
          const mVar = `_bymp_map_${figIdx}_${hostIdx}_${sIdx}`;
          if (cmd.mappableKind === 'image') {
            body.push(`if ${sIdx} < len(${hostAxExpr}.images):`);
            body.push(`    ${mVar} = ${hostAxExpr}.images[${sIdx}]`);
          } else {
            body.push(`if ${sIdx} < len(${hostAxExpr}.collections):`);
            body.push(`    ${mVar} = ${hostAxExpr}.collections[${sIdx}]`);
          }
          body.push(`    ${mVar}.set_cmap(${pyStr(cmd.cmap)})`);
          if (cmd.vmin !== cmd.vmax) {
            body.push(`    ${mVar}.set_clim(${pyNum(cmd.vmin, 4)}, ${pyNum(cmd.vmax, 4)})`);
          }
          break;
        }

        case 'DeleteSeries': {
          if (!cmd.deleted) break;
          const sIdx = pyInt(cmd.artistIndex);
          const legVar = `_bymp_dleg_${figIdx}_${safeAxIdx ?? 0}_${sIdx}`;
          if (cmd.seriesKind === 'line') {
            body.push(`if ${sIdx} < len(${axExpr}.get_lines()):`);
            body.push(`    ${axExpr}.get_lines()[${sIdx}].set_visible(False)`);
            body.push(`    ${axExpr}.get_lines()[${sIdx}].set_label("_nolegend_")`);
          } else if (cmd.seriesKind === 'collection') {
            body.push(`if ${sIdx} < len(${axExpr}.collections):`);
            body.push(`    ${axExpr}.collections[${sIdx}].set_visible(False)`);
            body.push(`    ${axExpr}.collections[${sIdx}].set_label("_nolegend_")`);
          } else if (cmd.seriesKind === 'bar') {
            body.push(`if ${sIdx} < len(${axExpr}.containers):`);
            body.push(`    _bymp_dbar_${sIdx} = ${axExpr}.containers[${sIdx}]`);
            body.push(`    for _p in getattr(_bymp_dbar_${sIdx}, "patches", []):`);
            body.push(`        _p.set_visible(False)`);
            body.push(`    _bymp_dbar_${sIdx}.set_label("_nolegend_")`);
          } else if (cmd.seriesKind === 'image') {
            body.push(`if ${sIdx} < len(${axExpr}.images):`);
            body.push(`    ${axExpr}.images[${sIdx}].set_visible(False)`);
          }
          // Refresh legend cleanly so deleted plots don't leave ghost entries
          body.push(`${legVar} = ${axExpr}.get_legend()`);
          body.push(`if ${legVar} is not None:`);
          body.push(`    _bymp_dh, _bymp_dl = ${axExpr}.get_legend_handles_labels()`);
          body.push(`    if _bymp_dh:`);
          body.push(`        _bymp_dtxts = ${legVar}.get_texts()`);
          body.push(
            `        ${axExpr}.legend(_bymp_dh, _bymp_dl, ncol=getattr(${legVar}, "_ncols", getattr(${legVar}, "_ncol", 1)), frameon=${legVar}.get_frame_on(), fontsize=(_bymp_dtxts[0].get_fontsize() if _bymp_dtxts else None), title=(${legVar}.get_title().get_text() or None if ${legVar}.get_title() is not None else None), loc=getattr(${legVar}, "_loc", "best"))`
          );
          body.push(`    else:`);
          body.push(`        ${legVar}.set_visible(False)`);
          break;
        }

        case 'RemoveAxes': {
          if (cmd.removed) {
            body.push(`${axExpr}.set_visible(False)`);
          }
          break;
        }

        case 'EditScriptText': {
          const tIdx = pyInt(cmd.textIndex);
          const stVar = `_bymp_st_${figIdx}_${safeAxIdx ?? 'fig'}_${tIdx}`;
          body.push(`if ${tIdx} < len(${axExpr}.texts):`);
          body.push(`    ${stVar} = ${axExpr}.texts[${tIdx}]`);
          if (cmd.needsAxesTransform && cmd.coordSpace === 'axes' && safeAxIdx !== null) {
            body.push(`    ${stVar}.set_transform(${axExpr}.transAxes)`);
          }
          body.push(`    ${stVar}.set_position((${pyNum(cmd.x, 4)}, ${pyNum(cmd.y, 4)}))`);
          if (cmd.text !== undefined) {
            body.push(`    ${stVar}.set_text(${pyStr(cmd.text)})`);
          }
          body.push(`    ${stVar}.set_fontsize(${pyNum(cmd.fontsize, 1)})`);
          body.push(`    ${stVar}.set_fontweight(${pyStr(cmd.fontweight)})`);
          body.push(`    ${stVar}.set_color(${pyStr(cmd.color)})`);
          body.push(`    ${stVar}.set_ha(${pyStr(cmd.ha)})`);
          body.push(`    ${stVar}.set_va(${pyStr(cmd.va)})`);
          body.push(`    ${stVar}.set_visible(${cmd.visible ? 'True' : 'False'})`);
          break;
        }

        case 'MoveLegend': {
          if (safeAxIdx === null) {
            const legIdx = pyInt(cmd.legendIndex ?? 0);
            const legVar = `_bymp_fleg_${figIdx}_${legIdx}`;
            body.push(`if ${legIdx} < len(${figVar}.legends):`);
            body.push(`    ${legVar} = ${figVar}.legends[${legIdx}]`);
            body.push(`    ${legVar}.set_loc(${pyStr(cmd.loc)})`);
            body.push(
              `    ${legVar}.set_bbox_to_anchor((${pyNum(cmd.bboxX, 4)}, ${pyNum(cmd.bboxY, 4)}), transform=${figVar}.transFigure)`
            );
          } else {
            const legVar = `_bymp_leg_${figIdx}_${safeAxIdx}`;
            body.push(`${legVar} = ${axExpr}.get_legend()`);
            body.push(`if ${legVar} is not None:`);
            body.push(`    ${legVar}.set_loc(${pyStr(cmd.loc)})`);
            body.push(
              `    ${legVar}.set_bbox_to_anchor((${pyNum(cmd.bboxX, 4)}, ${pyNum(cmd.bboxY, 4)}), transform=${axExpr}.transAxes)`
            );
          }
          break;
        }

        case 'StyleLegend': {
          if (safeAxIdx === null) {
            const legIdx = pyInt(cmd.legendIndex ?? 0);
            const legVar = `_bymp_fleg_s_${figIdx}_${legIdx}`;
            body.push(`if ${legIdx} < len(${figVar}.legends):`);
            body.push(`    ${legVar} = ${figVar}.legends[${legIdx}]`);
            body.push(`    _bymp_fh = list(getattr(${legVar}, "legend_handles", []))`);
            body.push(`    _bymp_fl = [_t.get_text() for _t in ${legVar}.get_texts()]`);
            body.push(`    _bymp_fbbox = ${legVar}.get_bbox_to_anchor()`);
            body.push(`    _bymp_floc = getattr(${legVar}, "_loc", "upper center")`);
            body.push(`    if _bymp_fh and _bymp_fl:`);
            body.push(`        ${legVar}.remove()`);
            body.push(`        if ${legVar} in ${figVar}.legends:`);
            body.push(`            ${figVar}.legends.remove(${legVar})`);
            body.push(
              `        ${legVar} = ${figVar}.legend(_bymp_fh, _bymp_fl, ncol=${pyInt(cmd.ncol, 1, 20)}, frameon=${cmd.frameOn ? 'True' : 'False'}, fontsize=${pyNum(cmd.fontsize, 1)}, title=${cmd.title ? pyStr(cmd.title) : 'None'}, loc=(_bymp_floc if not isinstance(_bymp_floc, tuple) else "lower left"))`
            );
            body.push(`        if _bymp_fbbox is not None:`);
            body.push(`            ${legVar}.set_bbox_to_anchor(_bymp_fbbox)`);
            body.push(`        if ${legIdx} < len(${figVar}.legends) - 1:`);
            body.push(`            ${figVar}.legends.pop()`);
            body.push(`            ${figVar}.legends.insert(${legIdx}, ${legVar})`);
            body.push(`    else:`);
            body.push(`        ${legVar}.set_frame_on(${cmd.frameOn ? 'True' : 'False'})`);
            body.push(`        ${legVar}.set_title(${pyStr(cmd.title)})`);
            body.push(`        for _t in ${legVar}.get_texts():`);
            body.push(`            _t.set_fontsize(${pyNum(cmd.fontsize, 1)})`);
            body.push(`    ${legVar}.set_visible(${cmd.visible ? 'True' : 'False'})`);
            const moveCmd = figCmds.find(
              (c) =>
                c.type === 'MoveLegend' &&
                c.target.axesIndex === null &&
                (c.legendIndex ?? 0) === legIdx
            );
            if (moveCmd && moveCmd.type === 'MoveLegend') {
              body.push(`    ${legVar}.set_loc(${pyStr(moveCmd.loc)})`);
              body.push(
                `    ${legVar}.set_bbox_to_anchor((${pyNum(moveCmd.bboxX, 4)}, ${pyNum(moveCmd.bboxY, 4)}), transform=${figVar}.transFigure)`
              );
            }
          } else {
            const legVar = `_bymp_leg_s_${figIdx}_${safeAxIdx}`;
            body.push(`${legVar} = ${axExpr}.get_legend()`);
            body.push(`if ${legVar} is not None:`);
            body.push(`    _bymp_h, _bymp_l = ${axExpr}.get_legend_handles_labels()`);
            body.push(`    if not _bymp_h:`);
            body.push(`        _bymp_h = list(getattr(${legVar}, "legend_handles", []))`);
            body.push(`        _bymp_l = [_t.get_text() for _t in ${legVar}.get_texts()]`);
            body.push(`    _bymp_abbox = ${legVar}.get_bbox_to_anchor()`);
            body.push(`    _bymp_aloc = getattr(${legVar}, "_loc", "best")`);
            body.push(`    if _bymp_h:`);
            body.push(
              `        ${legVar} = ${axExpr}.legend(_bymp_h, _bymp_l, ncol=${pyInt(cmd.ncol, 1, 20)}, frameon=${cmd.frameOn ? 'True' : 'False'}, fontsize=${pyNum(cmd.fontsize, 1)}, title=${cmd.title ? pyStr(cmd.title) : 'None'}, loc=(_bymp_aloc if not isinstance(_bymp_aloc, tuple) else "lower left"))`
            );
            body.push(`        if _bymp_abbox is not None:`);
            body.push(`            ${legVar}.set_bbox_to_anchor(_bymp_abbox)`);
            body.push(`    else:`);
            body.push(`        ${legVar}.set_frame_on(${cmd.frameOn ? 'True' : 'False'})`);
            body.push(`        ${legVar}.set_title(${pyStr(cmd.title)})`);
            body.push(`    ${legVar}.set_visible(${cmd.visible ? 'True' : 'False'})`);
            // Re-apply moved position if legend was also moved in the same figure/axes
            const moveCmd = figCmds.find(
              (c) => c.type === 'MoveLegend' && c.target.axesIndex === cmd.target.axesIndex
            );
            if (moveCmd && moveCmd.type === 'MoveLegend') {
              body.push(`    ${legVar}.set_loc(${pyStr(moveCmd.loc)})`);
              body.push(
                `    ${legVar}.set_bbox_to_anchor((${pyNum(moveCmd.bboxX, 4)}, ${pyNum(moveCmd.bboxY, 4)}), transform=${axExpr}.transAxes)`
              );
            }
          }
          break;
        }

        case 'UpsertTextTag': {
          const bboxPart = cmd.bboxEnabled
            ? `, bbox=dict(boxstyle="round,pad=0.25", facecolor=${pyStr(cmd.bboxColor)}, edgecolor="#CBD5E1", alpha=0.92)`
            : '';
          if (cmd.coordSpace === 'axes' && cmd.target.axesIndex !== null) {
            body.push(
              `${axExpr}.text(${pyNum(cmd.x, 4)}, ${pyNum(cmd.y, 4)}, ${pyStr(cmd.text)}, ` +
                `transform=${axExpr}.transAxes, fontsize=${pyNum(cmd.fontsize, 1)}, ` +
                `fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}, ` +
                `ha=${pyStr(cmd.ha)}, va=${pyStr(cmd.va)}${bboxPart})`
            );
          } else {
            body.push(
              `${figVar}.text(${pyNum(cmd.x, 4)}, ${pyNum(cmd.y, 4)}, ${pyStr(cmd.text)}, ` +
                `transform=${figVar}.transFigure, fontsize=${pyNum(cmd.fontsize, 1)}, ` +
                `fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}, ` +
                `ha=${pyStr(cmd.ha)}, va=${pyStr(cmd.va)}${bboxPart})`
            );
          }
          break;
        }

        case 'UpsertRefMarker': {
          if (cmd.markerKind === 'axvline') {
            body.push(
              `${axExpr}.axvline(${pyNum(cmd.value, 4)}, color=${pyStr(cmd.color)}, linestyle=${pyStr(cmd.linestyle)}, linewidth=${pyNum(cmd.linewidth, 2)}, alpha=${pyNum(cmd.alpha, 2)})`
            );
            if (cmd.label.trim()) {
              body.push(
                `${axExpr}.text(${pyNum(cmd.value, 4)}, 0.96, ${pyStr(cmd.label)}, transform=${axExpr}.get_xaxis_transform(), color=${pyStr(cmd.color)}, fontsize=8.5, fontweight="bold", ha="left", va="top", bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=${pyStr(cmd.color)}, alpha=0.88))`
              );
            }
          } else if (cmd.markerKind === 'axhline') {
            body.push(
              `${axExpr}.axhline(${pyNum(cmd.value, 4)}, color=${pyStr(cmd.color)}, linestyle=${pyStr(cmd.linestyle)}, linewidth=${pyNum(cmd.linewidth, 2)}, alpha=${pyNum(cmd.alpha, 2)})`
            );
            if (cmd.label.trim()) {
              body.push(
                `${axExpr}.text(0.98, ${pyNum(cmd.value, 4)}, ${pyStr(cmd.label)}, transform=${axExpr}.get_yaxis_transform(), color=${pyStr(cmd.color)}, fontsize=8.5, fontweight="bold", ha="right", va="bottom", bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=${pyStr(cmd.color)}, alpha=0.88))`
              );
            }
          } else if (cmd.markerKind === 'axvspan') {
            const v2 = cmd.value2 ?? cmd.value;
            const lo = Math.min(cmd.value, v2);
            const hi = Math.max(cmd.value, v2);
            body.push(
              `${axExpr}.axvspan(${pyNum(lo, 4)}, ${pyNum(hi, 4)}, color=${pyStr(cmd.color)}, alpha=${pyNum(cmd.alpha, 2)})`
            );
            if (cmd.label.trim()) {
              body.push(
                `${axExpr}.text(${pyNum((lo + hi) / 2, 4)}, 0.96, ${pyStr(cmd.label)}, transform=${axExpr}.get_xaxis_transform(), color=${pyStr(cmd.color)}, fontsize=8.5, fontweight="bold", ha="center", va="top", bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=${pyStr(cmd.color)}, alpha=0.88))`
              );
            }
          } else if (cmd.markerKind === 'axhspan') {
            const v2 = cmd.value2 ?? cmd.value;
            const lo = Math.min(cmd.value, v2);
            const hi = Math.max(cmd.value, v2);
            body.push(
              `${axExpr}.axhspan(${pyNum(lo, 4)}, ${pyNum(hi, 4)}, color=${pyStr(cmd.color)}, alpha=${pyNum(cmd.alpha, 2)})`
            );
            if (cmd.label.trim()) {
              body.push(
                `${axExpr}.text(0.98, ${pyNum((lo + hi) / 2, 4)}, ${pyStr(cmd.label)}, transform=${axExpr}.get_yaxis_transform(), color=${pyStr(cmd.color)}, fontsize=8.5, fontweight="bold", ha="right", va="center", bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=${pyStr(cmd.color)}, alpha=0.88))`
              );
            }
          }
          break;
        }

        case 'UpsertAnnotation': {
          body.push(
            `${axExpr}.annotate(${pyStr(cmd.text)}, ` +
              `xy=(${pyNum(cmd.xy[0], 4)}, ${pyNum(cmd.xy[1], 4)}), xycoords="data", ` +
              `xytext=(${pyNum(cmd.xytext[0], 4)}, ${pyNum(cmd.xytext[1], 4)}), textcoords="axes fraction", ` +
              `fontsize=${pyNum(cmd.fontsize, 1)}, fontweight=${pyStr(cmd.fontweight)}, color=${pyStr(cmd.color)}, ` +
              `arrowprops=dict(arrowstyle=${pyStr(cmd.arrowstyle)}, color=${pyStr(cmd.arrowColor)}, lw=${pyNum(cmd.linewidth, 2)}))`
          );
          break;
        }

        case 'SetManagedSavefig': {
          if (cmd.enabled) {
            const bboxArg = cmd.bboxInches ? `, bbox_inches=${pyStr(cmd.bboxInches)}` : '';
            body.push('');
            body.push(
              `${figVar}.savefig(${pyStr(cmd.filename)}, dpi=${pyInt(cmd.dpi, 72, 1200)}${bboxArg}, pad_inches=${pyNum(cmd.padInches, 2)}, transparent=${cmd.transparent ? 'True' : 'False'})`
            );
          }
          break;
        }

        default:
          break;
      }
    }
    body.push('');
  }

  // Trim trailing empty line inside body before hashing
  while (body.length > 0 && body[body.length - 1] === '') {
    body.pop();
  }

  const canonicalBody = body.join('\n');
  const hash = sha256Hex(canonicalBody).slice(0, 16);
  const stateB64 = encodeStateBase64(compacted);

  const lines = [
    `${indent}${BEGIN_MARKER} (managed by PlotSmith — safe to run standalone)`,
    ...body.map((line) => (line === '' ? '' : `${indent}${line}`)),
    `${indent}# @plotsmith:hash sha256:${hash}`,
    `${indent}# @plotsmith:state ${stateB64}`,
    `${indent}${END_MARKER}`,
  ];

  return {
    block: lines.join('\n'),
    hash,
    bodyLines: body,
  };
}

export interface ParsedFencedResult {
  hasBlock: boolean;
  baseScript: string;
  blockIndent: string;
  blockStartLine: number;
  blockEndLine: number;
  storedHash: string | null;
  computedHash: string | null;
  hydratedCommands: EditCommand[];
  hasManualConflict: boolean;
}

/**
 * Strips any existing `# >>> BYMATPLOT:BEGIN ... # <<< BYMATPLOT:END` block
 * from a user script in-memory, verifies its SHA-256 hash, and hydrates the
 * serialized EditCommand list for multi-session re-editing.
 */
export function parseFencedBlock(source: string): ParsedFencedResult {
  const lines = source.split(/\r?\n/);
  let startIdx = -1;
  let endIdx = -1;
  let blockIndent = '';

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(BEGIN_REGEX);
    if (m && startIdx === -1) {
      startIdx = i;
      blockIndent = m[1] ?? '';
      continue;
    }
    if (startIdx !== -1 && END_REGEX.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  if (startIdx === -1 || endIdx === -1) {
    return {
      hasBlock: false,
      baseScript: source,
      blockIndent: '',
      blockStartLine: -1,
      blockEndLine: -1,
      storedHash: null,
      computedHash: null,
      hydratedCommands: [],
      hasManualConflict: false,
    };
  }

  const innerLines = lines.slice(startIdx + 1, endIdx);
  let storedHash: string | null = null;
  let stateB64: string | null = null;
  const codeBody: string[] = [];

  for (const raw of innerLines) {
    const hm = raw.match(HASH_REGEX);
    if (hm) {
      storedHash = hm[1].toLowerCase();
      continue;
    }
    const sm = raw.match(STATE_REGEX);
    if (sm) {
      stateB64 = sm[1];
      continue;
    }
    if (blockIndent && raw.startsWith(blockIndent)) {
      codeBody.push(raw.slice(blockIndent.length));
    } else {
      codeBody.push(raw);
    }
  }

  while (codeBody.length > 0 && codeBody[codeBody.length - 1] === '') {
    codeBody.pop();
  }

  const computedHash = sha256Hex(codeBody.join('\n')).slice(0, 16);
  const hydratedCommands = stateB64 ? decodeStateBase64(stateB64) : [];
  const hasManualConflict =
    storedHash !== null && storedHash !== computedHash && hydratedCommands.length > 0;

  // Remove the fenced block cleanly (and at most 1 extra blank separator line)
  const before = lines.slice(0, startIdx);
  const after = lines.slice(endIdx + 1);
  if (before.length > 0 && before[before.length - 1] === '' && after.length > 0 && after[0] === '') {
    after.shift();
  }
  const baseScript = [...before, ...after].join('\n');

  return {
    hasBlock: true,
    baseScript,
    blockIndent,
    blockStartLine: startIdx,
    blockEndLine: endIdx,
    storedHash,
    computedHash,
    hydratedCommands,
    hasManualConflict,
  };
}

/**
 * Splices the generated fenced block into `baseScript` at the exact
 * AST-determined insertion line (`1-indexed`), preserving all user code,
 * comments, blank lines, and indentation.
 */
export function spliceFencedBlock(
  baseScript: string,
  fencedBlock: string,
  insertionLine1Based: number
): string {
  if (!fencedBlock.trim()) {
    return baseScript;
  }
  const lines = baseScript.split(/\r?\n/);
  const insertAt = Math.max(0, Math.min(lines.length, insertionLine1Based - 1));
  const before = lines.slice(0, insertAt);
  const after = lines.slice(insertAt);

  const needsLeadingBlank = before.length > 0 && before[before.length - 1].trim() !== '';
  const needsTrailingBlank = after.length > 0 && after[0].trim() !== '';

  const result: string[] = [
    ...before,
    ...(needsLeadingBlank ? [''] : []),
    ...fencedBlock.split('\n'),
    ...(needsTrailingBlank ? [''] : []),
    ...after,
  ];
  return result.join('\n');
}

export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  oldLine?: number;
  newLine?: number;
  text: string;
}

/**
 * Clean LCS line-level diff for the Code / Diff Drawer.
 */
export function computeUnifiedDiff(original: string, updated: string): DiffLine[] {
  const a = original.split(/\r?\n/);
  const b = updated.split(/\r?\n/);
  const m = a.length;
  const n = b.length;

  // Guard for very large scripts
  if (m * n > 250000) {
    return b.map((text, idx) => ({ kind: 'same', oldLine: idx + 1, newLine: idx + 1, text }));
  }

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', oldLine: i + 1, newLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'remove', oldLine: i + 1, text: a[i] });
      i++;
    } else {
      out.push({ kind: 'add', newLine: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < m) {
    out.push({ kind: 'remove', oldLine: i + 1, text: a[i] });
    i++;
  }
  while (j < n) {
    out.push({ kind: 'add', newLine: j + 1, text: b[j] });
    j++;
  }
  return out;
}
