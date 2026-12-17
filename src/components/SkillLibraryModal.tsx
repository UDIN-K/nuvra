import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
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

  // Import SKILL.md state
  const [importUrl, setImportUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [importMarkdown, setImportMarkdown] = useState('');
  const [importCategory, setImportCategory] = useState<SkillCategory>('Custom');
  const [importError, setImportError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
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
      className="nuvra-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="skill-library-title"
    >
      <div className="nuvra-modal-in flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div>
            <h2
              id="skill-library-title"
              className="text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Keahlian Tambahan (Hermes Skills)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Pasang keahlian siap pakai agar asisten AI otomatis mengikuti panduan khusus (coding, riset, dokumen, bisnis, dll).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={HERMES_MARKETPLACE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <span>hermesagent.com</span>
              <ExternalLink className="h-3 w-3 text-zinc-400" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close skill library"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Top Tabs */}
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-6 dark:border-zinc-800">
          <div className="flex gap-5">
            <button
              type="button"
              onClick={() => setTab('browse')}
              className={`border-b-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap font-mono tabular-nums ${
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
              className={`border-b-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'import'
                  ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Import SKILL.md
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            <span>{installedSkillIds.length} installed</span>
            <span aria-hidden="true">·</span>
            <span>{activeSkillIds.length} active in chat</span>
          </div>
        </div>

        {/* Tab Content */}
        {tab === 'browse' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Search & Filters */}
            <div className="border-b border-zinc-200/80 px-6 py-3 space-y-2.5 dark:border-zinc-800/80">
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search skills, authors, or capabilities..."
                    aria-label="Search Hermes skills"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by trust level"
                    value={trustFilter}
                    onChange={(e) =>
                      setTrustFilter(e.target.value as 'All' | SkillTrustLevel)
                    }
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    {TRUST_FILTERS.map((trust) => (
                      <option key={trust} value={trust}>
                        {trust === 'All' ? 'All trust tiers' : trust}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sort skills"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <option value="popular">Sort: Popular</option>
                    <option value="name">Sort: A–Z</option>
                    <option value="installed">Sort: Installed first</option>
                  </select>

                  <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800/80">
                    <button
                      type="button"
                      onClick={() => setScope('all')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        scope === 'all'
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      All Catalog
                    </button>
                    <button
                      type="button"
                      onClick={() => setScope('installed')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap font-mono tabular-nums ${
                        scope === 'installed'
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      Installed ({installedSkillIds.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
                {CATEGORIES.map((cat) => {
                  const count = categoryCounts[cat] ?? 0;
                  if (cat === 'Custom' && count === 0) return null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

            {/* Split List + Detail */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
              {/* Left Skill List */}
              <div className="flex w-full shrink-0 md:shrink md:w-[45%] flex-col max-h-[270px] md:max-h-none md:min-h-0 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800/70 dark:text-zinc-400">
                  <span className="font-mono tabular-nums">
                    Showing {filteredSkills.length} of {allSkills.length} skills
                  </span>
                  {scope === 'all' && uninstalledVisibleIds.length > 1 && (
                    <button
                      type="button"
                      onClick={handleInstallVisible}
                      className="font-medium text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 whitespace-nowrap"
                    >
                      + Install all {uninstalledVisibleIds.length} shown
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
                  {filteredSkills.length === 0 ? (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400">
                      No skills match your current filter.
                    </div>
                  ) : (
                    filteredSkills.map((skill) => {
                      const isSelected = selectedSkill?.id === skill.id;
                      const installed = installedSkillIds.includes(skill.id);
                      const active = activeSkillIds.includes(skill.id);

                      return (
                        <div
                          key={skill.id}
                          className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-50/40 dark:border-emerald-500 dark:bg-emerald-950/20'
                              : 'border-zinc-200/80 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#1A1D21] dark:hover:border-zinc-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(skill.id)}
                            className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
                          >
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                                {skill.name}
                              </span>
                              {active && (
                                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                                  · Active
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {skill.source} · {skill.trust}
                              {typeof skill.stars === 'number'
                                ? ` · ${skill.stars} stars`
                                : ''}
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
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
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              installed
                                ? 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                                : 'bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                            }`}
                          >
                            {installed ? 'Installed' : '+ Install'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Detail View */}
              <div className="shrink-0 md:shrink md:flex-1 md:overflow-y-auto p-5">
                {selectedSkill ? (
                  <div className="space-y-5">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                            {selectedSkill.name}
                          </h3>
                          <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {selectedSkill.source} · {selectedSkill.trust} · {selectedSkill.category}
                            {typeof selectedSkill.stars === 'number' && (
                              <span className="font-mono tabular-nums">
                                {' '}· {selectedSkill.stars} stars
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleInstallSkill(selectedSkill.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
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
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:border-red-300 hover:text-red-600 dark:border-zinc-700 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {selectedSkill.description}
                      </p>
                    </div>

                    <div>
                      <h4 className="mb-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        SKILL.md Instructions (Injected into system context when active)
                      </h4>
                      <pre className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-[#111315] dark:text-zinc-300">
                        {selectedSkill.instructions}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">Select a skill to inspect its instructions.</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleImportSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
              <label
                htmlFor="skill-url-input"
                className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Fetch SKILL.md from GitHub URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="skill-url-input"
                  type="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://github.com/NVIDIA/skills/blob/main/skills/ethos-explore/SKILL.md"
                  className="flex-1 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleFetchFromUrl}
                  disabled={fetchingUrl}
                  className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 whitespace-nowrap"
                >
                  {fetchingUrl ? 'Fetching...' : 'Fetch SKILL.md'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                GitHub <span className="font-mono">/blob/</span> links automatically convert to <span className="font-mono">raw.githubusercontent.com</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="skill-md-body"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  SKILL.md contents (YAML frontmatter + instructions)
                </label>
              </div>
              <div>
                <label
                  htmlFor="skill-category-select"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Category
                </label>
                <select
                  id="skill-category-select"
                  value={importCategory}
                  onChange={(e) => setImportCategory(e.target.value as SkillCategory)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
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
              rows={11}
              value={importMarkdown}
              onChange={(e) => setImportMarkdown(e.target.value)}
              placeholder={`---\nname: my-hermes-skill\ndescription: Briefly describe what this skill teaches the model.\nauthor: your-handle\n---\n\n# My Hermes Skill\n\n1. Step-by-step workflow instructions...`}
              className="w-full rounded-xl border border-zinc-300 bg-white p-3.5 font-mono text-xs leading-relaxed text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />

            {importError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {importError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTab('browse')}
                className="rounded-xl px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Import &amp; Install Skill</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
