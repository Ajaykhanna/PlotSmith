import React, { useEffect, useRef, useState } from 'react';

interface ColorInputProps {
  value: string;
  fallback?: string;
  ariaLabel?: string;
  className?: string;
  debounceMs?: number;
  /** Optional immediate callback for local hex label preview at 60 FPS */
  onPreviewChange?: (hex: string) => void;
  /** Debounced commit callback (flushed immediately when the picker closes/blurs) */
  onCommit: (hex: string) => void;
}

/**
 * Debounced native `<input type="color">` wrapper.
 * Prevents the OS color wheel's high-frequency drag events from flooding the
 * Pyodide worker while keeping live preview responsive and flushing the final
 * picked color immediately when the dialog closes.
 */
export const ColorInput: React.FC<ColorInputProps> = ({
  value,
  fallback = '#2563EB',
  ariaLabel,
  className,
  debounceMs = 160,
  onPreviewChange,
  onCommit,
}) => {
  const normalizedProp = value.startsWith('#') ? value : fallback;
  const [draft, setDraft] = useState<string>(normalizedProp);
  const timerRef = useRef<number | null>(null);
  const pendingHexRef = useRef<string | null>(null);
  const lastCommittedRef = useRef<string>(normalizedProp.toLowerCase());
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    // Sync external updates (e.g. swatch click, Undo/Redo, Reset) when idle
    if (pendingHexRef.current === null) {
      setDraft(normalizedProp);
      lastCommittedRef.current = normalizedProp.toLowerCase();
    }
  }, [normalizedProp]);

  const flushPending = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const next = pendingHexRef.current;
    pendingHexRef.current = null;
    if (next && next.toLowerCase() !== lastCommittedRef.current) {
      lastCommittedRef.current = next.toLowerCase();
      onCommitRef.current(next);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return (
    <input
      type="color"
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => {
        const nextHex = e.target.value;
        setDraft(nextHex);
        onPreviewChange?.(nextHex);
        pendingHexRef.current = nextHex;

        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
          flushPending();
        }, debounceMs);
      }}
      onBlur={() => {
        flushPending();
      }}
      className={className}
    />
  );
};
