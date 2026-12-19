import { EditCommand, FigureInfo, targetKey } from './types';

const COMMAND_ORDER: Record<EditCommand['type'], number> = {
  SetFigureSize: 5,
  SetMargins: 10,
  SetText: 20, // suptitle gets special priority below
  MoveAxes: 25,
  SetAxisLimits: 30,
  SetTicks: 40,
  SetSpinesGrid: 50,
  StyleSeries: 52,
  StyleMappable: 53,
  DeleteSeries: 54,
  EditScriptText: 58,
  MoveLegend: 60,
  StyleLegend: 65,
  UpsertTextTag: 70,
  UpsertRefMarker: 75,
  UpsertAnnotation: 80,
  RemoveAxes: 88,
  SetFontFamily: 90,
  SetManagedSavefig: 95,
  DeleteTextTag: 99,
  DeleteAnnotation: 99,
  DeleteRefMarker: 99,
};

function approxEq(a: number, b: number, eps = 1e-4): boolean {
  return Math.abs(a - b) <= eps;
}

function isBaselineNoOp(cmd: EditCommand, baselineFigures?: FigureInfo[]): boolean {
  if (!baselineFigures) return false;
  const fig = baselineFigures[cmd.target.figIndex];
  if (!fig) return false;

  if (cmd.type === 'SetFigureSize') {
    return (
      approxEq(cmd.widthInches, fig.figsize[0], 0.01) &&
      approxEq(cmd.heightInches, fig.figsize[1], 0.01)
    );
  }

  if (cmd.type === 'SetMargins') {
    const m = fig.margins;
    return (
      approxEq(cmd.left, m.left, 0.002) &&
      approxEq(cmd.right, m.right, 0.002) &&
      approxEq(cmd.top, m.top, 0.002) &&
      approxEq(cmd.bottom, m.bottom, 0.002) &&
      approxEq(cmd.wspace, m.wspace, 0.002) &&
      approxEq(cmd.hspace, m.hspace, 0.002)
    );
  }

  if (cmd.type === 'SetText' && cmd.target.kind === 'suptitle') {
    const s = fig.suptitle;
    const samePos =
      (cmd.posX === undefined || (s.posX !== undefined && approxEq(cmd.posX, s.posX, 0.002))) &&
      (cmd.posY === undefined || (s.posY !== undefined && approxEq(cmd.posY, s.posY, 0.002)));
    return (
      cmd.text === s.text &&
      approxEq(cmd.fontsize, s.fontsize, 0.1) &&
      cmd.fontweight === (s.fontweight === 'bold' ? 'bold' : 'normal') &&
      cmd.color.toLowerCase() === s.color.toLowerCase() &&
      samePos
    );
  }

  if (cmd.type === 'EditScriptText' && cmd.target.axesIndex == null) {
    const base = fig.scriptTexts?.find((t) => t.textIndex === cmd.textIndex);
    if (!base) return false;
    return (
      approxEq(cmd.x, base.x, 0.002) &&
      approxEq(cmd.y, base.y, 0.002) &&
      (cmd.text === undefined || cmd.text === base.text) &&
      approxEq(cmd.fontsize, base.fontsize, 0.1) &&
      cmd.fontweight === (base.fontweight === 'bold' ? 'bold' : 'normal') &&
      cmd.color.toLowerCase() === base.color.toLowerCase() &&
      cmd.ha === base.ha &&
      cmd.va === base.va &&
      cmd.visible === base.visible
    );
  }

  if (cmd.target.axesIndex == null) return false;
  const ax = fig.axes[cmd.target.axesIndex];
  if (!ax) return false;

  if (cmd.type === 'SetText') {
    const base =
      cmd.target.kind === 'title'
        ? ax.title
        : cmd.target.kind === 'xlabel'
          ? ax.xlabel
          : cmd.target.kind === 'ylabel'
            ? ax.ylabel
            : null;
    if (!base) return false;
    const samePos =
      (cmd.posX === undefined || (base.posX !== undefined && approxEq(cmd.posX, base.posX, 0.002))) &&
      (cmd.posY === undefined || (base.posY !== undefined && approxEq(cmd.posY, base.posY, 0.002)));
    return (
      cmd.text === base.text &&
      approxEq(cmd.fontsize, base.fontsize, 0.1) &&
      cmd.fontweight === (base.fontweight === 'bold' ? 'bold' : 'normal') &&
      cmd.color.toLowerCase() === base.color.toLowerCase() &&
      (cmd.pad === undefined || base.pad === undefined || approxEq(cmd.pad, base.pad, 0.1)) &&
      samePos
    );
  }

  if (cmd.type === 'SetAxisLimits') {
    const lim = cmd.axis === 'x' ? ax.xlim : ax.ylim;
    return approxEq(cmd.min, lim[0], 1e-4) && approxEq(cmd.max, lim[1], 1e-4);
  }

  if (cmd.type === 'SetSpinesGrid') {
    const sg = ax.spinesGrid;
    return (
      cmd.top === sg.top &&
      cmd.right === sg.right &&
      cmd.bottom === sg.bottom &&
      cmd.left === sg.left &&
      cmd.gridVisible === sg.gridVisible &&
      cmd.gridLinestyle === sg.gridLinestyle &&
      approxEq(cmd.gridAlpha, sg.gridAlpha, 0.01)
    );
  }

  if (cmd.type === 'StyleSeries') {
    const base = ax.series?.find(
      (s) => s.seriesKind === cmd.seriesKind && s.artistIndex === cmd.artistIndex
    );
    if (!base) return false;
    const sameBasic =
      cmd.color.toLowerCase() === base.color.toLowerCase() &&
      approxEq(cmd.alpha, base.alpha, 0.01) &&
      cmd.visible === base.visible;
    if (!sameBasic) return false;
    if (cmd.seriesKind === 'line') {
      return (
        (cmd.linestyle ?? '-') === (base.linestyle ?? '-') &&
        approxEq(cmd.linewidth ?? 1.5, base.linewidth ?? 1.5, 0.05) &&
        (cmd.marker ?? '') === (base.marker ?? '') &&
        approxEq(cmd.markersize ?? 6, base.markersize ?? 6, 0.1)
      );
    }
    return true;
  }

  if (cmd.type === 'MoveAxes') {
    const b = ax.posBounds;
    if (!b) return false;
    return (
      approxEq(cmd.x, b[0], 0.002) &&
      approxEq(cmd.y, b[1], 0.002) &&
      approxEq(cmd.w, b[2], 0.002) &&
      approxEq(cmd.h, b[3], 0.002)
    );
  }

  if (cmd.type === 'EditScriptText') {
    const base = ax.scriptTexts?.find((t) => t.textIndex === cmd.textIndex);
    if (!base) return false;
    return (
      approxEq(cmd.x, base.x, 0.002) &&
      approxEq(cmd.y, base.y, 0.002) &&
      (cmd.text === undefined || cmd.text === base.text) &&
      approxEq(cmd.fontsize, base.fontsize, 0.1) &&
      cmd.fontweight === (base.fontweight === 'bold' ? 'bold' : 'normal') &&
      cmd.color.toLowerCase() === base.color.toLowerCase() &&
      cmd.ha === base.ha &&
      cmd.va === base.va &&
      cmd.visible === base.visible
    );
  }

  if (cmd.type === 'DeleteSeries') {
    return !cmd.deleted;
  }

  if (cmd.type === 'RemoveAxes') {
    return !cmd.removed;
  }

  return false;
}

/**
 * Deterministic State Compactor:
 * 1. Last-write-wins folding per (ArtistTarget, command_type)
 * 2. Creation-Deletion cancellation for studio-created text tags & annotations
 * 3. Baseline no-op pruning (if edited back to original baseline values)
 * 4. Canonical deterministic ordering:
 *    Figure margins -> Suptitle -> Per-Axes (limits -> ticks -> spines/grid -> labels/title -> legend -> added text -> annotations) -> managed savefig
 */
export function compactCommands(
  commands: EditCommand[],
  baselineFigures?: FigureInfo[]
): EditCommand[] {
  const byKey = new Map<string, EditCommand>();
  const deletedTextIds = new Set<string>();
  const deletedAnnotationIds = new Set<string>();

  for (const cmd of commands) {
    if (cmd.type === 'DeleteTextTag') {
      const upsertKey = `UpsertTextTag::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.delete(upsertKey);
      deletedTextIds.add(cmd.elementId);
      continue;
    }

    if (cmd.type === 'UpsertTextTag') {
      deletedTextIds.delete(cmd.elementId);
      const upsertKey = `UpsertTextTag::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.set(upsertKey, cmd);
      continue;
    }

    if (cmd.type === 'DeleteAnnotation') {
      const upsertKey = `UpsertAnnotation::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.delete(upsertKey);
      deletedAnnotationIds.add(cmd.elementId);
      continue;
    }

    if (cmd.type === 'UpsertAnnotation') {
      deletedAnnotationIds.delete(cmd.elementId);
      const upsertKey = `UpsertAnnotation::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.set(upsertKey, cmd);
      continue;
    }

    if (cmd.type === 'DeleteRefMarker') {
      const upsertKey = `UpsertRefMarker::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.delete(upsertKey);
      continue;
    }

    if (cmd.type === 'UpsertRefMarker') {
      const upsertKey = `UpsertRefMarker::${cmd.target.figIndex}:${cmd.target.axesIndex ?? 'fig'}:${cmd.elementId}`;
      byKey.set(upsertKey, cmd);
      continue;
    }

    if (cmd.type === 'StyleMappable') {
      const key = `StyleMappable::${cmd.target.figIndex}:${cmd.hostAxesIndex}:${cmd.mappableKind}:${cmd.artistIndex}`;
      byKey.set(key, cmd);
      continue;
    }

    if (cmd.type === 'SetFigureSize') {
      byKey.set(`SetFigureSize::${cmd.target.figIndex}`, cmd);
      continue;
    }

    if (cmd.type === 'SetFontFamily') {
      byKey.set(`SetFontFamily::${cmd.target.figIndex}`, cmd);
      continue;
    }

    if (cmd.type === 'SetManagedSavefig') {
      const key = `SetManagedSavefig::${cmd.target.figIndex}`;
      if (!cmd.enabled) {
        byKey.delete(key);
      } else {
        byKey.set(key, cmd);
      }
      continue;
    }

    const extraAxis =
      cmd.type === 'SetAxisLimits' || cmd.type === 'SetTicks' ? `:${cmd.axis}` : '';
    const key = `${cmd.type}::${targetKey(cmd.target)}${extraAxis}`;
    byKey.set(key, cmd);
  }

  // Identify axes that are removed and series that are deleted so we don't emit dead edits for them
  const removedAxesKeys = new Set<string>();
  const deletedSeriesKeys = new Set<string>();
  for (const cmd of byKey.values()) {
    if (cmd.type === 'RemoveAxes' && cmd.removed && cmd.target.axesIndex !== null) {
      removedAxesKeys.add(`${cmd.target.figIndex}:${cmd.target.axesIndex}`);
    }
    if (cmd.type === 'DeleteSeries' && cmd.deleted && cmd.target.axesIndex !== null) {
      deletedSeriesKeys.add(
        `${cmd.target.figIndex}:${cmd.target.axesIndex}:${cmd.seriesKind}:${cmd.artistIndex}`
      );
    }
  }

  const pruned: EditCommand[] = [];
  for (const cmd of byKey.values()) {
    if (isBaselineNoOp(cmd, baselineFigures)) continue;
    if (
      cmd.type !== 'RemoveAxes' &&
      cmd.target.axesIndex !== null &&
      removedAxesKeys.has(`${cmd.target.figIndex}:${cmd.target.axesIndex}`)
    ) {
      continue;
    }
    if (
      cmd.type === 'StyleSeries' &&
      cmd.target.axesIndex !== null &&
      deletedSeriesKeys.has(
        `${cmd.target.figIndex}:${cmd.target.axesIndex}:${cmd.seriesKind}:${cmd.artistIndex}`
      )
    ) {
      continue;
    }
    pruned.push(cmd);
  }

  pruned.sort((a, b) => {
    if (a.target.figIndex !== b.target.figIndex) {
      return a.target.figIndex - b.target.figIndex;
    }

    const aIsFigLevel = a.target.axesIndex === null;
    const bIsFigLevel = b.target.axesIndex === null;

    // Figure-level margins & suptitle first; figure-level savefig last
    const aIsSave = a.type === 'SetManagedSavefig';
    const bIsSave = b.type === 'SetManagedSavefig';
    if (aIsSave !== bIsSave) return aIsSave ? 1 : -1;

    if (aIsFigLevel !== bIsFigLevel) {
      // Put figure size/margins/suptitle before axes, figure-level legends, added_text & font family after axes
      const aAfterAxes =
        a.type === 'UpsertTextTag' ||
        a.type === 'SetFontFamily' ||
        a.type === 'MoveLegend' ||
        a.type === 'StyleLegend';
      const bAfterAxes =
        b.type === 'UpsertTextTag' ||
        b.type === 'SetFontFamily' ||
        b.type === 'MoveLegend' ||
        b.type === 'StyleLegend';
      if (aIsFigLevel) return aAfterAxes ? 1 : -1;
      return bAfterAxes ? -1 : 1;
    }

    if (!aIsFigLevel && !bIsFigLevel && a.target.axesIndex !== b.target.axesIndex) {
      return (a.target.axesIndex ?? 0) - (b.target.axesIndex ?? 0);
    }

    const aOrder =
      a.type === 'SetText' && a.target.kind === 'suptitle'
        ? 15
        : a.type === 'SetText'
          ? 55
          : COMMAND_ORDER[a.type];
    const bOrder =
      b.type === 'SetText' && b.target.kind === 'suptitle'
        ? 15
        : b.type === 'SetText'
          ? 55
          : COMMAND_ORDER[b.type];

    if (aOrder !== bOrder) return aOrder - bOrder;

    // Tie-break deterministically
    return targetKey(a.target).localeCompare(targetKey(b.target));
  });

  return pruned;
}
