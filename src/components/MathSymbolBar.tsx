import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useI18n } from '../i18n';

type SymbolGroupId = 'relations' | 'logic' | 'calculus' | 'greek' | 'scripts';

const SYMBOL_GROUPS: Record<SymbolGroupId, ReadonlyArray<string>> = {
  relations: ['=', '≠', '≈', '≡', '<', '>', '≤', '≥', '±', '×', '÷', '∞'],
  logic: ['∀', '∃', '∄', '∈', '∉', '⊂', '⊆', '∪', '∩', '∧', '∨', '¬', '⟹', '⟺', '→', 'ℝ', 'ℕ', 'ℤ'],
  calculus: ['∑', '∏', '∫', '∮', '∂', '∇', '√', '∛', 'Δ', '⋅', '⊥', '∥'],
  greek: ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'ψ', 'ω', 'Ω'],
  scripts: ['₀', '₁', '₂', '₃', 'ₙ', 'ₘ', 'ₚ', '₊', '₋', 'ᵢ', 'ⱼ', 'ₖ', '⁰', '¹', '²', '³', 'ⁿ', '⁺'],
};

const GROUP_ORDER: ReadonlyArray<SymbolGroupId> = [
  'relations',
  'logic',
  'calculus',
  'greek',
  'scripts',
];

interface MathSymbolBarProps {
  defaultOpen?: boolean;
  onInsertSymbol: (symbol: string) => void;
}

export const MathSymbolBar: React.FC<MathSymbolBarProps> = ({
  defaultOpen = false,
  onInsertSymbol,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const [group, setGroup] = useState<SymbolGroupId>('logic');

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  const groupLabel = (id: SymbolGroupId): string => {
    switch (id) {
      case 'relations':
        return t('properties.mathTabRelations');
      case 'logic':
        return t('properties.mathTabLogic');
      case 'calculus':
        return t('properties.mathTabCalculus');
      case 'greek':
        return t('properties.mathTabGreek');
      case 'scripts':
        return t('properties.mathTabScripts');
    }
  };

  return (
    <div className="border-t border-[var(--pg-border)] pt-4">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-[12px] text-[var(--pg-text-secondary)] transition-colors duration-150 hover:text-[var(--pg-text-primary)]"
      >
        <span>{t('properties.mathSymbolsTitle')}</span>
        <ChevronRight
          className={`h-3.5 w-3.5 text-[var(--pg-text-muted)] transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
          strokeWidth={1.5}
        />
      </button>

      {open && (
        <div className="mt-2.5 space-y-2">
          <div className="flex flex-wrap gap-1">
            {GROUP_ORDER.map((id) => {
              const active = group === id;
              return (
                <button
                  key={id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setGroup(id)}
                  aria-pressed={active}
                  className={`h-6 rounded-[6px] px-2 text-[11px] font-medium transition-[background-color,color] duration-150 ${
                    active
                      ? 'bg-[var(--pg-btn-primary-bg)] text-[var(--pg-btn-primary-fg)]'
                      : 'bg-[var(--pg-raised)] text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  {groupLabel(id)}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-6 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1.5">
            {SYMBOL_GROUPS[group].map((sym) => (
              <button
                key={sym}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertSymbol(sym)}
                title={sym}
                aria-label={sym}
                className="inline-flex h-7 items-center justify-center rounded-[6px] text-[14px] text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-surface)] active:scale-95"
                style={{
                  fontFamily: '"Noto Sans Math", "STIX Two Math", "Noto Sans", sans-serif',
                }}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
