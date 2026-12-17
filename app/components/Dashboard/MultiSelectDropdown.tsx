'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Search } from 'lucide-react';
import Checkbox from '../UI/Checkbox';

export interface MultiSelectItem {
    id: string;
    label: string;
    /** Optional small visual indicator (color dot, avatar etc.) */
    leading?: React.ReactNode;
    /** Optional inline subtitle / hint shown right of label */
    sublabel?: string;
}

interface MultiSelectDropdownProps {
    /** Button label when nothing selected */
    label: string;
    /** Lucide icon for the button */
    icon?: React.ReactNode;
    items: MultiSelectItem[];
    selectedIds: string[];
    onChange: (ids: string[]) => void;
    /** Show internal search input (recommended for >8 items) */
    searchable?: boolean;
    /** Placeholder for the internal search */
    searchPlaceholder?: string;
    /** Dropdown width in px */
    width?: number;
    /** Align dropdown to the right of the trigger button */
    alignRight?: boolean;
}

export default function MultiSelectDropdown({
    label, icon, items, selectedIds, onChange,
    searchable, searchPlaceholder, width = 280, alignRight,
}: MultiSelectDropdownProps) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    useEffect(() => {
        if (!open) setQuery('');
    }, [open]);

    const [offset, setOffset] = useState(0);
    useEffect(() => {
        if (!open) return;
        const fit = () => {
            const rect = ref.current?.getBoundingClientRect();
            if (!rect) return;
            const size = Math.min(width, window.innerWidth - 24);
            const left = alignRight ? rect.right - size : rect.left;
            setOffset(Math.max(12, Math.min(left, window.innerWidth - size - 12)) - left);
        };
        fit();
        window.addEventListener('resize', fit);
        const observer = new ResizeObserver(fit);
        if (ref.current) observer.observe(ref.current);
        return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
    }, [open, width, alignRight]);

    const filtered = query
        ? items.filter(i => i.label.toLowerCase().includes(query.toLowerCase()))
        : items;

    const toggle = (id: string) => {
        onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);
    };

    const hasSelection = selectedIds.length > 0;
    const buttonLabel = hasSelection
        ? `${label} · ${selectedIds.length}`
        : label;

    return (
        <div className="relative" ref={ref} onKeyDown={e => { if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); } }}>
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`filter-pill inline-flex items-center gap-2 ${hasSelection ? 'active' : ''}`}>
                {icon}<span>{buttonLabel}</span><ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div className="absolute top-full mt-2 z-50 p-1.5 rounded-md bg-surface border border-default shadow-lg animate-in fade-in duration-150" style={{ width, maxWidth: 'calc(100vw - 24px)', [alignRight ? 'right' : 'left']: alignRight ? -offset : offset }}>
                    {searchable && (
                        <div className="relative mb-1.5">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                            <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={searchPlaceholder || t('select.search')} aria-label={searchPlaceholder || t('select.search')} className="input-field !pl-9" />
                        </div>
                    )}
                    <div className="max-h-72 overflow-y-auto">
                        {!filtered.length && <p className="py-6 text-center text-[13px] text-text-muted">{t('select.empty')}</p>}
                        {filtered.map(item => (
                            <button key={item.id} type="button" role="checkbox" aria-checked={selectedIds.includes(item.id)} onClick={() => toggle(item.id)} className="w-full flex items-center gap-2.5 min-h-[36px] px-2.5 rounded-sm text-left text-[13px] text-text-primary hover:bg-hover transition-colors">
                                <Checkbox checked={selectedIds.includes(item.id)} />
                                {item.leading && <span className="shrink-0">{item.leading}</span>}
                                <span className="flex-1 truncate">{item.label}</span>
                                {item.sublabel && <span className="shrink-0 text-[12px] text-text-muted">{item.sublabel}</span>}
                            </button>
                        ))}
                    </div>
                    {hasSelection && <button type="button" onClick={() => onChange([])} className="w-full min-h-[36px] mt-1.5 rounded-sm text-[13px] text-text-secondary hover:bg-hover hover:text-text-primary">{t('select.clear')}</button>}
                </div>
            )}
        </div>
    );
}
