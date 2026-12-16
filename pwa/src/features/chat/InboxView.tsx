import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { Avatar } from '../../components/common/Avatar';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ChatRoomView } from './ChatRoomView';
import { chatService, ChatThread } from '../../services/chatService';
import { getPublicProfiles } from '../../services/publicProfileService';
import { formatInboxTimestamp } from '../../utils/chatDate';
import {
  MessageSquare,
  ShieldCheck,
  Search,
} from 'lucide-react';

type ThreadFilter = 'all' | 'unread' | 'active';

interface ConversationDetails {
  peerName: string;
  peerPhotoURL: string | null;
  caseTitle: string | null;
  caseStatus: string | null;
}

interface Props {
  initialChatId?: string | null;
  initialChatTitle?: string | null;
}

export const InboxView: React.FC<Props> = ({ initialChatId, initialChatTitle }) => {
  const { user } = useAuthStore();
  const { activeChatId, activeChatTitle: storedChatTitle, openChat, closeChat } = useUiStore();
  const requestedChatId = initialChatId || activeChatId;
  const requestedChatTitle = initialChatTitle || storedChatTitle;
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [threadFilter, setThreadFilter] = useState<ThreadFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [conversationDetails, setConversationDetails] = useState<Record<string, ConversationDetails>>({});
  const detailsCache = useRef(new Map<string, Promise<ConversationDetails>>());
  const [selectedChat, setSelectedChat] = useState<{ id: string; title: string } | null>(
    requestedChatId ? { id: requestedChatId, title: requestedChatTitle || 'Active Chat' } : null
  );

  useEffect(() => {
    if (requestedChatId) {
      setSelectedChat({ id: requestedChatId, title: requestedChatTitle || 'Active Chat' });
    }
  }, [requestedChatId, requestedChatTitle]);

  useEffect(() => {
    detailsCache.current.clear();
    setConversationDetails({});
  }, [user?.id, retryToken]);

  useEffect(() => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(false);
    let active = true;

    const unsubscribe = chatService.subscribeToInboxChats(
      user.id,
      (chatThreads: ChatThread[]) => {
        if (!active) return;
        setThreads(chatThreads);
        setIsLoading(false);
        setLoadError(false);

        const participantIds = chatThreads
          .map((thread) => thread.participants?.find((id) => id !== user.id))
          .filter((id): id is string => Boolean(id));

        void getPublicProfiles(participantIds)
          .catch(() => undefined)
          .then(() => Promise.all(chatThreads.map(async (thread) => {
          const cached = detailsCache.current.get(thread.id);
          if (cached) return [thread.id, await cached] as const;

          const isDirect = thread.id.startsWith('direct-');
          const otherParticipantId = thread.participants?.find((id) => id !== user.id);
          const caseId = thread.caseId || (!isDirect ? thread.id : undefined);
          const detailsPromise = Promise.all([
            otherParticipantId ? chatService.getUserProfile(otherParticipantId) : Promise.resolve(null),
            caseId ? chatService.getCaseDetails(caseId) : Promise.resolve(null),
          ]).then(([profile, legalCase]) => ({
            peerName: profile?.displayName || (user.role === 'lawyer' ? 'Client' : 'Lawyer'),
            peerPhotoURL: profile?.photoURL || null,
            caseTitle: legalCase?.title || (caseId ? `Case #${caseId.slice(0, 6)}` : null),
            caseStatus: legalCase?.status || null,
          })).catch((error) => {
            console.warn('[InboxView] Could not load conversation details:', error);
            return {
              peerName: user.role === 'lawyer' ? 'Client' : 'Lawyer',
              peerPhotoURL: null,
              caseTitle: caseId ? `Case #${caseId.slice(0, 6)}` : null,
              caseStatus: null,
            };
          });
          detailsCache.current.set(thread.id, detailsPromise);
          return [thread.id, await detailsPromise] as const;
        }))).then((entries) => {
          if (active) setConversationDetails(Object.fromEntries(entries));
        }).catch((error) => {
          console.warn('[InboxView] Could not load conversation details:', error);
        });
      },
      () => {
        if (!active) return;
        setIsLoading(false);
        setLoadError(true);
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.id, retryToken]);

  const getThreadTitle = (thread: ChatThread) => {
    return conversationDetails[thread.id]?.peerName ||
      (thread.id.startsWith('direct-') ? 'Legal consultation' : 'Client conversation');
  };

  const getCaseTitle = (thread: ChatThread) => {
    return conversationDetails[thread.id]?.caseTitle;
  };

  const filteredThreads = threads.filter((t) => {
    const unreadCount = user?.id ? t.unreadCount?.[user.id] || 0 : 0;
    if (threadFilter === 'unread' && unreadCount === 0) return false;
    if (
      threadFilter === 'active' &&
      ['closed', 'cancelled'].includes(conversationDetails[t.id]?.caseStatus || '')
    ) return false;

    const query = searchFilter.trim().toLowerCase();
    if (!query) return true;
    const searchableText = [
      getThreadTitle(t),
      getCaseTitle(t) || '',
      t.lastMessage || '',
    ].join(' ').toLowerCase();
    return searchableText.includes(query);
  });

  useEffect(() => {
    if (requestedChatId || selectedChat || isLoading || threads.length === 0) return;
    if (!window.matchMedia('(min-width: 768px)').matches) return;

    const latestThread = threads[0];
    const title = getThreadTitle(latestThread);
    setSelectedChat({ id: latestThread.id, title });
    openChat(latestThread.id, title);
  }, [requestedChatId, selectedChat, isLoading, threads, conversationDetails, openChat]);

  const selectedThread = selectedChat
    ? threads.find((thread) => thread.id === selectedChat.id)
    : undefined;
  const activeChatTitle = selectedThread
    ? getThreadTitle(selectedThread)
    : selectedChat?.title || 'Active Chat';
  const activePeerPhotoURL = selectedThread
    ? conversationDetails[selectedThread.id]?.peerPhotoURL
    : null;
  const activeCaseTitle = selectedThread ? getCaseTitle(selectedThread) : null;

  return (
    <div className="flex h-[calc(100dvh-12rem)] min-h-96 max-h-[52rem] w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Left Pane: Conversation Threads list */}
      <div
        className={`w-full shrink-0 flex-col border-r border-slate-200 bg-white md:flex md:w-80 lg:w-96 ${
          selectedChat ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Thread header */}
        <div className="p-4 border-b border-slate-100 flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between">
            <h1 className="font-semibold text-lg text-slate-900">Inbox</h1>
            <div
              className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
              title="Private conversations"
            >
              <ShieldCheck size={16} className="text-emerald-600" />
              <span>Private</span>
            </div>
          </div>

          {/* Quick search inside threads */}
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search conversations..."
              aria-label="Search conversations by person, case, or message"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-[#1A365D] focus:ring-2 focus:ring-[#1A365D]/10 outline-none transition-all"
            />
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Filter conversations">
            {([
              ['all', 'All'],
              ['unread', 'Unread'],
              ['active', 'Active'],
            ] as const).map(([filter, label]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={threadFilter === filter}
                onClick={() => setThreadFilter(filter)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  threadFilter === filter
                    ? 'bg-[#1A365D] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Thread items list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {isLoading ? (
            <div className="flex justify-center items-center h-56">
              <LoadingSpinner size="md" label="Loading conversations..." />
            </div>
          ) : loadError ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <h3 className="font-semibold text-sm text-slate-900">Couldn’t load conversations</h3>
              <p className="mt-1 text-xs text-slate-500">Check your connection and try again.</p>
              <button
                type="button"
                onClick={() => setRetryToken((token) => token + 1)}
                className="mt-3 rounded-lg bg-[#1A365D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#243f66] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2"
              >
                Retry
              </button>
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <MessageSquare size={24} />
              </div>
              <h3 className="font-semibold text-sm text-slate-900">
                {searchFilter
                  ? 'No matching conversations'
                  : threadFilter === 'unread'
                    ? 'No unread conversations'
                    : threadFilter === 'active'
                      ? 'No active conversations'
                      : 'No conversations yet'}
              </h3>
              {(searchFilter || threadFilter !== 'all') && (
                <p className="mt-1 text-xs text-slate-500">Try another search or filter.</p>
              )}
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const unreadCount = user?.id && thread.unreadCount ? thread.unreadCount[user.id] || 0 : 0;
              const isSelected = selectedChat?.id === thread.id;
              const isDirect = thread.id.startsWith('direct-');
              const isProposalChat = thread.type === 'proposal';
              const title = getThreadTitle(thread);
              const caseTitle = getCaseTitle(thread);
              const lastMessage = thread.lastMessage === 'Chat started. You can now discuss the case.'
                ? 'Consultation started'
                : thread.lastMessage || 'No messages yet';
              const photoURL = conversationDetails[thread.id]?.peerPhotoURL;

              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    setSelectedChat({ id: thread.id, title });
                    openChat(thread.id, title);
                  }}
                  className={`flex w-full items-center gap-3.5 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A365D] ${
                    isSelected
                      ? 'bg-blue-50/80 border-l-4 border-l-[#1A365D]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <Avatar name={title} imageUrl={photoURL} size="md" />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-sm text-slate-900 truncate">
                          {title}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded tracking-wide uppercase shrink-0 ${
                            isProposalChat
                              ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                              : isDirect
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isProposalChat ? 'Proposal Q&A' : isDirect ? 'Direct' : 'Case'}
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-400 shrink-0 font-medium">
                        {formatInboxTimestamp(thread.updatedAt)}
                      </span>
                    </div>

                    {caseTitle && (
                      <p className="mb-0.5 truncate text-[11px] font-medium text-slate-500">
                        {caseTitle}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 truncate leading-relaxed">
                        {lastMessage}
                      </p>
                      {unreadCount > 0 && (
                        <span className="bg-[#1A365D] text-white text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 shadow-2xs">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active conversation */}
      <div className={`flex-1 flex flex-col h-full bg-slate-50/50 ${!selectedChat ? 'hidden md:flex' : 'flex'}`}>
        {selectedChat ? (
          <ChatRoomView
            chatId={selectedChat.id}
            chatTitle={activeChatTitle}
            peerPhotoURL={activePeerPhotoURL}
            caseTitle={activeCaseTitle}
            threadType={selectedThread?.type}
            threadStatus={selectedThread?.status}
            onBack={() => {
              setSelectedChat(null);
              closeChat();
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <MessageSquare size={22} />
            </div>
            <h2 className="text-sm font-semibold text-slate-800">Select a conversation</h2>
          </div>
        )}
      </div>
    </div>
  );
};
