import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  HERMES_MARKETPLACE_SKILLS,
  HERMES_MARKETPLACE_URL,
} from '../data/hermesSkills';
import type {
  HermesSkill,
  SkillCategory,
  SkillTrustLevel,
} from '../types/chat';
import { parseSkillMarkdown, toRawGitHubUrl } from '../utils/skillParser';

interface SkillLibraryModalProps {
  isOpen: boolean;
  installedSkillIds: string[];
  activeSkillIds: string[];
  customSkills: HermesSkill[];
  onToggleInstallSkill: (skillId: string) => void;
  onInstallMultipleSkills?: (skillIds: string[]) => void;
  onToggleActiveSkill: (skillId: string) => void;
  onImportCustomSkill: (skill: HermesSkill) => void;
  onDeleteCustomSkill: (skillId: string) => void;
  onClose: () => void;
}

const CATEGORIES: Array<'All' | SkillCategory> = [
  'All',
  'Agentic AI',
  'Coding & Workflows',
  'DevOps & Infra',
  'Security & Review',
  'NVIDIA & AI',
  'Finance & Business',
  'Memory & Docs',
  'Research & Strategy',
  'Custom',
];

const TRUST_FILTERS: Array<'All' | SkillTrustLevel> = [
  'All',
  'Official',
  'Verified',
  'Community',
  'Custom',
];

type SortOption = 'popular' | 'name' | 'installed';

export const SkillLibraryModal: React.FC<SkillLibraryModalProps> = ({
  isOpen,
  installedSkillIds,
  activeSkillIds,
  customSkills,
  onToggleInstallSkill,
  onInstallMultipleSkills,
  onToggleActiveSkill,
  onImportCustomSkill,
  onDeleteCustomSkill,
  onClose,
}) => {
  const [tab, setTab] = useState<'browse' | 'import'>('browse');
  const [scope, setScope] = useState<'all' | 'installed'>('all');
  const [category, setCategory] = useState<'All' | SkillCategory>('All');
  const [trustFilter, setTrustFilter] = useState<'All' | SkillTrustLevel>('All');
  const [sortBy, setSortBy] = useState<SortOption>('popular');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(HERMES_MARKETPLACE_SKILLS[0].id);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');

  // Import SKILL.md state
  const [importUrl, setImportUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [importMarkdown, setImportMarkdown] = useState('');
  const [importCategory, setImportCategory] = useState<SkillCategory>('Custom');
  const [importError, setImportError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMobilePane('list');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const allSkills = useMemo(
    () => [...customSkills, ...HERMES_MARKETPLACE_SKILLS],
    [customSkills]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: 0 };
    for (const cat of CATEGORIES) {
      counts[cat] = 0;
    }
    for (const skill of allSkills) {
      if (scope === 'installed' && !installedSkillIds.includes(skill.id)) {
        continue;
      }
      if (trustFilter !== 'All' && skill.trust !== trustFilter) {
        continue;
      }
      counts.All += 1;
      counts[skill.category] = (counts[skill.category] || 0) + 1;
    }
    return counts;
  }, [allSkills, scope, trustFilter, installedSkillIds]);

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allSkills.filter((skill) => {
      if (scope === 'installed' && !installedSkillIds.includes(skill.id)) {
        return false;
      }
      if (category !== 'All' && skill.category !== category) {
        return false;
      }
      if (trustFilter !== 'All' && skill.trust !== trustFilter) {
        return false;
      }
      if (!q) return true;
      return (
        skill.name.toLowerCase().includes(q) ||
        skill.source.toLowerCase().includes(q) ||
        skill.description.toLowerCase().includes(q) ||
        skill.category.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'installed') {
        const aInst = installedSkillIds.includes(a.id) ? 1 : 0;
        const bInst = installedSkillIds.includes(b.id) ? 1 : 0;
        if (aInst !== bInst) return bInst - aInst;
      }
      const starsDiff = (b.stars ?? 0) - (a.stars ?? 0);
      if (starsDiff !== 0) return starsDiff;
      return a.name.localeCompare(b.name);
    });
  }, [allSkills, scope, category, trustFilter, sortBy, query, installedSkillIds]);

  const uninstalledVisibleIds = useMemo(
    () =>
      filteredSkills
        .filter((s) => !installedSkillIds.includes(s.id))
        .map((s) => s.id),
    [filteredSkills, installedSkillIds]
  );

  const selectedSkill = useMemo(() => {
    return (
      filteredSkills.find((s) => s.id === selectedId) ||
      filteredSkills[0] ||
      allSkills.find((s) => s.id === selectedId) ||
      allSkills[0]
    );
  }, [filteredSkills, allSkills, selectedId]);

  if (!isOpen) return null;

  const handleFetchFromUrl = async () => {
    setImportError('');
    if (!importUrl.trim()) {
      setImportError('Paste a GitHub SKILL.md URL or raw markdown link first.');
      return;
    }

    let rawUrl = '';
    try {
      rawUrl = toRawGitHubUrl(importUrl);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid URL.');
      return;
    }

    setFetchingUrl(true);
    try {
      const res = await fetch(rawUrl);
      if (!res.ok) {
        throw new Error(`Could not fetch SKILL.md (HTTP ${res.status}).`);
      }
      const text = await res.text();
      setImportMarkdown(text);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? `${err.message} If the site blocks browser CORS, paste the SKILL.md text directly below.`
          : 'Failed to fetch URL. Paste the SKILL.md text directly below.'
      );
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    const parsed = parseSkillMarkdown(importMarkdown, {
      sourceUrl: importUrl.trim() || undefined,
      category: importCategory,
    });

    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }

    onImportCustomSkill(parsed.skill);
    setSelectedId(parsed.skill.id);
    setImportUrl('');
    setImportMarkdown('');
    setImportCategory('Custom');
    setTab('browse');
    setScope('all');
    setCategory('All');
    setTrustFilter('All');
  };

  const handleInstallVisible = () => {
    if (uninstalledVisibleIds.length === 0) return;
    if (onInstallMultipleSkills) {
      onInstallMultipleSkills(uninstalledVisibleIds);
    } else {
      for (const id of uninstalledVisibleIds) {
        onToggleInstallSkill(id);
      }
    }
  };

  const isSelectedInstalled = selectedSkill
    ? installedSkillIds.includes(selectedSkill.id)
    : false;
  const isSelectedActive = selectedSkill
    ? activeSkillIds.includes(selectedSkill.id)
    : false;

  return (
    <div
      className="nuvra-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="skill-library-title"
    >
      <div className="nuvra-modal-in flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-zinc-200 bg-white shadow-xl sm:h-[88dvh] sm:rounded-2xl dark:border-zinc-800 dark:bg-[#17191C]">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2.5 border-b border-zinc-200 px-4 py-2.5 sm:items-center sm:px-6 sm:py-4 dark:border-zinc-800">
          <div className="min-w-0 flex-1">
            <h2
              id="skill-library-title"
              className="truncate text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Keahlian Tambahan (Hermes Skills)
            </h2>
            <p className="mt-0.5 line-clamp-2 text-[11px] sm:text-xs text-zinc-500 sm:line-clamp-none dark:text-zinc-400">
              Pasang keahlian siap pakai agar asisten AI otomatis mengikuti panduan khusus (coding, riset, dokumen, bisnis, dll).
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href={HERMES_MARKETPLACE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <span>hermesagent.com</span>
              <ExternalLink className="h-3 w-3 text-zinc-400" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close skill library"
              title="Tutup"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100/80 text-zinc-600 transition-[background-color,color,transform] duration-150 hover:bg-zinc-200/80 hover:text-zinc-950 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 sm:rounded-lg sm:bg-transparent dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white dark:sm:bg-transparent"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Top Tabs */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200 px-4 sm:px-6 dark:border-zinc-800">
          <div className="flex gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => {
                setTab('browse');
                setMobilePane('list');
              }}
              className={`min-h-[42px] sm:min-h-0 border-b-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap font-mono tabular-nums ${
                tab === 'browse'
                  ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Browse Skills ({allSkills.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`min-h-[42px] sm:min-h-0 border-b-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'import'
                  ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Import SKILL.md
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            <span>{installedSkillIds.length} terpasang</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">{activeSkillIds.length} aktif</span>
          </div>
        </div>

        {/* Tab Content */}
        {tab === 'browse' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Search & Filters (hidden on mobile when inspecting a single skill detail) */}
            <div
              className={`${
                mobilePane === 'detail' ? 'hidden md:block' : 'block'
              } shrink-0 border-b border-zinc-200/80 px-4 py-2.5 space-y-2 sm:px-6 sm:py-3 dark:border-zinc-800/80`}
            >
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative flex-1 lg:max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari keahlian, penulis, atau kemampuan..."
                    aria-label="Search Hermes skills"
                    className="min-h-[36px] sm:min-h-[34px] w-full rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-3 text-[13px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
                  <select
                    aria-label="Filter by trust level"
                    value={trustFilter}
                    onChange={(e) =>
                      setTrustFilter(e.target.value as 'All' | SkillTrustLevel)
                    }
                    className="min-h-[34px] sm:min-h-[32px] rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] sm:text-xs text-zinc-700 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    {TRUST_FILTERS.map((trust) => (
                      <option key={trust} value={trust}>
                        {trust === 'All' ? 'Semua level' : trust}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sort skills"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="min-h-[34px] sm:min-h-[32px] rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] sm:text-xs text-zinc-700 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <option value="popular">Urut: Populer</option>
                    <option value="name">Urut: A–Z</option>
                    <option value="installed">Urut: Terpasang</option>
                  </select>

                  <div className="col-span-2 grid grid-cols-2 items-center gap-1 rounded-xl sm:rounded-lg bg-zinc-100 p-1 sm:flex dark:bg-zinc-800/80">
                    <button
                      type="button"
                      onClick={() => setScope('all')}
                      className={`min-h-[32px] sm:min-h-0 rounded-lg sm:rounded-md px-2.5 py-1 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                        scope === 'all'
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      Semua Katalog
                    </button>
                    <button
                      type="button"
                      onClick={() => setScope('installed')}
                      className={`min-h-[32px] sm:min-h-0 rounded-lg sm:rounded-md px-2.5 py-1 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap font-mono tabular-nums ${
                        scope === 'installed'
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      Terpasang ({installedSkillIds.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
                {CATEGORIES.map((cat) => {
                  const count = categoryCounts[cat] ?? 0;
                  if (cat === 'Custom' && count === 0) return null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[32px] sm:min-h-0 rounded-lg px-2.5 py-1 text-[11.5px] sm:text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 ${
                        category === cat
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                      }`}
                    >
                      {cat}{' '}
                      <span className="font-mono tabular-nums opacity-70">
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split List + Detail (Desktop: side-by-side, Mobile: full-height 2-step pane flow) */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
              {/* Left Skill List */}
              <div
                className={`${
                  mobilePane === 'list' ? 'flex flex-1 min-h-0' : 'hidden md:flex'
                } w-full flex-col md:w-[45%] md:shrink-0 md:border-r border-zinc-200 dark:border-zinc-800`}
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/70 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800/70 dark:text-zinc-400">
                  <span className="font-mono tabular-nums">
                    {filteredSkills.length} dari {allSkills.length} skill
                  </span>
                  {scope === 'all' && uninstalledVisibleIds.length > 1 && (
                    <button
                      type="button"
                      onClick={handleInstallVisible}
                      className="min-h-[30px] rounded-md px-2 py-0.5 font-medium text-emerald-700 transition-colors hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 whitespace-nowrap"
                    >
                      + Pasang {uninstalledVisibleIds.length} terlihat
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-3.5 space-y-2">
                  {filteredSkills.length === 0 ? (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400">
                      Tidak ada skill yang cocok dengan filter ini.
                    </div>
                  ) : (
                    filteredSkills.map((skill) => {
                      const isSelected = selectedSkill?.id === skill.id;
                      const installed = installedSkillIds.includes(skill.id);
                      const active = activeSkillIds.includes(skill.id);

                      return (
                        <div
                          key={skill.id}
                          className={`flex items-stretch justify-between gap-2.5 rounded-xl border p-2.5 sm:p-3 transition-[background-color,border-color,box-shadow] duration-150 ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-50/40 shadow-xs dark:border-emerald-500 dark:bg-emerald-950/20'
                              : 'border-zinc-200/80 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#1A1D21] dark:hover:border-zinc-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(skill.id);
                              setMobilePane('detail');
                            }}
                            className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                                {skill.name}
                              </span>
                              {active && (
                                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                                  · Aktif
                                </span>
                              )}
                              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-zinc-400 md:hidden" aria-hidden="true" />
                            </div>
                            <div className="mt-0.5 truncate text-[10.5px] sm:text-[11px] text-zinc-500 dark:text-zinc-400">
                              {skill.source} · {skill.trust}
                              {typeof skill.stars === 'number'
                                ? ` · ${skill.stars} stars`
                                : ''}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11.5px] sm:text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                              {skill.description}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleInstallSkill(skill.id)}
                            aria-label={
                              installed
                                ? `Uninstall ${skill.name}`
                                : `Install ${skill.name}`
                            }
                            className={`shrink-0 self-center inline-flex min-h-[34px] sm:min-h-[30px] items-center justify-center rounded-xl sm:rounded-lg px-2.5 py-1 text-[11px] font-medium transition-[background-color,transform] duration-150 active:scale-95 whitespace-nowrap ${
                              installed
                                ? 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                                : 'bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                            }`}
                          >
                            {installed ? 'Terpasang' : '+ Pasang'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Detail View */}
              <div
                className={`${
                  mobilePane === 'detail' ? 'flex flex-1 min-h-0 flex-col' : 'hidden md:flex md:flex-1 md:min-h-0 md:flex-col'
                }`}
              >
                {/* Mobile Back Bar */}
                <div className="flex shrink-0 items-center justify-between border-b border-zinc-200/80 bg-zinc-50/80 px-3 py-1.5 md:hidden dark:border-zinc-800 dark:bg-[#141619]">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-200/60 active:scale-[0.98] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Kembali ke daftar skill</span>
                  </button>
                  {selectedSkill && (
                    <span className="truncate pl-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {selectedSkill.category}
                    </span>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
                  {selectedSkill ? (
                    <div className="space-y-4 sm:space-y-5">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-[15px] sm:text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                              {selectedSkill.name}
                            </h3>
                            <div className="mt-1 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                              {selectedSkill.source} · {selectedSkill.trust} · {selectedSkill.category}
                              {typeof selectedSkill.stars === 'number' && (
                                <span className="font-mono tabular-nums">
                                  {' '}· {selectedSkill.stars} stars
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="hidden md:flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleInstallSkill(selectedSkill.id)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-[background-color,transform] duration-150 hover:bg-zinc-50 active:scale-95 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
                            >
                              {isSelectedInstalled ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>Installed</span>
                                </>
                              ) : (
                                <>
                                  <Download className="h-3.5 w-3.5" />
                                  <span>Install</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!isSelectedInstalled) {
                                  onToggleInstallSkill(selectedSkill.id);
                                }
                                onToggleActiveSkill(selectedSkill.id);
                              }}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-[background-color,transform] duration-150 active:scale-95 whitespace-nowrap ${
                                isSelectedActive
                                  ? 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>{isSelectedActive ? 'Active in chat' : 'Use in chat'}</span>
                            </button>

                            {selectedSkill.isCustom && (
                              <button
                                type="button"
                                onClick={() => onDeleteCustomSkill(selectedSkill.id)}
                                aria-label={`Delete '${selectedSkill.name}'`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:border-red-300 hover:text-red-600 dark:border-zinc-700 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="mt-2.5 sm:mt-3 text-[13px] sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                          {selectedSkill.description}
                        </p>
                      </div>

                      <div>
                        <h4 className="mb-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Instruksi SKILL.md (Otomatis dipakai AI saat diaktifkan)
                        </h4>
                        <pre className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 sm:p-4 font-mono text-[11px] sm:text-xs leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-[#111315] dark:text-zinc-300">
                          {selectedSkill.instructions}
                        </pre>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500">Pilih skill untuk melihat instruksinya.</p>
                  )}
                </div>

                {/* Mobile Sticky Thumb-Zone Action Bar */}
                {selectedSkill && (
                  <div className="flex shrink-0 items-center gap-2 border-t border-zinc-200 bg-white/95 px-3.5 py-2.5 backdrop-blur-md md:hidden dark:border-zinc-800 dark:bg-[#17191C]/95">
                    <button
                      type="button"
                      onClick={() => onToggleInstallSkill(selectedSkill.id)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 transition-[background-color,transform] duration-150 hover:bg-zinc-50 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      {isSelectedInstalled ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Terpasang</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5" />
                          <span>Pasang</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isSelectedInstalled) {
                          onToggleInstallSkill(selectedSkill.id);
                        }
                        onToggleActiveSkill(selectedSkill.id);
                      }}
                      className={`inline-flex min-h-[40px] flex-[1.4] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] whitespace-nowrap ${
                        isSelectedActive
                          ? 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{isSelectedActive ? 'Aktif di Chat' : 'Gunakan di Chat'}</span>
                    </button>

                    {selectedSkill.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteCustomSkill(selectedSkill.id);
                          setMobilePane('list');
                        }}
                        aria-label={`Delete '${selectedSkill.name}'`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition-colors hover:border-red-300 hover:text-red-600 active:scale-95 dark:border-zinc-700 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleImportSubmit} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 sm:p-4 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
              <label
                htmlFor="skill-url-input"
                className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Ambil SKILL.md dari URL GitHub
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="skill-url-input"
                  type="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://github.com/NVIDIA/skills/blob/main/skills/ethos-explore/SKILL.md"
                  className="min-h-[38px] sm:min-h-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-[12.5px] sm:px-3.5 sm:text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleFetchFromUrl}
                  disabled={fetchingUrl}
                  className="min-h-[38px] sm:min-h-0 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 whitespace-nowrap"
                >
                  {fetchingUrl ? 'Mengambil...' : 'Ambil SKILL.md'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Link GitHub <span className="font-mono">/blob/</span> otomatis diubah ke <span className="font-mono">raw.githubusercontent.com</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
              <div className="sm:col-span-2 flex items-end">
                <label
                  htmlFor="skill-md-body"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Isi SKILL.md (YAML frontmatter + instruksi)
                </label>
              </div>
              <div>
                <label
                  htmlFor="skill-category-select"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Kategori
                </label>
                <select
                  id="skill-category-select"
                  value={importCategory}
                  onChange={(e) => setImportCategory(e.target.value as SkillCategory)}
                  className="min-h-[38px] sm:min-h-0 w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-[12.5px] sm:text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              id="skill-md-body"
              rows={9}
              value={importMarkdown}
              onChange={(e) => setImportMarkdown(e.target.value)}
              placeholder={`---\nname: my-hermes-skill\ndescription: Briefly describe what this skill teaches the model.\nauthor: your-handle\n---\n\n# My Hermes Skill\n\n1. Step-by-step workflow instructions...`}
              className="w-full rounded-xl border border-zinc-300 bg-white p-3.5 font-mono text-[12.5px] sm:text-xs leading-relaxed text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />

            {importError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {importError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setTab('browse')}
                className="min-h-[40px] sm:min-h-0 rounded-xl border border-zinc-200 sm:border-transparent px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 active:scale-[0.98] dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Import &amp; Pasang Skill</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
