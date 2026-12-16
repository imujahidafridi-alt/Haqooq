import { runTransaction, 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  doc, 
  updateDoc, 
  serverTimestamp, 
  limit, 
  where, 
  increment, 
  getDoc,
  Unsubscribe 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getPublicProfile } from './publicProfileService';
import { ChatThread, LegalCase, ChatMessage } from '../types/models';
import { toChatDate } from '../utils/chatDate';
export type { ChatThread, ChatMessage };

export interface ChatParticipantProfile {
  id: string;
  role: 'client' | 'lawyer';
  displayName?: string;
  photoURL?: string | null;
}

export const getUserProfile = async (userId: string): Promise<ChatParticipantProfile | null> => {
  if (!userId) return null;
  try {
    const profile = await getPublicProfile(userId);
    if (!profile) return null;
    return {
      id: profile.id,
      role: profile.role,
      displayName: profile.displayName,
      photoURL: profile.photoURL,
    };
  } catch (error) {
    console.warn('[chatService] getUserProfile failed:', error);
    return null;
  }
};

export const getCaseDetails = async (caseId: string): Promise<LegalCase | null> => {
  if (!caseId) return null;
  try {
    const d = await getDoc(doc(db, 'cases', caseId));
    return d.exists() ? ({ id: d.id, ...d.data() } as LegalCase) : null;
  } catch (error) {
    console.warn('[chatService] getCaseDetails failed:', error);
    return null;
  }
};

export const ensureChatThread = async (chatId: string, uid: string, _targetId?: string, _caseId?: string) => {
  if (!chatId.startsWith('direct-')) return;
  const pair = chatId.slice('direct-'.length);
  const other = pair.startsWith(uid + '-') ? pair.slice(uid.length + 1)
    : pair.endsWith('-' + uid) ? pair.slice(0, -(uid.length + 1)) : '';
  if (!other || other === uid) throw new Error('Invalid direct conversation.');
  const ref = doc(db, 'chats', chatId);
  await runTransaction(db, async tx => {
    const thread = await tx.get(ref);
    if (!thread.exists()) {
      tx.set(ref, { participants: [uid, other], caseId: null, lastMessage: '',
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(), unreadCount: {} });
    }
  });
};

export const subscribeToInboxChats = (
  userId: string, 
  callback: (chats: ChatThread[]) => void,
  onError: (error: Error) => void
): Unsubscribe => {
  const chatsRef = collection(db, 'chats');
  const q = query(chatsRef, where('participants', 'array-contains', userId));

  return onSnapshot(
    q, 
    (snapshot) => {
      const results: ChatThread[] = [];
      snapshot.forEach(d => {
        results.push({ id: d.id, ...d.data() } as ChatThread);
      });

      results.sort((a, b) => {
        const timeA = toChatDate(a.updatedAt)?.getTime() ?? 0;
        const timeB = toChatDate(b.updatedAt)?.getTime() ?? 0;
        return timeB - timeA;
      });

      callback(results);
    },
    (error) => {
      console.warn('[chatService] subscribeToInboxChats failed:', error);
      onError(error);
    }
  );
};

export const listenToMessages = (
  chatId: string,
  callback: (messages: ChatMessage[]) => void,
  onError: (error: Error) => void,
  limitCount: number = 60
): Unsubscribe => {
  const messagesRef = collection(db, 'chats', chatId, 'messages');
  const q = query(messagesRef, orderBy('createdAt', 'desc'), limit(limitCount));

  return onSnapshot(
    q, 
    (snapshot) => {
      const msgs: ChatMessage[] = [];
      snapshot.forEach(d => {
        const data = d.data();
        msgs.push({
          id: d.id,
          chatId,
          senderId: data.senderId,
          text: data.text,
          createdAt: data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt || Date.now())
        });
      });
      callback(msgs.reverse());
    },
    (error) => {
      console.warn('[chatService] listenToMessages failed:', error);
      onError(error);
    }
  );
};

export const sendMessage = async (chatId: string, senderId: string, text: string) => {
  const body = text.trim();
  if (!body) return;
  const thread = doc(db, 'chats', chatId);
  const message = doc(collection(thread, 'messages'));
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(thread);
    const participants: string[] = snapshot.data()?.participants || [];
    const recipient = participants.find(id => id !== senderId);
    if (!recipient || !participants.includes(senderId)) throw new Error('Conversation unavailable.');
    tx.update(thread, {
      lastMessage: body, updatedAt: serverTimestamp(),
      [`unreadCount.${recipient}`]: increment(1)
    });
    tx.set(message, { chatId, senderId, text: body, createdAt: serverTimestamp() });
  });
};

export const markChatAsRead = async (chatId: string, userId: string) => {
  if (!chatId || !userId) return;
  try {
    const chatRef = doc(db, 'chats', chatId);
    const chatDoc = await getDoc(chatRef);
    if (chatDoc.exists()) {
      await updateDoc(chatRef, {
        [`unreadCount.${userId}`]: 0
      });
    }
  } catch (e) {
    console.warn('[chatService] markChatAsRead note:', e);
  }
};

export const chatService = {
  subscribeToInboxChats,
  listenToMessages,
  sendMessage,
  markChatAsRead,
  getUserProfile,
  getCaseDetails,
  ensureChatThread,
};
