import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { Button } from '../../components/common/Button';
import { Avatar } from '../../components/common/Avatar';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { chatService, ChatMessage } from '../../services/chatService';
import { formatMessageTimestamp } from '../../utils/chatDate';
import { Send, ArrowLeft, MessageSquare, Lock } from 'lucide-react';

interface Props {
  chatId: string;
  chatTitle: string;
  peerPhotoURL?: string | null;
  caseTitle?: string | null;
  threadType?: 'direct' | 'proposal' | 'case';
  threadStatus?: 'negotiating' | 'active' | 'archived';
  onBack?: () => void;
}

export const ChatRoomView: React.FC<Props> = ({
  chatId,
  chatTitle,
  peerPhotoURL,
  caseTitle,
  threadType,
  threadStatus,
  onBack,
}) => {
  const { user } = useAuthStore();
  const { addToast } = useUiStore();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chatId || !user?.id) return;
    setIsLoading(true);
    setLoadError(false);

    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const timer = setTimeout(() => {
      if (isMounted) {
        setIsLoading(false);
        setLoadError(true);
      }
    }, 10000);

    const init = async () => {
      // Ensure parent chat document exists to satisfy Firestore security rules
      await chatService.ensureChatThread(chatId, user.id);

      // Mark as read
      await chatService.markChatAsRead(chatId, user.id);

      // Listen to messages in realtime
      if (isMounted) {
        unsubscribe = chatService.listenToMessages(
          chatId,
          (msgs: ChatMessage[]) => {
            if (isMounted) {
              clearTimeout(timer);
              setMessages(msgs);
              setIsLoading(false);
              setLoadError(false);
            }
          },
          () => {
            if (isMounted) {
              clearTimeout(timer);
              setIsLoading(false);
              setLoadError(true);
            }
          },
          75
        );
      }
    };

    init().catch(() => {
      if (isMounted) {
        clearTimeout(timer);
        setIsLoading(false);
        setLoadError(true);
        addToast('Conversation unavailable. Check your connection and reopen this chat.', 'error');
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(timer);
      if (unsubscribe) unsubscribe();
    };
  }, [chatId, user?.id, retryToken]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !user || isSending) return;

    const messageText = text.trim();
    setText('');
    setIsSending(true);

    try {
      await chatService.sendMessage(chatId, user.id, messageText);
    } catch (err: any) {
      addToast(err.message || 'Failed to send message', 'error');
      setText(messageText);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-white overflow-hidden">
      {/* Chat Room Header */}
      <div className="h-16 px-4 sm:px-6 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden text-slate-500 hover:text-slate-800 p-1.5 -ml-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Back to threads"
            >
              <ArrowLeft size={20} />
            </button>
          )}

          <Avatar name={chatTitle} imageUrl={peerPhotoURL} size="sm" />

          <div className="min-w-0">
            <h2 className="font-bold text-sm sm:text-base text-slate-900 truncate">
              {chatTitle}
            </h2>
            <p className="truncate text-[11px] text-slate-500">
              {threadType === 'proposal'
                ? `${caseTitle || 'Case proposal'} · Pre-hire clarification`
                : caseTitle || 'Direct consultation'}
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1 bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg text-xs font-semibold">
          <Lock size={13} className="text-[#1A365D]" />
          <span>Private conversation</span>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-3 bg-slate-50/70">
        {threadType === 'proposal' && threadStatus === 'negotiating' && (
          <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
            This conversation is for proposal clarification. Messaging does not accept or hire the advocate.
          </div>
        )}
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <LoadingSpinner size="md" label="Loading messages..." />
          </div>
        ) : loadError ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <h4 className="font-semibold text-slate-900 text-sm">Couldn’t load messages</h4>
            <p className="mt-1 text-xs text-slate-500">Check your connection and try again.</p>
            <button
              type="button"
              onClick={() => setRetryToken((token) => token + 1)}
              className="mt-3 rounded-lg bg-[#1A365D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#243f66] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2"
            >
              Retry
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <MessageSquare size={22} />
            </div>
            <h4 className="font-semibold text-slate-900 text-sm mb-1">Start the conversation</h4>
            <p className="text-xs text-slate-500">Send a message to begin.</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.senderId === user?.id;

            return (
              <div
                key={msg.id}
                className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-2xs text-sm leading-relaxed ${
                    isSelf
                      ? 'bg-[#1A365D] text-white rounded-br-xs'
                      : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-xs'
                  }`}
                >
                  <p className="break-words whitespace-pre-wrap">{msg.text}</p>
                  <div
                    className={`text-[10px] text-right mt-1 font-medium ${
                      isSelf ? 'text-blue-200/80' : 'text-slate-400'
                    }`}
                  >
                    {formatMessageTimestamp(msg.createdAt)}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Message Input Form */}
      {threadStatus === 'archived' ? (
        <div className="border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500">
          This proposal conversation is read-only.
        </div>
      ) : (
        <form
          onSubmit={handleSend}
          className="p-3 sm:p-4 bg-white border-t border-slate-200 flex items-center gap-2 sm:gap-3 shrink-0"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Write a message"
            placeholder="Write a message..."
            maxLength={5000}
            className="flex-1 py-2.5 px-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#1A365D] focus:ring-2 focus:ring-[#1A365D]/15 text-sm outline-none transition-all"
          />

          <Button
            type="submit"
            variant="primary"
            disabled={!text.trim() || isSending}
            loading={isSending}
            icon={<Send size={15} />}
            className="shrink-0"
          >
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      )}
    </div>
  );
};
