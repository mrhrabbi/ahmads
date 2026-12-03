import type { User } from 'firebase/auth';
import { MessageSquare, Send, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { sendChatMessage } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  formatDisplayLoginId,
  isPresenceOnline,
  makeConversationKey,
  type ChatMessage,
  type Language,
  type TeamMember,
  type UserPresence,
} from '../types';
import { sanitizePhotoUrl } from '../utils/avatar';
import { UserAvatar } from './UserAvatar';

interface LiveChatModalProps {
  lang: Language;
  currentUser: User;
  currentUserName: string;
  currentUserPhotoURL: string;
  teamMembers: TeamMember[];
  presenceList: UserPresence[];
  messages: ChatMessage[];
  allowedEmails: string[];
  initialRecipientEmail?: string;
  onClose: () => void;
}

export function LiveChatModal({
  lang,
  currentUser,
  currentUserName,
  currentUserPhotoURL,
  teamMembers,
  presenceList,
  messages,
  allowedEmails,
  initialRecipientEmail = 'all',
  onClose,
}: LiveChatModalProps) {
  const isMs = lang === 'ms';
  const myEmail = (currentUser.email || '').trim().toLowerCase();

  const [selectedRecipient, setSelectedRecipient] = useState<string>(
    initialRecipientEmail || 'all',
  );
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const presenceByEmail = useMemo(() => {
    const map = new Map<string, UserPresence>();
    for (const p of presenceList) {
      map.set(p.email.trim().toLowerCase(), p);
    }
    return map;
  }, [presenceList]);

  const contacts = useMemo(() => {
    const list: Array<{
      email: string;
      name: string;
      photoURL: string;
      online: boolean;
      activeOutletName: string;
    }> = [];
    const seen = new Set<string>();

    for (const m of teamMembers) {
      if (!m.active) continue;
      const em = m.email.trim().toLowerCase();
      if (!em || em === myEmail || seen.has(em)) continue;
      seen.add(em);
      const pres = presenceByEmail.get(em);
      const online = isPresenceOnline(pres);
      list.push({
        email: em,
        name: pres?.displayName || m.name || formatDisplayLoginId(em),
        photoURL: sanitizePhotoUrl(pres?.photoURL || m.photoURL || ''),
        online,
        activeOutletName: online ? pres?.activeOutletName || '' : '',
      });
    }

    for (const p of presenceList) {
      const em = p.email.trim().toLowerCase();
      if (!em || em === myEmail || seen.has(em)) continue;
      seen.add(em);
      const online = isPresenceOnline(p);
      list.push({
        email: em,
        name: p.displayName || formatDisplayLoginId(em),
        photoURL: sanitizePhotoUrl(p.photoURL || ''),
        online,
        activeOutletName: online ? p.activeOutletName || '' : '',
      });
    }

    return list.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [teamMembers, presenceList, presenceByEmail, myEmail]);

  const activeContact = useMemo(
    () => contacts.find((c) => c.email === selectedRecipient) || null,
    [contacts, selectedRecipient],
  );

  const activeConversationKey = useMemo(
    () => makeConversationKey(myEmail, selectedRecipient),
    [myEmail, selectedRecipient],
  );

  const threadMessages = useMemo(() => {
    return messages
      .filter((m) => m.conversationKey === activeConversationKey)
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? Date.now();
        const tb = b.createdAt?.toMillis?.() ?? Date.now();
        return ta - tb;
      });
  }, [messages, activeConversationKey]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [threadMessages.length, activeConversationKey]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setErrorMsg(null);
    setSending(true);
    try {
      await sendChatMessage({
        senderUid: currentUser.uid,
        senderEmail: myEmail,
        senderName: currentUserName,
        senderPhotoURL: currentUserPhotoURL,
        recipientEmail: selectedRecipient,
        recipientName:
          selectedRecipient === 'all'
            ? 'All Team'
            : activeContact?.name || formatDisplayLoginId(selectedRecipient),
        text: clean,
        allowedEmails,
      });
      setText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-3xl w-full h-[85vh] sm:h-[600px] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageSquare className="w-5 h-5 text-blue-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {selectedRecipient === 'all'
                  ? isMs
                    ? 'Mesej Langsung Pasukan (Semua)'
                    : 'Team Live Chat (All Users)'
                  : activeContact?.name || formatDisplayLoginId(selectedRecipient)}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {selectedRecipient === 'all'
                  ? isMs
                    ? 'Saluran mesej bersama untuk pasukan gudang'
                    : 'Shared warehouse team channel'
                  : activeContact?.online
                    ? activeContact.activeOutletName
                      ? `${isMs ? 'Dalam talian · Sedang mengurus:' : 'Online · Working on:'} ${activeContact.activeOutletName}`
                      : isMs
                        ? 'Dalam talian sekarang'
                        : 'Online now'
                    : isMs
                      ? 'Luar talian'
                      : 'Offline'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          {/* Contacts Sidebar / Top Switcher */}
          <aside className="sm:w-56 border-b sm:border-b-0 sm:border-r border-slate-200 bg-slate-50 p-2 flex sm:flex-col gap-1.5 overflow-x-auto sm:overflow-y-auto shrink-0">
            <button
              type="button"
              onClick={() => setSelectedRecipient('all')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-semibold whitespace-nowrap sm:whitespace-normal shrink-0 transition-colors ${
                selectedRecipient === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>{isMs ? 'Semua Pasukan' : 'All Team Chat'}</span>
            </button>

            {contacts.map((c) => (
              <button
                key={c.email}
                type="button"
                onClick={() => setSelectedRecipient(c.email)}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left whitespace-nowrap sm:whitespace-normal shrink-0 transition-colors ${
                  selectedRecipient === c.email
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <UserAvatar
                  name={c.name}
                  photoURL={c.photoURL}
                  size="xs"
                  online={c.online}
                  showStatusDot
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate">{c.name}</p>
                  <p
                    className={`text-[10px] truncate ${
                      selectedRecipient === c.email ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {c.online
                      ? c.activeOutletName || (isMs ? 'Dalam Talian' : 'Online')
                      : isMs
                        ? 'Luar Talian'
                        : 'Offline'}
                  </p>
                </div>
              </button>
            ))}
          </aside>

          {/* Messages Stream + Input */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-white">
              {threadMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center text-xs text-slate-400 px-4">
                  {isMs
                    ? 'Tiada mesej lagi. Mulakan perbualan secara langsung di bawah.'
                    : 'No messages yet. Start a live conversation below.'}
                </div>
              ) : (
                threadMessages.map((msg) => {
                  const isMine = msg.senderEmail.trim().toLowerCase() === myEmail;
                  const timeStr = msg.createdAt?.toDate
                    ? msg.createdAt.toDate().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isMine && (
                        <UserAvatar
                          name={msg.senderName}
                          photoURL={msg.senderPhotoURL}
                          size="xs"
                        />
                      )}
                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2 text-xs space-y-1 ${
                          isMine
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-900 border border-slate-200'
                        }`}
                      >
                        {!isMine && (
                          <p className="text-[10px] font-bold text-slate-600">
                            {msg.senderName}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </p>
                        {timeStr && (
                          <p
                            className={`text-[10px] font-mono text-right ${
                              isMine ? 'text-blue-200' : 'text-slate-400'
                            }`}
                          >
                            {timeStr}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {errorMsg && (
              <p className="mx-4 mb-2 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg">
                {errorMsg}
              </p>
            )}

            <form
              onSubmit={handleSend}
              className="p-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.chatTextMax}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  selectedRecipient === 'all'
                    ? isMs
                      ? 'Tulis mesej kepada pasukan...'
                      : 'Write a message to team...'
                    : isMs
                      ? `Mesej ${activeContact?.name || 'pengguna'}...`
                      : `Message ${activeContact?.name || 'user'}...`
                }
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{isMs ? 'Hantar' : 'Send'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
