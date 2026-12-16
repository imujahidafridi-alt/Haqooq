import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CaseProposal } from '../../../types/models';
import { getMyProposals, LawyerProposalPage, updateProposal } from '../../client/services/caseService';
import { Button } from '../../../components/ui/Button';
import { Colors } from '../../../utils/Colors';

type LawyerProposal = LawyerProposalPage['items'][number];
type ProposalStatus = CaseProposal['status'];
type StatusFilter = 'all' | ProposalStatus;

const filters: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Not selected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

export const MyProposalsScreen: React.FC = () => {
  const [items, setItems] = useState<LawyerProposal[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState<LawyerProposal | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [message, setMessage] = useState('');

  const loadFirstPage = async () => {
    setLoading(true);
    try {
      const page = await getMyProposals();
      setItems(page.items);
      setNextCursor(page.nextCursor);
    } catch (error) {
      Alert.alert('Could not load proposals', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFirstPage();
  }, []);

  const visibleItems = useMemo(
    () => filter === 'all' ? items : items.filter((item) => item.status === filter),
    [filter, items]
  );

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getMyProposals(nextCursor);
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      Alert.alert('Could not load more', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const startEdit = (proposal: LawyerProposal) => {
    setEditing(proposal);
    setBidAmount(String(proposal.bidAmount));
    setMessage(proposal.message);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const fee = Number(bidAmount);
    if (!Number.isFinite(fee) || fee <= 0 || !message.trim() || message.trim().length < 15) {
      Alert.alert('Check proposal details', 'Enter a valid fee and a message of at least 15 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateProposal(editing.id, 'edit', { bidAmount: fee, message: message.trim() });
      setItems((current) => current.map((item) => item.id === editing.id
        ? { ...item, bidAmount: fee, message: message.trim(), updatedAt: Date.now() }
        : item));
      setEditing(null);
      Alert.alert('Proposal updated', 'No additional credit was charged.');
    } catch (error) {
      Alert.alert('Could not update proposal', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const withdraw = (proposal: LawyerProposal) => {
    Alert.alert(
      'Withdraw proposal?',
      'The 1-credit submission cost is not refunded. If you submit again later, another credit will be charged.',
      [
        { text: 'Keep proposal', style: 'cancel' },
        {
          text: 'Withdraw',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            try {
              await updateProposal(proposal.id, 'withdraw');
              setItems((current) => current.map((item) => item.id === proposal.id
                ? { ...item, status: 'withdrawn' }
                : item));
              Alert.alert('Proposal withdrawn', 'The submission credit was not refunded.');
            } catch (error) {
              Alert.alert('Could not withdraw proposal', error instanceof Error ? error.message : 'Please try again.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: LawyerProposal }) => {
    const canManage = item.status === 'pending' &&
      (item.caseSummary?.status === 'open' || item.caseSummary?.status === 'paused');
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.title}>{item.caseSummary?.title || 'Legal matter unavailable'}</Text>
          <Text style={[styles.status, item.status === 'pending' && styles.pending]}>{item.status.toUpperCase()}</Text>
        </View>
        <Text style={styles.meta}>
          {[item.caseSummary?.category, item.caseSummary?.city].filter(Boolean).join(' · ') || 'Matter details unavailable'}
        </Text>
        <Text style={styles.fee}>PKR {item.bidAmount.toLocaleString()}</Text>
        <Text style={styles.message}>{item.message}</Text>
        {item.status === 'withdrawn' && (
          <Text style={styles.policyNote}>Submission credit not refunded. A new submission costs 1 credit.</Text>
        )}
        {canManage && (
          <View style={styles.actions}>
            <Button title="Edit" variant="outline" onPress={() => startEdit(item)} style={{ flex: 1 }} />
            <Button title="Withdraw" variant="outline" onPress={() => withdraw(item)} disabled={saving} style={{ flex: 1 }} />
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={visibleItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        onRefresh={() => void loadFirstPage()}
        refreshing={loading}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.heading}>My Proposals</Text>
            <Text style={styles.subheading}>Manage pending offers and follow every outcome.</Text>
            <View style={styles.filters}>
              {filters.map((item) => (
                <TouchableOpacity
                  key={item.value}
                  onPress={() => setFilter(item.value)}
                  style={[styles.filter, filter === item.value && styles.filterActive]}
                >
                  <Text style={[styles.filterText, filter === item.value && styles.filterTextActive]}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={!loading ? (
          <Text style={styles.empty}>{filter === 'all' ? 'You have not sent any proposals yet.' : 'No proposals in this category.'}</Text>
        ) : null}
        ListFooterComponent={loadingMore ? <Text style={styles.footer}>Loading more…</Text> : null}
      />

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit pending proposal</Text>
            <Text style={styles.fieldLabel}>Proposed fee (PKR)</Text>
            <TextInput
              value={bidAmount}
              onChangeText={setBidAmount}
              keyboardType="numeric"
              style={styles.input}
              placeholder="Fee"
            />
            <Text style={styles.fieldLabel}>Proposal message</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={2000}
              style={[styles.input, styles.messageInput]}
              placeholder="Explain your approach"
            />
            <Text style={styles.helper}>Editing a pending proposal does not cost another credit.</Text>
            <View style={styles.actions}>
              <Button title="Cancel" variant="outline" onPress={() => setEditing(null)} style={{ flex: 1 }} />
              <Button title="Save" onPress={() => void saveEdit()} disabled={saving} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: 16, flexGrow: 1 },
  header: { marginBottom: 14 },
  heading: { color: Colors.primary, fontSize: 24, fontWeight: '800' },
  subheading: { color: Colors.textSecondary, marginTop: 4, marginBottom: 12 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filter: { backgroundColor: Colors.surface, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 11, paddingVertical: 7 },
  filterActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterText: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600' },
  filterTextActive: { color: Colors.surface },
  card: { backgroundColor: Colors.surface, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 15, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' },
  title: { color: Colors.text, fontSize: 16, fontWeight: '700', flex: 1 },
  status: { color: Colors.textSecondary, fontSize: 9, fontWeight: '800' },
  pending: { color: Colors.primary },
  meta: { color: Colors.textSecondary, fontSize: 12, marginTop: 5 },
  fee: { color: Colors.primary, fontWeight: '800', fontSize: 16, marginTop: 12 },
  message: { color: Colors.text, fontSize: 13, lineHeight: 19, backgroundColor: Colors.background, padding: 11, borderRadius: 9, marginTop: 8 },
  policyNote: { color: '#92400E', fontSize: 12, marginTop: 10 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  empty: { textAlign: 'center', color: Colors.textSecondary, marginTop: 32 },
  footer: { textAlign: 'center', color: Colors.textSecondary, padding: 16 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalCard: { backgroundColor: Colors.surface, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modalTitle: { color: Colors.text, fontSize: 18, fontWeight: '800', marginBottom: 18 },
  fieldLabel: { color: Colors.text, fontWeight: '600', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, marginBottom: 14 },
  messageInput: { minHeight: 110, textAlignVertical: 'top' },
  helper: { color: Colors.textSecondary, fontSize: 12, marginBottom: 4 },
});
