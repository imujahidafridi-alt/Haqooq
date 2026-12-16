"use client";

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, MessageSquareOff, User } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CursorPagination } from '@/components/ui/CursorPagination';

export default function SurveillancePage() {
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [chatCursors, setChatCursors] = useState<(string | null)[]>([null]);
  const [messageCursors, setMessageCursors] = useState<(string | null)[]>([null]);
  const chatCursor = chatCursors[chatCursors.length - 1];
  const messageCursor = messageCursors[messageCursors.length - 1];

  const chatQuery = useQuery<{ chats: any[]; nextCursor: string | null }>({
    queryKey: ['message-review', chatCursor, chatSearch],
    queryFn: () => {
      const params = new URLSearchParams();
      if (chatCursor) params.set('cursor', chatCursor);
      if (chatSearch.trim()) params.set('q', chatSearch.trim());
      return apiFetch(`/api/chats?${params.toString()}`);
    },
  });
  const chats = chatQuery.data?.chats || [];
  const activeChat = chats.find((chat) => chat.id === selectedChatId);

  const messageQuery = useQuery<{ messages: any[]; nextCursor: string | null }>({
    queryKey: ['reviewed-messages', selectedChatId, messageCursor],
    queryFn: () => {
      const params = new URLSearchParams();
      if (messageCursor) params.set('cursor', messageCursor);
      return apiFetch(`/api/chats/${selectedChatId}?${params.toString()}`);
    },
    enabled: Boolean(selectedChatId),
  });
  const messages = messageQuery.data?.messages || [];
  const participant = (uid: string) => activeChat?.participantDetails?.find((person: any) => person.uid === uid);

  return (
    <PageShell title="Message review">
      <div className="grid h-[calc(100vh-88px)] min-h-[420px] gap-3 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
        <section className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 ${selectedChatId ? 'hidden lg:flex' : 'flex'}`} aria-label="Conversations">
          <div className="space-y-2 border-b border-slate-800 p-3">
            <h2 className="text-sm font-semibold text-white">Conversations</h2>
            <input aria-label="Search conversations" type="search" value={chatSearch} onChange={(event) => { setChatSearch(event.target.value); setChatCursors([null]); }} placeholder="Search case or conversation ID" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
          </div>
          <div className="min-h-0 flex-1 divide-y divide-slate-800 overflow-y-auto">
            {chatQuery.isLoading ? <p className="p-4 text-sm text-slate-400">Loading conversations…</p> : chatQuery.isError ? <p role="alert" className="p-4 text-sm text-rose-300">Could not load conversations. <button className="underline" onClick={() => void chatQuery.refetch()}>Try again</button></p> : chats.length ? chats.map((chat) => (
              <button key={chat.id} type="button" onClick={() => { setSelectedChatId(chat.id); setMessageCursors([null]); }} className={`block w-full p-3 text-left hover:bg-slate-800/60 ${chat.id === selectedChatId ? 'border-l-2 border-brand-500 bg-slate-950' : ''}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-white">{chat.resolvedCaseTitle || 'Direct conversation'}</span>
                  <Badge label={chat.type === 'case' ? 'Case' : chat.type === 'proposal' ? 'Proposal' : 'Direct'} variant={chat.type === 'case' ? 'info' : 'default'} />
                </span>
                <span className="mt-1 flex flex-wrap gap-2 text-xs text-slate-400">
                  {(chat.participantDetails || []).map((person: any) => <span key={person.uid} className="inline-flex items-center gap-1"><User size={12} />{person.name} · {person.role}</span>)}
                </span>
                <span className="mt-1 block text-xs text-slate-500">Updated {chat.updatedAt ? new Date(chat.updatedAt).toLocaleString() : 'date unavailable'}</span>
              </button>
            )) : <div className="p-6 text-center text-sm text-slate-400"><MessageSquareOff className="mx-auto mb-2" size={22} />No conversations match.</div>}
          </div>
          <div className="border-t border-slate-800 px-3"><CursorPagination page={chatCursors.length} hasPrevious={chatCursors.length > 1} hasNext={Boolean(chatQuery.data?.nextCursor)} isLoading={chatQuery.isLoading} resultCount={chats.length} resultLabel="conversations" onPrevious={() => setChatCursors((items) => items.slice(0, -1))} onNext={() => { if (chatQuery.data?.nextCursor) setChatCursors((items) => [...items, chatQuery.data.nextCursor]); }} /></div>
        </section>

        <section className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 ${selectedChatId ? 'flex' : 'hidden lg:flex'}`} aria-label="Conversation messages">
          {activeChat ? <>
            <header className="flex items-center gap-2 border-b border-slate-800 p-3">
              <button type="button" onClick={() => setSelectedChatId(null)} aria-label="Back to conversations" className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 lg:hidden"><ArrowLeft size={17} /></button>
              <div className="min-w-0"><h2 className="truncate text-sm font-semibold text-white">{activeChat.resolvedCaseTitle || 'Direct conversation'}</h2><p className="text-xs text-slate-400">{(activeChat.participantDetails || []).map((person: any) => person.name).join(' · ')}</p></div>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-950/30 p-3">
              {messageQuery.isLoading ? <p className="py-8 text-center text-sm text-slate-400">Loading messages…</p> : messageQuery.isError ? <p role="alert" className="py-8 text-center text-sm text-rose-300">Could not load messages.</p> : messages.length ? messages.map((message) => {
                const person = participant(message.senderId);
                return <article key={message.id} className="max-w-3xl rounded-lg border border-slate-800 bg-slate-900 p-3">
                  <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-slate-200">{person?.name || 'Unknown user'} <span className="font-normal text-slate-500">· {person?.role || 'user'}</span></span><time className="text-[11px] text-slate-500">{message.timestamp ? new Date(message.timestamp).toLocaleString() : ''}</time></div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{message.text}</p>
                </article>;
              }) : <div className="flex h-full flex-col items-center justify-center text-sm text-slate-400"><MessageSquare className="mb-2" size={24} />No messages in this conversation.</div>}
            </div>
            {messages.length > 0 && <div className="flex justify-between gap-2 border-t border-slate-800 p-3">
              <Button variant="outline" size="sm" disabled={messageCursors.length <= 1 || messageQuery.isLoading} onClick={() => setMessageCursors((items) => items.slice(0, -1))}>Newer messages</Button>
              <Button variant="outline" size="sm" disabled={!messageQuery.data?.nextCursor || messageQuery.isLoading} onClick={() => { if (messageQuery.data?.nextCursor) setMessageCursors((items) => [...items, messageQuery.data!.nextCursor]); }}>Older messages</Button>
            </div>}
          </> : <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-slate-400"><MessageSquare size={26} /><h2 className="mt-2 text-sm font-semibold text-slate-200">Choose a conversation</h2><p className="mt-1 text-xs">Messages will appear here.</p></div>}
        </section>
      </div>
    </PageShell>
  );
}
