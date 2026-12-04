import { Contrast, Type } from 'lucide-react';
import type { FontSizeOption } from '../types';

interface AccessibilityBarProps {
  fontSize: FontSizeOption;
  onFontSizeChange: (size: FontSizeOption) => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
}

const FONT_OPTIONS: { id: FontSizeOption; label: string; ariaLabel: string }[] = [
  { id: 'normal', label: 'Normal', ariaLabel: 'Tamaño de texto normal' },
  { id: 'large', label: 'Grande', ariaLabel: 'Tamaño de texto grande' },
  { id: 'xlarge', label: 'Muy Grande', ariaLabel: 'Tamaño de texto muy grande' },
];

export function AccessibilityBar({
  fontSize,
  onFontSizeChange,
  highContrast,
  onToggleHighContrast,
}: AccessibilityBarProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b-4 border-[#004d28] bg-[#006837] text-white shadow-md">
      <div className="mx-auto max-w-5xl px-3 py-2.5 sm:px-6">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Corporate identity */}
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-white bg-white font-black text-[#004d28]"
            >
              UP
            </div>
            <div>
              <p className="text-lg font-extrabold leading-tight text-white">
                Convivencias UP - Punta Umbría
              </p>
              <p className="text-sm font-semibold text-white">
                Unidad Progresista de la ONCE
              </p>
            </div>
          </div>

          {/* Fixed Accessibility Controls */}
          <nav
            aria-label="Barra de accesibilidad"
            className="flex flex-wrap items-center gap-2"
          >
            <div
              role="group"
              aria-label="Cambiar tamaño de fuente"
              className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-white bg-[#004d28] p-1"
            >
              <span className="inline-flex items-center gap-1 px-2 text-sm font-bold text-white">
                <Type className="h-4 w-4" aria-hidden="true" />
                <span>Texto:</span>
              </span>
              {FONT_OPTIONS.map((opt) => {
                const active = fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={opt.ariaLabel}
                    onClick={() => onFontSizeChange(opt.id)}
                    className={`touch-target rounded-lg px-3 py-2 text-sm font-extrabold transition ${
                      active
                        ? 'bg-white text-[#004d28] underline decoration-2 underline-offset-4'
                        : 'bg-transparent text-white hover:bg-[#006837]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={highContrast}
              onClick={onToggleHighContrast}
              className={`touch-target inline-flex items-center gap-2 rounded-xl border-2 border-white px-4 py-2 text-sm font-extrabold transition ${
                highContrast
                  ? 'bg-[#FFFF00] text-[#000000]'
                  : 'bg-[#004d28] text-white hover:bg-white hover:text-[#004d28]'
              }`}
            >
              <Contrast className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                {highContrast ? 'Alto Contraste: Activado' : 'Modo Alto Contraste'}
              </span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
