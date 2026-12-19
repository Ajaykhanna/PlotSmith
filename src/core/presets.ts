import {
  AxesInfo,
  EditCommand,
  FigureInfo,
  VisionMode,
} from './types';

export interface ColorPaletteDef {
  id: string;
  name: string;
  badge: string;
  colors: string[];
}

export const COLORBLIND_PALETTES: ColorPaletteDef[] = [
  {
    id: 'okabe-ito',
    name: 'Okabe-Ito',
    badge: 'Colorblind-Safe',
    colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#0F172A'],
  },
  {
    id: 'paul-tol',
    name: 'Paul Tol',
    badge: 'Colorblind-Safe',
    colors: ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB'],
  },
  {
    id: 'viridis',
    name: 'Viridis',
    badge: 'Perceptual',
    colors: ['#440154', '#3B528B', '#21918C', '#5EC962', '#D4B91E'],
  },
  {
    id: 'cividis',
    name: 'Cividis',
    badge: 'CVD-Optimal',
    colors: ['#00224E', '#3D4B6E', '#7C7B78', '#B8AA67', '#FDE737'],
  },
  {
    id: 'journal-lab',
    name: 'Journal Lab',
    badge: 'High-Contrast',
    colors: ['#2563EB', '#DC2626', '#0F766E', '#D97706', '#4F46E5', '#475569'],
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    badge: 'Print B&W',
    colors: ['#0F172A', '#475569', '#64748B', '#94A3B8', '#1E293B'],
  },
];

export const COLORMAP_OPTIONS: { name: string; gradient: string }[] = [
  { name: 'viridis', gradient: 'linear-gradient(90deg, #440154, #3b528b, #21918c, #5ec962, #fde725)' },
  { name: 'cividis', gradient: 'linear-gradient(90deg, #00204d, #414d6b, #7c7b78, #bcad6c, #ffea46)' },
  { name: 'plasma', gradient: 'linear-gradient(90deg, #0d0887, #7e03a8, #cc4778, #f89540, #f0f921)' },
  { name: 'inferno', gradient: 'linear-gradient(90deg, #000004, #57106e, #bb3754, #f98e09, #fcffa4)' },
  { name: 'magma', gradient: 'linear-gradient(90deg, #000004, #51127c, #b73779, #fb8861, #fcfdbf)' },
  { name: 'coolwarm', gradient: 'linear-gradient(90deg, #3b4cc0, #8db0fe, #dddcdc, #f4987a, #b40426)' },
  { name: 'RdBu_r', gradient: 'linear-gradient(90deg, #053061, #4393c3, #f7f7f7, #d6604d, #67001f)' },
  { name: 'Spectral_r', gradient: 'linear-gradient(90deg, #5e4fa2, #66c2a5, #ffffbf, #f46d43, #9e0142)' },
  { name: 'gray', gradient: 'linear-gradient(90deg, #000000, #808080, #ffffff)' },
  { name: 'turbo', gradient: 'linear-gradient(90deg, #30123b, #28bbec, #a2fc3c, #fb8022, #7a0403)' },
];

export const VISION_MODES: { id: VisionMode; label: string; shortLabel: string; matrix?: string }[] = [
  { id: 'normal', label: 'Normal Vision', shortLabel: 'Normal' },
  {
    id: 'deuteranopia',
    label: 'Deuteranopia (Red-Green)',
    shortLabel: 'Deuteranopia',
    matrix: '0.625 0.375 0 0 0  0.70 0.30 0 0 0  0 0.30 0.70 0 0  0 0 0 1 0',
  },
  {
    id: 'protanopia',
    label: 'Protanopia (Red-Blind)',
    shortLabel: 'Protanopia',
    matrix: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopia (Blue-Yellow)',
    shortLabel: 'Tritanopia',
    matrix: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0',
  },
  {
    id: 'grayscale',
    label: 'Grayscale Print Preview',
    shortLabel: 'Grayscale',
    matrix: '0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0 0 0 1 0',
  },
];

export const MATHTEXT_SYMBOLS: { label: string; insert: string; title: string }[] = [
  { label: 'α', insert: 'α', title: 'Alpha (α)' },
  { label: 'β', insert: 'β', title: 'Beta (β)' },
  { label: 'γ', insert: 'γ', title: 'Gamma (γ)' },
  { label: 'Δ', insert: 'Δ', title: 'Delta (Δ)' },
  { label: 'λ', insert: 'λ', title: 'Lambda (λ)' },
  { label: 'μ', insert: 'μ', title: 'Micro / Mu (μ)' },
  { label: 'σ', insert: 'σ', title: 'Sigma (σ)' },
  { label: '±', insert: '±', title: 'Plus-Minus (±)' },
  { label: '°', insert: '°', title: 'Degree (°)' },
  { label: 'Å', insert: 'Å', title: 'Angstrom (Å)' },
  { label: 'cm⁻¹', insert: 'cm$^{-1}$', title: 'Inverse cm (MathText)' },
  { label: '×10ⁿ', insert: '$\\times 10^{n}$', title: 'Scientific notation' },
  { label: 'x²', insert: '$^{2}$', title: 'Superscript 2' },
  { label: 'x₀', insert: '$_{0}$', title: 'Subscript 0' },
];

/**
 * Generates a batch applying a colorblind-safe palette across all active visible subplots.
 */
export function buildFigurePaletteCommands(
  figure: FigureInfo,
  palette: ColorPaletteDef,
  onlyAxes?: AxesInfo
): EditCommand[] {
  const cmds: EditCommand[] = [];
  const targets = onlyAxes
    ? [onlyAxes]
    : figure.axes.filter((a) => a.visible !== false && a.role !== 'COLORBAR');

  for (const ax of targets) {
    const colorable = (ax.series ?? []).filter((s) => !s.deleted && s.seriesKind !== 'image');
    colorable.forEach((s, idx) => {
      cmds.push({
        type: 'StyleSeries',
        target: {
          figIndex: figure.figIndex,
          axesIndex: ax.axesIndex,
          kind: 'series',
          elementId: s.elementId,
        },
        seriesKind: s.seriesKind,
        artistIndex: s.artistIndex,
        color: palette.colors[idx % palette.colors.length],
        linestyle: s.seriesKind === 'line' ? s.linestyle ?? '-' : undefined,
        linewidth: s.seriesKind === 'line' ? s.linewidth ?? 1.5 : undefined,
        marker: s.seriesKind === 'line' ? s.marker ?? '' : undefined,
        markersize: s.seriesKind === 'line' ? s.markersize ?? 6 : undefined,
        alpha: s.alpha,
        visible: s.visible,
      });
    });
  }

  return cmds;
}
