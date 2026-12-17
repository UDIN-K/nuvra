import React, { useMemo, useRef, useState } from 'react';
import {
  Blocks,
  BookOpen,
  Download,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  Pencil,
  Pin,
  Search,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Conversation } from '../types/chat';
import { groupConversationsByDate } from '../utils/chatStorage';
import { NuvraMark } from './NuvraMark';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string;
  isOpen: boolean;
  isMobileOpen: boolean;
  theme: 'light' | 'dark';
  installedSkillCount: number;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onOpenPromptLibrary: () => void;
  onOpenSkillLibrary: () => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onToggleTheme: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<{ ok: boolean; message: string }>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  isOpen,
  isMobileOpen,
  theme,
  installedSkillCount,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onRenameConversation,
  onTogglePinConversation,
  onOpenPromptLibrary,
  onOpenSkillLibrary,
  onToggleCollapse,
  onCloseMobile,
  onToggleTheme,
  onExportBackup,
  onImportBackup,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const backupInputRef = useRef<HTMLInputElement>(null);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const nonEmpty = conversations.filter(
      (c) => c.messages.length > 0 || c.id === activeConversationId
    );
    if (!q) return nonEmpty;
    return nonEmpty.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, activeConversationId, searchQuery]);

  const pinnedChats = useMemo(
    () =>
      filteredConversations
        .filter((c) => c.pinned)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [filteredConversations]
  );

  const groups = useMemo(
    () => groupConversationsByDate(filteredConversations.filter((c) => !c.pinned)),
    [filteredConversations]
  );

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  const renderChatRow = (conv: Conversation) => {
    const isActive = conv.id === activeConversationId;
    const isEditing = editingId === conv.id;

    if (isEditing) {
      return (
        <li key={conv.id} className="px-1 py-0.5">
          <input
            type="text"
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => commitRename(conv.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename(conv.id);
              if (e.key === 'Escape') setEditingId(null);
            }}
            aria-label={`Rename '${conv.title}'`}
            className="w-full rounded-lg border border-emerald-600 bg-white px-2.5 py-1.5 text-[13px] text-zinc-900 focus:outline-none dark:bg-zinc-900 dark:text-zinc-100"
          />
        </li>
      );
    }

    return (
      <li key={conv.id} className="group relative flex items-center">
        <button
          type="button"
          onClick={() => {
            onSelectConversation(conv.id);
            onCloseMobile();
          }}
          className={`flex min-h-[38px] md:min-h-0 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 pr-24 text-left text-[12.5px] md:text-[13px] leading-snug transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 md:pr-2.5 md:group-hover:pr-20 md:group-focus-within:pr-20 ${
            isActive
              ? 'bg-white font-medium text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-zinc-200/80 dark:bg-white/[0.08] dark:text-white dark:shadow-none dark:ring-white/[0.07]'
              : 'text-zinc-700 hover:bg-zinc-200/55 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/[0.045] dark:hover:text-white'
          }`}
        >
          {conv.pinned && (
            <Pin className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="truncate">{conv.title}</span>
        </button>

        <div
          className={`absolute right-1 flex items-center gap-0.5 rounded-r-lg pl-3 opacity-90 transition-opacity duration-150 focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100 ${
            isActive
              ? 'bg-gradient-to-l from-white via-white/95 to-transparent dark:from-[#212327] dark:via-[#212327]/95'
              : 'bg-gradient-to-l from-[#E8E9EC] via-[#E8E9EC]/95 to-transparent dark:from-[#1B1D21] dark:via-[#1B1D21]/95'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePinConversation(conv.id);
            }}
            aria-label={`${conv.pinned ? 'Unpin' : 'Pin'} '${conv.title}'`}
            title={conv.pinned ? 'Unpin' : 'Pin'}
            className="inline-flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-lg md:rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Pin className="h-3.5 w-3.5 md:h-3 md:w-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDraftTitle(conv.title);
              setEditingId(conv.id);
            }}
            aria-label={`Rename '${conv.title}'`}
            title="Rename"
            className="inline-flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-lg md:rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5 md:h-3 md:w-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteConversation(conv.id);
            }}
            aria-label={`Delete '${conv.title}'`}
            title="Delete"
            className="inline-flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-lg md:rounded-md text-zinc-500 transition-colors hover:bg-red-100/80 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-500/15 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" />
          </button>
        </div>
      </li>
    );
  };

  const sidebarBody = (
    <div className="flex h-full w-[min(86vw,296px)] md:w-[264px] flex-col border-r border-zinc-200/80 bg-[#F2F3F5] text-zinc-900 dark:border-white/[0.07] dark:bg-[#141619] dark:text-zinc-100">
      {/* Brand + Collapse (aligned to exact header height) */}
      <div className="flex h-12 md:h-14 shrink-0 items-center justify-between px-3.5">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <NuvraMark size="sm" />
          <span className="font-serif text-[16px] md:text-[17px] font-medium tracking-tight text-zinc-950 dark:text-zinc-50">
            Nuvra
          </span>
        </div>
        <button
          type="button"
          onClick={isMobileOpen ? onCloseMobile : onToggleCollapse}
          aria-label={isMobileOpen ? 'Close navigation menu' : 'Collapse sidebar'}
          className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-xl md:rounded-lg bg-zinc-200/60 md:bg-transparent text-zinc-600 transition-[background-color,color,transform] hover:bg-zinc-200/80 hover:text-zinc-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-white/[0.06] dark:md:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {isMobileOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Primary Actions + Search */}
      <div className="space-y-2 px-3 pb-2.5 md:space-y-2.5 md:pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex h-10 md:h-9 w-full items-center gap-2.5 rounded-xl border border-zinc-200/90 bg-white px-3 text-[12.5px] md:text-[13px] font-medium text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,transform] duration-150 hover:border-zinc-300 hover:bg-zinc-50/90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-100 dark:shadow-none dark:hover:border-white/[0.14] dark:hover:bg-white/[0.08] whitespace-nowrap"
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>New chat</span>
        </button>

        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onOpenPromptLibrary();
              onCloseMobile();
            }}
            title="Pilih contoh perintah siap pakai untuk menulis, belajar, atau coding"
            className="flex min-h-[38px] md:min-h-0 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] md:text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-200/55 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-white/[0.045] dark:hover:text-white whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
            <span>Template Prompt</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSkillLibrary();
              onCloseMobile();
            }}
            title="Tambah keahlian khusus (Skills) agar AI lebih ahli di bidang tertentu"
            className="flex min-h-[38px] md:min-h-0 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] md:text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-200/55 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-white/[0.045] dark:hover:text-white whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5">
              <Blocks className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
              <span>Keahlian (Skills)</span>
            </span>
            <span className="font-mono text-[11px] font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
              {installedSkillCount}
            </span>
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="h-9 md:h-8 w-full rounded-lg border border-zinc-200/75 bg-white/65 pl-8 pr-2.5 text-[13px] md:text-xs text-zinc-900 placeholder:text-zinc-400 transition-[background-color,border-color,box-shadow] focus:border-zinc-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-white/[0.14] dark:focus:bg-white/[0.05]"
          />
        </div>
      </div>

      {/* Conversation History */}
      <nav
        aria-label="Conversation history"
        className="flex-1 overflow-y-auto px-2.5 py-1"
      >
        {pinnedChats.length === 0 && groups.length === 0 ? (
          <p className="px-2 py-4 text-xs text-zinc-500 dark:text-zinc-400">
            {searchQuery.trim()
              ? 'No matching chats found.'
              : 'Your conversations will appear here.'}
          </p>
        ) : (
          <div className="space-y-4">
            {pinnedChats.length > 0 && (
              <div>
                <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Pinned
                </div>
                <ul className="space-y-0.5">{pinnedChats.map(renderChatRow)}</ul>
              </div>
            )}

            {groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {group.label}
                </div>
                <ul className="space-y-0.5">{group.items.map(renderChatRow)}</ul>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom Utilities */}
      <div className="border-t border-zinc-200/80 px-2.5 py-2 space-y-1 dark:border-white/[0.07]">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="flex min-h-[36px] md:min-h-0 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/55 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-white/[0.045] dark:hover:text-white"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            )}
            <span>Appearance</span>
          </span>
          <span className="text-[11px] font-normal capitalize text-zinc-500 dark:text-zinc-400">
            {theme}
          </span>
        </button>

        <div className="flex items-center gap-1">
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                void onImportBackup(file);
              }
            }}
          />
          <button
            type="button"
            onClick={onExportBackup}
            aria-label="Export workspace backup as JSON"
            title="Export workspace JSON"
            className="inline-flex min-h-[36px] md:min-h-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-200/55 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-white/[0.045] dark:hover:text-zinc-100 whitespace-nowrap"
          >
            <Download className="h-3 w-3 shrink-0" />
            <span>Export JSON</span>
          </button>
          <span
            aria-hidden="true"
            className="h-3.5 w-px shrink-0 bg-zinc-200 dark:bg-white/[0.08]"
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            aria-label="Import workspace backup JSON"
            title="Import & merge workspace JSON"
            className="inline-flex min-h-[36px] md:min-h-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-200/55 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-white/[0.045] dark:hover:text-zinc-100 whitespace-nowrap"
          >
            <Upload className="h-3 w-3 shrink-0" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 overflow-hidden transition-[width] duration-200 ${
          isOpen ? 'w-[264px]' : 'w-0'
        }`}
      >
        {isOpen && sidebarBody}
      </aside>

      {isMobileOpen && (
        <div className="fixed inset-0 z-40 flex h-dvh md:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={onCloseMobile}
            className="nuvra-backdrop-in fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />
          <div className="nuvra-drawer-in relative z-50 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
