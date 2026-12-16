import React, { useMemo, useRef, useState } from 'react';
import {
  Blocks,
  BookOpen,
  Download,
  LogIn,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  Pencil,
  Pin,
  Search,
  Server,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getUserInitials } from '../services/cpanelSyncClient';
import type {
  AppwriteConfig,
  AuthSession,
  Conversation,
  CpanelSyncConfig,
  SyncStateStatus,
} from '../types/chat';
import { groupConversationsByDate } from '../utils/chatStorage';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string;
  isOpen: boolean;
  isMobileOpen: boolean;
  theme: 'light' | 'dark';
  appwriteConfig: AppwriteConfig;
  installedSkillCount: number;
  authSession: AuthSession | null;
  syncConfig: CpanelSyncConfig;
  syncStatus: SyncStateStatus;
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
  onOpenAppwriteSettings: () => void;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<{ ok: boolean; message: string }>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  isOpen,
  isMobileOpen,
  theme,
  appwriteConfig,
  installedSkillCount,
  authSession,
  syncConfig,
  syncStatus,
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
  onOpenAppwriteSettings,
  onOpenAuth,
  onOpenAccount,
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

  const connectionLabel =
    appwriteConfig.mode === 'function-url'
      ? 'Function URL'
      : appwriteConfig.mode === 'appwrite-sdk'
      ? 'Execution API'
      : 'Preview';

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
          className={`flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 pr-16 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
            isActive
              ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-white'
              : 'text-zinc-700 hover:bg-zinc-200/50 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/60 dark:hover:text-white'
          }`}
        >
          {conv.pinned && (
            <Pin className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span className="truncate">{conv.title}</span>
        </button>

        <div className="absolute right-1 flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePinConversation(conv.id);
            }}
            aria-label={`${conv.pinned ? 'Unpin' : 'Pin'} '${conv.title}'`}
            title={conv.pinned ? 'Unpin' : 'Pin'}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-300/70 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-white"
          >
            <Pin className="h-3 w-3" />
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
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-300/70 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-white"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteConversation(conv.id);
            }}
            aria-label={`Delete '${conv.title}'`}
            title="Delete"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-300/70 hover:text-red-600 dark:hover:bg-zinc-700 dark:hover:text-red-400"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </li>
    );
  };

  const sidebarBody = (
    <div className="flex h-full w-[264px] flex-col border-r border-zinc-200 bg-[#F3F4F6] text-zinc-900 dark:border-zinc-800 dark:bg-[#17191C] dark:text-zinc-100">
      {/* Brand + Collapse */}
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <span className="font-serif text-lg font-medium tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0">
          Nuvra
        </span>
        <button
          type="button"
          onClick={isMobileOpen ? onCloseMobile : onToggleCollapse}
          aria-label={isMobileOpen ? 'Close navigation menu' : 'Collapse sidebar'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {isMobileOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Primary Actions + Search */}
      <div className="space-y-2 px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
        >
          <MessageSquarePlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>New chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenPromptLibrary();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white whitespace-nowrap"
        >
          <BookOpen className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
          <span>Prompt library</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSkillLibrary();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white whitespace-nowrap"
        >
          <span className="flex items-center gap-2.5">
            <Blocks className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <span>Skill library</span>
          </span>
          <span className="font-mono text-[11px] font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
            {installedSkillCount}
          </span>
        </button>

        <div className="relative pt-0.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
            className="w-full rounded-lg border border-transparent bg-zinc-200/60 py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-300 focus:bg-white focus:outline-none dark:bg-zinc-800/70 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-700 dark:focus:bg-zinc-900"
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

      {/* Bottom Settings & Theme */}
      <div className="border-t border-zinc-200 p-3 space-y-1.5 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            onOpenAppwriteSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
            <Server className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">Appwrite</span>
          </span>
          <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
            {connectionLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
            )}
            <span>Appearance</span>
          </span>
          <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400 capitalize">
            {theme}
          </span>
        </button>

        <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
          <span className="truncate text-zinc-600 dark:text-zinc-400">Backup JSON</span>
          <div className="flex items-center gap-1 shrink-0">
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
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-normal text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Download className="h-3 w-3" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              aria-label="Import workspace backup JSON"
              title="Import & merge workspace JSON"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-normal text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <Upload className="h-3 w-3" />
              <span>Import</span>
            </button>
          </div>
        </div>

        <div className="pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80">
          {authSession ? (
            <button
              type="button"
              onClick={() => {
                onOpenAccount();
                onCloseMobile();
              }}
              aria-label={`Open account settings for ${authSession.user.name}`}
              className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-zinc-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:hover:bg-zinc-800"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold text-white"
                  style={{ backgroundColor: authSession.user.avatarColor }}
                  aria-hidden="true"
                >
                  {getUserInitials(authSession.user.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    {authSession.user.name}
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {syncStatus === 'syncing'
                      ? 'Syncing…'
                      : syncStatus === 'error'
                      ? 'Sync error'
                      : syncConfig.mode === 'cpanel-api'
                      ? 'cPanel synced'
                      : 'Local account'}
                  </span>
                </span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onCloseMobile();
              }}
              className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <span className="flex items-center gap-2 whitespace-nowrap">
                <LogIn className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Sign in</span>
              </span>
              <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                Guest
              </span>
            </button>
          )}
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
        <div className="fixed inset-0 z-40 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
          />
          <div className="relative z-50 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
