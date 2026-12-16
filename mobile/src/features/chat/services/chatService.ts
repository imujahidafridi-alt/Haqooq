import { runTransaction, collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp, limit, startAfter, where, getDocs, increment, getDoc } from 'firebase/firestore';
import { db } from '../../../services/firebaseConfig';
import { ChatThread, LegalCase } from '../../../types/models';
import { getPublicProfile } from '../../../services/publicProfileService';

export interface ChatParticipantProfile {
  id: string;
  role: 'client' | 'lawyer';
  displayName?: string;
  photoURL?: string | null;
}

export interface ChatMessage {
  id?: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: number | any; // allow any for serverTimestamp
}

/**
 * Get profile data to display the correct name and avatar in the list
 */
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
    return null;
  }
};

/**
 * Get case details to distinguish Case Chats from Direct Messages.
 */
export const getCaseDetails = async (caseId: string): Promise<LegalCase | null> => {
  if (!caseId) return null;
  try {
    const d = await getDoc(doc(db, 'cases', caseId));
    return d.exists() ? { id: d.id, ...d.data() } as LegalCase : null;
  } catch (error) {
    return null;
  }
};

export const getInboxChats = async (userId: string): Promise<ChatThread[]> => {
  try {
    const chatsRef = collection(db, 'chats');
    const q = query(chatsRef, where('participants', 'array-contains', userId));
    const snapshot = await getDocs(q);
    const results: ChatThread[] = [];
    snapshot.forEach(doc => {
      results.push({ id: doc.id, ...doc.data() } as ChatThread);
    });
    return results.sort((a, b) => ((b.updatedAt as any)?.toMillis?.() || 0) - ((a.updatedAt as any)?.toMillis?.() || 0));
  } catch (error) {
    console.error("Error fetching inbox:", error);
    return [];
  }
};

export const listenToChatThread = (chatId: string, callback: (thread: ChatThread | null) => void) => {
  return onSnapshot(doc(db, 'chats', chatId), (snapshot) => {
    callback(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } as ChatThread : null);
  }, (error) => {
    console.warn('Realtime chat thread listener failed:', error);
  });
};

/**
 * Enterprise standard: subscribe directly so users see chats come in live without pulling to refresh
 */
export const subscribeToInboxChats = (userId: string, callback: (chats: ChatThread[]) => void) => {
  const chatsRef = collection(db, 'chats');
  const q = query(chatsRef, where('participants', 'array-contains', userId));
  return onSnapshot(q, (snapshot) => {
    const results: ChatThread[] = [];
    snapshot.forEach(doc => {
      results.push({ id: doc.id, ...doc.data() } as ChatThread);
    });
    // Sort descending by highest timestamp timestamp properly checked
    callback(results.sort((a, b) => ((b.updatedAt as any)?.toMillis?.() || 0) - ((a.updatedAt as any)?.toMillis?.() || 0)));
  }, (error) => {
    console.error("Error subscribing to inbox:", error);
  });
};

/**
 * Sends a message and updates the parent ChatThread document with the last message 
 * to easily preview in a list view without fetching all messages. Also tracks unread notifications.
 */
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
    const payload: any = {};
    payload[`unreadCount.${userId}`] = 0;
    await updateDoc(chatRef, payload);
  } catch (error) {
    console.error("Failed to mark chat as read:", error);
  }
};

/**
 * Returns an unsubscribe listener function for frontend components 
 * with pagination support (Enterprise Standard).
 */
export const listenToMessages = (
  chatId: string, 
  callback: (messages: ChatMessage[], fromCache: boolean, lastVisible: any) => void,
  messageLimit: number = 50,
  startAfterDoc?: any
) => {
  let baseQuery = query(
    collection(db, `chats/${chatId}/messages`),
    orderBy('createdAt', 'desc'),
    limit(messageLimit)
  );

  if (startAfterDoc) {
    baseQuery = query(
      collection(db, `chats/${chatId}/messages`),
      orderBy('createdAt', 'desc'),
      startAfter(startAfterDoc), // Feed cursor into query
      limit(messageLimit)
    );
  }

  return onSnapshot(baseQuery, { includeMetadataChanges: true }, (snapshot) => {
    const msgs: ChatMessage[] = [];
    snapshot.forEach((doc) => {
      const data = doc.data();
      msgs.push({ 
        id: doc.id, 
        ...data,
        createdAt: data.createdAt ? (data.createdAt.toMillis ? data.createdAt.toMillis() : data.createdAt) : Date.now()
      } as ChatMessage);
    });

    const lastVisible = snapshot.docs[snapshot.docs.length - 1] || null;
    callback(msgs.reverse(), snapshot.metadata.fromCache, lastVisible);
  }, (error) => {
    console.warn("Realtime listen detached or failed:", error);
    callback([], false, null);
  });
};
