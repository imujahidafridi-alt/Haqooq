import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  StyleSheet, 
  FlatList, 
  Text,
  KeyboardAvoidingView, 
  Platform,
  Alert,
  ActivityIndicator
} from 'react-native';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { ChatBubble } from '../components/ChatBubble';
import { ensureChatThread, listenToChatThread, listenToMessages, sendMessage, ChatMessage } from '../services/chatService';
import { ChatThread } from '../../../types/models';
import { useAuthStore } from '../../../store/authStore';

import { Colors } from '../../../utils/Colors';
import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';

export const ChatRoomScreen = ({ route, navigation }: any) => {
  // Support either `chatId` or `caseId` as a fallback from CasesScreen
  const paramChatId = route?.params?.chatId;
  const paramCaseId = route?.params?.caseId;
  const chatId = paramChatId || paramCaseId;
  const chatTitle = route?.params?.chatTitle || 'Active Chat';
  
  const { user } = useAuthStore();
  
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  
  // Pagination State
  const [hasMore, setHasMore] = useState(false);
  const [messageLimit, setMessageLimit] = useState(50);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    setThread(null);
    setMessages([]);
    if (!user || !chatId) { setIsLoading(false); return; }
    setIsLoading(true);
    let active = true;
    let unsubscribeMessages: (() => void) | undefined;
    let unsubscribeThread: (() => void) | undefined;
    ensureChatThread(chatId, user.id).then(() => {
      if (!active) return;
      unsubscribeThread = listenToChatThread(chatId, setThread);
      unsubscribeMessages = listenToMessages(chatId, msgs => {
        setMessages(msgs);
        setHasMore(msgs.length === messageLimit);
        setIsLoading(false);
      }, messageLimit);
    }).catch(() => {
      if (active) {
        setIsLoading(false);
        Alert.alert('Conversation unavailable', 'Check your connection and reopen this chat.');
      }
    });
    return () => { active = false; unsubscribeMessages?.(); unsubscribeThread?.(); };
  }, [chatId, user?.id, messageLimit]);

  useEffect(() => {
    navigation.setOptions({ title: thread?.type === 'proposal' ? 'Proposal Q&A' : chatTitle });
  }, [chatTitle, navigation, thread?.type]);

  const handleSend = async () => {
    if (!newMessage.trim() || !user || thread?.status === 'archived') return;

    setIsSending(true);
    try {
      await sendMessage(chatId, user.id, newMessage.trim());
      setNewMessage('');
    } catch (e) {
      Alert.alert('Message could not be sent', 'Your draft is still here. Check your connection and try again.');
    } finally {
      setIsSending(false);
    }
  };

  const renderItem = ({ item }: { item: ChatMessage }) => {
    const isSelf = item.senderId === user?.id; // If not user, it belongs to the other party
    return (
      <ChatBubble 
        text={item.text} 
        isSelf={isSelf} 
        timestamp={item.createdAt} 
      />
    );
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {isLoading ? (
        <View style={styles.skeletonContainer}>
           <View style={[styles.skeletonBubble, { alignSelf: 'flex-start', width: '60%' }]} />
           <View style={[styles.skeletonBubble, { alignSelf: 'flex-end', width: '40%' }]} />
           <View style={[styles.skeletonBubble, { alignSelf: 'flex-start', width: '70%' }]} />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item, index) => item.id || index.toString()}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={hasMore ? <Button title="Load earlier messages" onPress={() => setMessageLimit(n => n + 50)} /> : null}
        />
      )}

      {thread?.type === 'proposal' && thread.status === 'negotiating' && (
        <Text style={styles.proposalNotice}>
          Proposal clarification only. This conversation does not accept or hire the advocate.
        </Text>
      )}
      {thread?.status === 'archived' ? (
        <Text style={styles.archivedNotice}>This proposal conversation is read-only.</Text>
      ) : (
        <View style={styles.inputArea}>
          <View style={styles.inputWrapper}>
            <Input
              style={styles.textInput}
              placeholder="Write a message..."
              value={newMessage}
              onChangeText={setNewMessage}
              onSubmitEditing={handleSend}
            />
          </View>
          <TouchableOpacity
            style={[styles.sendBtn, (!newMessage.trim() || isSending) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!newMessage.trim() || isSending}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Ionicons name="send" size={20} color="#FFF" />
            )}
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  skeletonContainer: {
    flex: 1,
    padding: 16,
    justifyContent: 'flex-end',
  },
  skeletonBubble: {
    height: 40,
    backgroundColor: '#E0E0E0',
    borderRadius: 20,
    marginBottom: 16,
    opacity: 0.5
  },
  centerLoad: {
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center'
  },
  listContent: {
    padding: 16,
    flexGrow: 1,
    justifyContent: 'flex-end', // Pushes fewer messages to bottom naturally
  },
  inputArea: {
    flexDirection: 'row',
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center'
  },
  proposalNotice: {
    backgroundColor: '#FEF3C7',
    color: '#92400E',
    textAlign: 'center',
    fontSize: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  archivedNotice: {
    backgroundColor: Colors.surface,
    color: Colors.textSecondary,
    textAlign: 'center',
    fontSize: 12,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  inputWrapper: {
    flex: 1,
    marginRight: 10,
    justifyContent: 'center'
  },
  textInput: {
    marginBottom: 0, // reset Input.tsx default margin
    borderWidth: 0,
    backgroundColor: '#F1F5F9',
    borderRadius: 24,
    paddingHorizontal: 16,
    height: 45
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  sendBtnDisabled: {
    opacity: 0.5,
    elevation: 0,
    shadowOpacity: 0,
  }
});
