import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lightbulb,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import type { ArtifactItem } from '../types/chat';
import { parseFlashcardsContent, type FlashcardItem } from '../utils/flashcards';

interface FlashcardDeckPreviewProps {
  artifact: ArtifactItem;
  mode: 'inline' | 'panel';
  renderMarkdown: (md: string) => React.ReactNode;
}

type CardStatus = 'unseen' | 'learning' | 'mastered';

export const FlashcardDeckPreview: React.FC<FlashcardDeckPreviewProps> = ({
  artifact,
  mode,
  renderMarkdown,
}) => {
  const deck = useMemo(
    () => parseFlashcardsContent(artifact.content, artifact.title || 'Study Flashcards'),
    [artifact.content, artifact.title]
  );

  const [orderIds, setOrderIds] = useState<string[]>(() => deck.cards.map((c) => c.id));
  const [filterMode, setFilterMode] = useState<'all' | 'review'>('all');
  const [statusById, setStatusById] = useState<Record<string, CardStatus>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  // Sync card list cleanly as streaming completes or artifact changes
  useEffect(() => {
    const incomingIds = deck.cards.map((c) => c.id);
    setOrderIds((prev) => {
      const existing = prev.filter((id) => incomingIds.includes(id));
      const added = incomingIds.filter((id) => !existing.includes(id));
      if (existing.length === prev.length && added.length === 0) return prev;
      return [...existing, ...added];
    });
  }, [deck.cards]);

  // Reset full study session only when switching to a different artifact ID
  useEffect(() => {
    setOrderIds(deck.cards.map((c) => c.id));
    setFilterMode('all');
    setStatusById({});
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setShowSummary(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artifact.id]);

  const orderedCards = useMemo(() => {
    const byId = new Map(deck.cards.map((c) => [c.id, c]));
    const resolved: FlashcardItem[] = [];
    for (const id of orderIds) {
      const found = byId.get(id);
      if (found) resolved.push(found);
    }
    for (const card of deck.cards) {
      if (!orderIds.includes(card.id)) resolved.push(card);
    }
    return resolved;
  }, [deck.cards, orderIds]);

  const reviewCount = useMemo(
    () => orderedCards.filter((c) => statusById[c.id] === 'learning').length,
    [orderedCards, statusById]
  );

  const masteredCount = useMemo(
    () => orderedCards.filter((c) => statusById[c.id] === 'mastered').length,
    [orderedCards, statusById]
  );

  const visibleCards = useMemo(() => {
    if (filterMode === 'review') {
      return orderedCards.filter((c) => statusById[c.id] === 'learning');
    }
    return orderedCards;
  }, [filterMode, orderedCards, statusById]);

  const safeIndex =
    visibleCards.length === 0 ? 0 : Math.min(Math.max(currentIndex, 0), visibleCards.length - 1);
  const currentCard = visibleCards[safeIndex];
  const currentStatus: CardStatus = currentCard ? statusById[currentCard.id] || 'unseen' : 'unseen';

  const progressPct =
    orderedCards.length > 0 ? Math.round((masteredCount / orderedCards.length) * 100) : 0;

  const goToIndex = useCallback(
    (next: number) => {
      if (visibleCards.length === 0) return;
      const clamped = Math.min(Math.max(next, 0), visibleCards.length - 1);
      setCurrentIndex(clamped);
      setIsFlipped(false);
      setShowHint(false);
      setShowSummary(false);
    },
    [visibleCards.length]
  );

  const handleMark = useCallback(
    (nextStatus: 'learning' | 'mastered') => {
      if (!currentCard) return;
      setStatusById((prev) => ({
        ...prev,
        [currentCard.id]: nextStatus,
      }));
      if (safeIndex < visibleCards.length - 1) {
        setCurrentIndex(safeIndex + 1);
        setIsFlipped(false);
        setShowHint(false);
      } else {
        setShowSummary(true);
      }
    },
    [currentCard, safeIndex, visibleCards.length]
  );

  const handleShuffle = useCallback(() => {
    const next = [...orderedCards.map((c) => c.id)];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setOrderIds(next);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setShowSummary(false);
  }, [orderedCards]);

  const handleReset = useCallback(() => {
    setOrderIds(deck.cards.map((c) => c.id));
    setFilterMode('all');
    setStatusById({});
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setShowSummary(false);
  }, [deck.cards]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(safeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(safeIndex - 1);
      } else if (e.key === '1') {
        e.preventDefault();
        handleMark('learning');
      } else if (e.key === '2') {
        e.preventDefault();
        handleMark('mastered');
      }
    },
    [goToIndex, handleMark, safeIndex]
  );

  if (deck.cards.length === 0) {
    return (
      <div
        className={
          mode === 'inline'
            ? 'bg-zinc-50/70 p-6 text-center text-xs text-zinc-500 dark:bg-[#111315] dark:text-zinc-400'
            : 'flex flex-1 items-center justify-center bg-zinc-50/70 p-8 text-center text-sm text-zinc-500 dark:bg-[#111315] dark:text-zinc-400'
        }
      >
        {artifact.isComplete === false
          ? 'Building flashcard deck…'
          : 'No flashcards detected yet. Use JSON cards ({ front, back }) or Q: / A: format.'}
      </div>
    );
  }

  const isInline = mode === 'inline';

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Flashcard deck: ${deck.title}`}
      className={`outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${
        isInline
          ? 'bg-zinc-50/75 p-3.5 sm:p-4 dark:bg-[#111315]'
          : 'flex min-h-0 flex-1 flex-col overflow-y-auto bg-zinc-50/75 p-4 sm:p-6 dark:bg-[#111315]'
      }`}
    >
      <div className={isInline ? 'mx-auto max-w-2xl space-y-3' : 'mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center space-y-4'}>
        {/* Top Deck Status + Controls (unboxed typographic telemetry, no pill clutter) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
              {visibleCards.length > 0 ? `${safeIndex + 1} / ${visibleCards.length}` : '0 / 0'}
            </span>
            {deck.topic && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                  {deck.topic}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {masteredCount} hafal ({progressPct}%)
            </span>
            {reviewCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-amber-700 dark:text-amber-400">
                  {reviewCount} diulang
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setCurrentIndex(0);
                  setIsFlipped(false);
                  setShowHint(false);
                  setShowSummary(false);
                }}
                title="Tampilkan semua kartu dalam deck"
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                Semua ({orderedCards.length})
              </button>
              <button
                type="button"
                disabled={reviewCount === 0}
                onClick={() => {
                  setFilterMode('review');
                  setCurrentIndex(0);
                  setIsFlipped(false);
                  setShowHint(false);
                  setShowSummary(false);
                }}
                title="Fokus latih ulang kartu yang ditandai belum hafal"
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] disabled:opacity-45 whitespace-nowrap ${
                  filterMode === 'review'
                    ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                Ulang ({reviewCount})
              </button>
            </div>

            <button
              type="button"
              onClick={handleShuffle}
              title="Acak urutan kartu untuk menguji ingatan"
              aria-label="Acak urutan kartu"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 transition-[background-color,transform] duration-150 hover:bg-zinc-100 active:scale-[0.97] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              <Shuffle className="h-3 w-3" />
              <span className="hidden sm:inline">Acak</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="Ulangi sesi belajar dari awal"
              aria-label="Ulangi sesi belajar"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 transition-[background-color,transform] duration-150 hover:bg-zinc-100 active:scale-[0.97] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        {/* Mastery Progress Bar */}
        <div
          aria-label={`Progress hafalan: ${progressPct}%`}
          className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-zinc-800"
        >
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width] duration-300 ease-out dark:bg-emerald-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Main Card / Completion View */}
        {showSummary ? (
          <div
            className={`nuvra-pop-in flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-xs dark:border-zinc-800 dark:bg-[#17191D] ${
              isInline ? 'min-h-[220px]' : 'min-h-[290px]'
            }`}
          >
            <CheckCircle2 className="mb-2.5 h-8 w-8 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {reviewCount === 0 ? 'Semua kartu sudah hafal!' : 'Satu putaran selesai'}
            </h3>
            <p className="mt-1 text-xs text-zinc-600 tabular-nums dark:text-zinc-400">
              {masteredCount} dari {orderedCards.length} kartu dikuasai
              {reviewCount > 0 ? ` · ${reviewCount} perlu diulang` : ''}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {reviewCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode('review');
                    setCurrentIndex(0);
                    setIsFlipped(false);
                    setShowHint(false);
                    setShowSummary(false);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-amber-700 active:scale-[0.97] dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Latih ulang {reviewCount} kartu</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 transition-[background-color,transform] duration-150 hover:bg-zinc-50 active:scale-[0.97] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 whitespace-nowrap"
              >
                <span>Ulangi dari awal</span>
              </button>
            </div>
          </div>
        ) : currentCard ? (
          <>
            <div
              role="button"
              tabIndex={0}
              aria-pressed={isFlipped}
              aria-label={
                isFlipped
                  ? `Answer side for card ${safeIndex + 1}. Click to show question.`
                  : `Question side for card ${safeIndex + 1}. Click to reveal answer.`
              }
              onClick={() => setIsFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsFlipped((f) => !f);
                }
              }}
              className={`group relative flex w-full cursor-pointer flex-col justify-between rounded-2xl border p-4 sm:p-6 text-left transition-[transform,border-color,background-color,box-shadow] duration-200 active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                isFlipped
                  ? 'border-emerald-500/40 bg-emerald-50/35 shadow-sm dark:border-emerald-500/35 dark:bg-emerald-950/20'
                  : 'border-zinc-200/90 bg-white shadow-xs hover:border-zinc-300 dark:border-white/[0.09] dark:bg-[#171A1F] dark:hover:border-white/[0.16]'
              } ${isInline ? 'min-h-[180px] sm:min-h-[215px]' : 'min-h-[240px] sm:min-h-[290px]'}`}
            >
              {/* Card Top Meta */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`font-semibold uppercase tracking-wider ${
                      isFlipped
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {isFlipped ? 'Jawaban' : 'Pertanyaan'}
                  </span>
                  {currentCard.tag && (
                    <>
                      <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                        ·
                      </span>
                      <span className="truncate font-medium text-zinc-500 dark:text-zinc-400">
                        {currentCard.tag}
                      </span>
                    </>
                  )}
                </div>

                {currentStatus !== 'unseen' && (
                  <span
                    className={`nuvra-pop-in inline-flex items-center gap-1 font-medium ${
                      currentStatus === 'mastered'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {currentStatus === 'mastered' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sudah hafal</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Masih dipelajari</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              {/* Card Main Text */}
              <div
                key={`${currentCard.id}-${isFlipped ? 'back' : 'front'}`}
                className="nuvra-pop-in my-auto py-4 text-center"
              >
                <div
                  className={`mx-auto max-w-xl [overflow-wrap:anywhere] [&>div]:space-y-2 ${
                    isFlipped
                      ? 'text-[13px] sm:text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-100'
                      : 'text-[15px] sm:text-lg font-medium leading-snug text-zinc-950 dark:text-zinc-50'
                  }`}
                >
                  {renderMarkdown(isFlipped ? currentCard.back : currentCard.front)}
                </div>

                {!isFlipped && currentCard.hint && showHint && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="nuvra-pop-in mx-auto mt-3.5 max-w-md rounded-xl border border-amber-200/80 bg-amber-50/75 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    <span className="font-semibold">Petunjuk: </span>
                    {currentCard.hint}
                  </div>
                )}
              </div>

              {/* Card Bottom Prompt & Hint Toggle */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                {!isFlipped && currentCard.hint ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowHint((h) => !h);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-amber-700 transition-[background-color,transform] duration-150 hover:bg-amber-50 active:scale-[0.97] dark:text-amber-300 dark:hover:bg-amber-950/40"
                  >
                    <Lightbulb className="h-3 w-3" />
                    <span>{showHint ? 'Sembunyikan petunjuk' : 'Tampilkan petunjuk'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <span className="inline-flex items-center gap-1 font-medium text-zinc-500 transition-colors group-hover:text-zinc-800 dark:text-zinc-400 dark:group-hover:text-zinc-200">
                  {isFlipped ? (
                    <>
                      <EyeOff className="h-3 w-3" />
                      <span>Klik kartu untuk lihat pertanyaan</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      <span>Klik kartu atau tekan Spasi untuk balik</span>
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Study Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => goToIndex(safeIndex - 1)}
                aria-label="Kartu sebelumnya"
                title="Kartu sebelumnya (Panah Kiri)"
                className="inline-flex h-8 sm:h-9 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 sm:px-2.5 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-[background-color,transform] duration-150 hover:bg-zinc-50 active:scale-[0.97] disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sebelumnya</span>
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => handleMark('learning')}
                  title="Tandai masih dipelajari (Shortcut: tombol 1)"
                  className={`inline-flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-xl border px-2.5 sm:px-3 text-[11.5px] sm:text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap ${
                    currentStatus === 'learning'
                      ? 'border-amber-500 bg-amber-600 text-white dark:border-amber-400 dark:bg-amber-500 dark:text-zinc-950'
                      : 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/80 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/55'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Masih dipelajari</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleMark('mastered')}
                  title="Tandai sudah hafal (Shortcut: tombol 2)"
                  className={`inline-flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-xl border px-2.5 sm:px-3 text-[11.5px] sm:text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap ${
                    currentStatus === 'mastered'
                      ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950'
                      : 'border-emerald-200 bg-emerald-50/75 text-emerald-800 hover:bg-emerald-100/80 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/60'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Sudah hafal</span>
                </button>
              </div>

              <button
                type="button"
                disabled={safeIndex >= visibleCards.length - 1}
                onClick={() => goToIndex(safeIndex + 1)}
                aria-label="Kartu berikutnya"
                title="Kartu berikutnya (Panah Kanan)"
                className="inline-flex h-8 sm:h-9 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 sm:px-2.5 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-[background-color,transform] duration-150 hover:bg-zinc-50 active:scale-[0.97] disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <span className="hidden sm:inline">Lanjut</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="hidden sm:block text-center text-[11px] text-zinc-400 dark:text-zinc-500">
              Pintasan keyboard: Spasi balik · ← → geser · 1 masih dipelajari · 2 sudah hafal
            </p>
          </>
        ) : (
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#17191D] dark:text-zinc-400">
            No cards in this filter.
          </div>
        )}
      </div>
    </div>
  );
};
