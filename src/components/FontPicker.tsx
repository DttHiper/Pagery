import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  FONT_CATALOG,
  FONT_CATEGORIES,
  normalizeFontId,
  resolveFontDefinition,
  type FontDefinition,
} from '../lib/fontCatalog';
import type { CatalogFontId, FontCategory, FontFamily } from '../types/pdf';

const RECENT_FONTS_KEY = 'pagery.recentFonts.v1';

function readRecentFonts(): CatalogFontId[] {
  try {
    const raw = localStorage.getItem(RECENT_FONTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is CatalogFontId => typeof id === 'string').slice(0, 3);
  } catch {
    return [];
  }
}

function recordRecentFont(id: CatalogFontId): CatalogFontId[] {
  const prev = readRecentFonts();
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, 3);
  try {
    localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
  return next;
}

interface FontPickerProps {
  value: FontFamily;
  matchedFontId?: FontFamily;
  onChange: (fontId: CatalogFontId) => void;
}

export const FontPicker: React.FC<FontPickerProps> = ({
  value,
  matchedFontId,
  onChange,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FontCategory>('all');
  const [recentIds, setRecentIds] = useState<CatalogFontId[]>(() => readRecentFonts());

  const activeId = normalizeFontId(value);
  const activeDef = resolveFontDefinition(activeId);
  const matchedId = matchedFontId ? normalizeFontId(matchedFontId) : null;
  const matchedDef = matchedId ? resolveFontDefinition(matchedId) : null;
  const isMatchedActive = Boolean(matchedId && activeId === matchedId);

  const categoryLabel = (cat: FontCategory): string => {
    switch (cat) {
      case 'sans':
        return t('properties.fontCatSans');
      case 'serif':
        return t('properties.fontCatSerif');
      case 'math':
        return t('properties.fontCatMath');
      case 'mono':
        return t('properties.fontCatMono');
      case 'display':
        return t('properties.fontCatDisplay');
      case 'handwriting':
        return t('properties.fontCatHandwriting');
    }
  };

  const filteredFonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONT_CATALOG.filter((def) => {
      if (category !== 'all' && def.category !== category) return false;
      if (!q) return true;
      return (
        def.label.toLowerCase().includes(q) ||
        def.id.includes(q) ||
        def.category.includes(q)
      );
    });
  }, [query, category]);

  const recentDefs = useMemo(() => {
    if (query.trim() !== '' || category !== 'all') return [];
    return recentIds
      .filter((id) => id !== matchedId)
      .map((id) => resolveFontDefinition(id));
  }, [recentIds, matchedId, query, category]);

  const handleSelect = (def: FontDefinition) => {
    setRecentIds(recordRecentFont(def.id));
    onChange(def.id);
    setOpen(false);
  };

  const renderRow = (def: FontDefinition, badge?: string) => {
    const selected = def.id === activeId;
    return (
      <button
        key={`${badge ?? 'cat'}-${def.id}`}
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleSelect(def)}
        aria-pressed={selected}
        className={`flex h-8 w-full items-center justify-between gap-2 rounded-[6px] px-2.5 text-left transition-[background-color,color] duration-150 ${
          selected
            ? 'bg-[var(--pg-active-row)] text-[var(--pg-text-primary)]'
            : 'text-[var(--pg-text-secondary)] hover:bg-[var(--pg-hover)] hover:text-[var(--pg-text-primary)]'
        }`}
      >
        <span
          className="truncate text-[13px]"
          style={{ fontFamily: def.cssFamily }}
        >
          {def.label}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {badge && (
            <span className="text-[10px] font-medium text-[var(--pg-accent-text)]">
              {badge}
            </span>
          )}
          {selected && (
            <Check
              className="h-3.5 w-3.5 text-[var(--pg-accent)]"
              strokeWidth={1.75}
            />
          )}
        </span>
      </button>
    );
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[12px] text-[var(--pg-text-muted)]">
          {t('properties.fontFamily')}
        </span>
        {isMatchedActive && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--pg-accent-text)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--pg-accent)]" />
            {t('properties.fontMatchedBadge')}
          </span>
        )}
      </div>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-left transition-[background-color,border-color] duration-150 hover:bg-[var(--pg-hover)]"
      >
        <span
          className="truncate text-[13px] text-[var(--pg-text-primary)]"
          style={{ fontFamily: activeDef.cssFamily }}
        >
          {activeDef.label}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="text-[11px] text-[var(--pg-text-muted)]">
            {categoryLabel(activeDef.category)}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[var(--pg-text-muted)] transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
            strokeWidth={1.5}
          />
        </span>
      </button>

      {open && (
        <div
          data-properties-panel="true"
          className="mt-2 rounded-[10px] border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] p-2 shadow-[var(--pg-shadow-float)]"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          {/* Search input */}
          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pg-text-muted)]"
              strokeWidth={1.5}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('properties.searchFonts')}
              aria-label={t('properties.searchFonts')}
              className="h-8 w-full rounded-[6px] border border-[var(--pg-border)] bg-[var(--pg-raised)] pr-7 pl-8 text-[12px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] outline-none focus:border-[var(--pg-accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('common.close')}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {/* Category chips */}
          <div className="mb-2 flex flex-wrap gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setCategory('all')}
              aria-pressed={category === 'all'}
              className={`h-6 rounded-[6px] px-2 text-[11px] font-medium transition-[background-color,color] duration-150 ${
                category === 'all'
                  ? 'bg-[var(--pg-btn-primary-bg)] text-[var(--pg-btn-primary-fg)]'
                  : 'bg-[var(--pg-raised)] text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              {t('properties.fontCatAll')}
            </button>
            {FONT_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setCategory(cat)}
                  aria-pressed={active}
                  className={`h-6 rounded-[6px] px-2 text-[11px] font-medium transition-[background-color,color] duration-150 ${
                    active
                      ? 'bg-[var(--pg-btn-primary-bg)] text-[var(--pg-btn-primary-fg)]'
                      : 'bg-[var(--pg-raised)] text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  {categoryLabel(cat)}
                </button>
              );
            })}
          </div>

          {/* Scrollable font list */}
          <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
            {matchedDef && !query.trim() && category === 'all' && (
              <div>
                <div className="mb-1 px-2 text-[11px] text-[var(--pg-text-muted)]">
                  {t('properties.fontAutoMatched')}
                </div>
                {renderRow(matchedDef, t('properties.fontMatchedBadge'))}
              </div>
            )}

            {recentDefs.length > 0 && (
              <div>
                <div className="mb-1 px-2 text-[11px] text-[var(--pg-text-muted)]">
                  {t('properties.fontRecent')}
                </div>
                <div className="space-y-0.5">
                  {recentDefs.map((def) => renderRow(def))}
                </div>
              </div>
            )}

            {filteredFonts.length === 0 ? (
              <p className="px-2 py-4 text-center text-[12px] text-[var(--pg-text-muted)]">
                {t('properties.noFontsFound')}
              </p>
            ) : (
              <div className="space-y-0.5">
                {!query.trim() && category === 'all' && (matchedDef || recentDefs.length > 0) && (
                  <div className="mb-1 px-2 text-[11px] text-[var(--pg-text-muted)]">
                    {t('properties.fontAllLibrary', { count: FONT_CATALOG.length })}
                  </div>
                )}
                {filteredFonts.map((def) => renderRow(def))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
