import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Alert, TextInput, TouchableOpacity, Modal, ScrollView } from 'react-native';
import { CaseProposal } from '../../../types/models';
import { Colors } from '../../../utils/Colors';
import { Typography } from '../../../utils/Typography';
import { Button } from '../../../components/ui/Button';
import { SkeletonCard } from '../../../components/ui/SkeletonCard';
import { useAuthStore } from '../../../store/authStore';
import { createProposalChat, getProposalsForCase, acceptProposal } from '../services/caseService';

interface Props {
  route: any;
  navigation: any;
}

type StatusFilter = 'all' | CaseProposal['status'];
type SortOrder = 'newest' | 'fee_low' | 'fee_high';
type ProposalItem = CaseProposal & { lawyerSummary?: CaseProposal['lawyerSummary'] };

const filters: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Not selected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

export const ProposalsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { caseId, caseTitle = caseId } = route.params;
  const { user } = useAuthStore();
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [minFee, setMinFee] = useState('');
  const [maxFee, setMaxFee] = useState('');
  const [minRating, setMinRating] = useState('');
  const [remoteFilters, setRemoteFilters] = useState({ search: '', city: '', minFee: '', maxFee: '', minRating: '' });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [compareVisible, setCompareVisible] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setRemoteFilters({
        search: search.trim(),
        city: city.trim(),
        minFee: minFee.trim(),
        maxFee: maxFee.trim(),
        minRating: minRating.trim(),
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, city, minFee, maxFee, minRating]);

  const pageOptions = (cursor?: string | null) => ({
    status,
    sort,
    search: remoteFilters.search,
    city: remoteFilters.city,
    ...(remoteFilters.minFee ? { minFee: Number(remoteFilters.minFee) } : {}),
    ...(remoteFilters.maxFee ? { maxFee: Number(remoteFilters.maxFee) } : {}),
    ...(remoteFilters.minRating ? { minRating: Number(remoteFilters.minRating) } : {}),
    ...(cursor ? { cursor } : {}),
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProposals([]);
    setNextCursor(null);
    setSelectedForCompare([]);
    getProposalsForCase(caseId, pageOptions())
      .then((page) => {
        if (!active) return;
        setProposals(page.items);
        setNextCursor(page.nextCursor);
        setTotalCount(page.totalCount);
        setPendingCount(page.pendingCount);
      })
      .catch((error) => {
        if (active) Alert.alert('Error', error instanceof Error ? error.message : 'Could not load proposals.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [caseId, status, sort, remoteFilters]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getProposalsForCase(caseId, pageOptions(nextCursor));
      setProposals((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      Alert.alert('Error', error instanceof Error ? error.message : 'Could not load more proposals.');
    } finally {
      setLoadingMore(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const page = await getProposalsForCase(caseId, pageOptions());
      setProposals(page.items);
      setNextCursor(page.nextCursor);
      setTotalCount(page.totalCount);
      setPendingCount(page.pendingCount);
    } catch (error) {
      Alert.alert('Error', error instanceof Error ? error.message : 'Could not refresh proposals.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAccept = async (proposal: ProposalItem) => {
    if (!user || proposal.status !== 'pending') return;
    Alert.alert(
      'Confirm proposal acceptance',
      `Accept ${proposal.lawyerSummary?.displayName || 'this advocate'} for PKR ${proposal.bidAmount.toLocaleString()}? This assigns the advocate and activates the case.`,
      [
        { text: 'Review more', style: 'cancel' },
        { text: 'Confirm and hire', onPress: () => void completeAcceptance(proposal) },
      ]
    );
  };

  const completeAcceptance = async (proposal: ProposalItem) => {
    if (!user) return;
    setAcceptingId(proposal.id);
    try {
      const chatId = await acceptProposal(proposal.id, caseId, proposal.lawyerId, user.id);
      navigation.navigate('SharedChat', {
        screen: 'ChatRoom',
        params: { chatId, chatTitle: `Case: ${caseTitle}` },
      });
    } catch (error) {
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to accept proposal.');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleAsk = async (proposal: ProposalItem) => {
    try {
      const chatId = await createProposalChat(caseId, proposal.id);
      navigation.navigate('SharedChat', {
        screen: 'ChatRoom',
        params: { chatId, chatTitle: `Proposal: ${proposal.lawyerSummary?.displayName || 'Advocate'}` },
      });
    } catch (error) {
      Alert.alert('Conversation unavailable', error instanceof Error ? error.message : 'Could not open proposal conversation.');
    }
  };

  const toggleComparison = (proposalId: string) => {
    setSelectedForCompare((selected) => {
      if (selected.includes(proposalId)) return selected.filter((id) => id !== proposalId);
      if (selected.length >= 3) {
        Alert.alert('Comparison limit', 'Compare up to three proposals at a time.');
        return selected;
      }
      return [...selected, proposalId];
    });
  };

  const cycleSort = () => {
    setSort((current) => current === 'newest' ? 'fee_low' : current === 'fee_low' ? 'fee_high' : 'newest');
  };

  const sortLabel = sort === 'newest' ? 'Newest first' : sort === 'fee_low' ? 'Lowest fee' : 'Highest fee';

  const comparedProposals = selectedForCompare
    .map((id) => proposals.find((proposal) => proposal.id === id))
    .filter((proposal): proposal is ProposalItem => Boolean(proposal));

  const renderItem = ({ item }: { item: ProposalItem }) => {
    const lawyer = item.lawyerSummary;
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.lawyerName}>{lawyer?.displayName || 'Licensed Advocate'}</Text>
            <Text style={styles.specialization}>{lawyer?.city || 'Pakistan'} · {lawyer?.specialization?.join(', ') || 'Verified advocate'}</Text>
          </View>
          <Text style={styles.status}>{item.status.toUpperCase()}</Text>
        </View>
        <View style={styles.bidDetails}>
          <Text style={styles.bidAmount}>PKR {item.bidAmount.toLocaleString()}</Text>
          <Text style={styles.rating}>⭐ {lawyer?.rating ? lawyer.rating.toFixed(1) : 'New'}</Text>
        </View>
        {!!lawyer?.professionalExperience && <Text numberOfLines={2} style={styles.experience}>{lawyer.professionalExperience}</Text>}
        {!!lawyer?.bio && <Text style={styles.bio}>{lawyer.bio}</Text>}
        <Text style={styles.message}>{item.message}</Text>
        {!!item.revisionHistory?.length && (
          <TouchableOpacity onPress={() => setExpandedHistoryId(expandedHistoryId === item.id ? null : item.id)}>
            <Text style={styles.historyToggle}>Offer history ({item.revisionCount || item.revisionHistory.length} edits)</Text>
            {expandedHistoryId === item.id && item.revisionHistory.slice().reverse().map((revision, index) => (
              <View key={`${revision.updatedAt}-${index}`} style={styles.revision}>
                <Text style={styles.revisionFee}>PKR {revision.bidAmount.toLocaleString()} · {new Date(revision.updatedAt).toLocaleDateString()}</Text>
                <Text style={styles.revisionMessage}>{revision.message}</Text>
              </View>
            ))}
          </TouchableOpacity>
        )}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate('SharedChat', { screen: 'PublicProfile', params: { userId: item.lawyerId, proposalContext: true } })}>
            <Text style={styles.actionText}>View profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, selectedForCompare.includes(item.id) && styles.actionButtonActive]} onPress={() => toggleComparison(item.id)}>
            <Text style={[styles.actionText, selectedForCompare.includes(item.id) && styles.actionTextActive]}>
              {selectedForCompare.includes(item.id) ? 'Selected' : 'Compare'}
            </Text>
          </TouchableOpacity>
          {item.status === 'pending' && (
            <>
              <TouchableOpacity style={styles.actionButton} onPress={() => void handleAsk(item)}>
                <Text style={styles.actionText}>Ask about bid</Text>
              </TouchableOpacity>
              <Button
                title={acceptingId === item.id ? 'Accepting...' : 'Accept'}
                onPress={() => handleAccept(item)}
                disabled={acceptingId !== null}
                style={styles.acceptButton}
              />
            </>
          )}
        </View>
      </View>
    );
  };

  const listHeader = (
    <View style={styles.header}>
      <Text style={styles.count}>{totalCount} proposal{totalCount === 1 ? '' : 's'}</Text>
      <Text style={styles.pendingCount}>{pendingCount} awaiting review</Text>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search all proposals"
        placeholderTextColor={Colors.textSecondary}
        style={styles.search}
      />
      <View style={styles.filterInputs}>
        <TextInput value={city} onChangeText={setCity} placeholder="City" placeholderTextColor={Colors.textSecondary} style={styles.filterInput} />
        <TextInput value={minFee} onChangeText={setMinFee} keyboardType="numeric" placeholder="Min fee" placeholderTextColor={Colors.textSecondary} style={styles.filterInput} />
        <TextInput value={maxFee} onChangeText={setMaxFee} keyboardType="numeric" placeholder="Max fee" placeholderTextColor={Colors.textSecondary} style={styles.filterInput} />
        <TextInput value={minRating} onChangeText={setMinRating} keyboardType="decimal-pad" placeholder="Min rating" placeholderTextColor={Colors.textSecondary} style={styles.filterInput} />
      </View>
      <TouchableOpacity onPress={cycleSort} style={styles.sortButton}>
        <Text style={styles.sortText}>Sort: {sortLabel}</Text>
      </TouchableOpacity>
      <View style={styles.filters}>
        {filters.map((filter) => (
          <TouchableOpacity
            key={filter.value}
            onPress={() => setStatus(filter.value)}
            style={[styles.filterButton, status === filter.value && styles.filterButtonActive]}
          >
            <Text style={[styles.filterText, status === filter.value && styles.filterTextActive]}>{filter.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity
        onPress={() => setCompareVisible(true)}
        disabled={selectedForCompare.length < 2}
        style={[styles.compareButton, selectedForCompare.length < 2 && styles.compareButtonDisabled]}
      >
        <Text style={styles.compareButtonText}>Compare ({selectedForCompare.length}/3)</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={proposals}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.list}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        ListFooterComponent={loadingMore ? <Text style={styles.footer}>Loading more proposals…</Text> : null}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.empty}>
              <Text style={Typography.body}>{search ? 'No matching proposals.' : 'No proposals match this filter.'}</Text>
            </View>
          ) : (
            <View style={styles.skeletonContainer}><SkeletonCard /><SkeletonCard /></View>
          )
        }
      />
      <Modal
        visible={compareVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCompareVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.compareModal}>
            <View style={styles.compareHeader}>
              <Text style={styles.compareTitle}>Compare proposals</Text>
              <TouchableOpacity onPress={() => setCompareVisible(false)}>
                <Text style={styles.closeText}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {comparedProposals.map((proposal) => (
                <View key={proposal.id} style={styles.compareCard}>
                  <Text style={styles.lawyerName}>{proposal.lawyerSummary?.displayName || 'Licensed Advocate'}</Text>
                  <Text style={styles.compareFee}>PKR {proposal.bidAmount.toLocaleString()}</Text>
                  <Text style={styles.compareDetail}>Rating: {proposal.lawyerSummary?.rating ? proposal.lawyerSummary.rating.toFixed(1) : 'New'}</Text>
                  <Text style={styles.compareDetail}>Practice: {proposal.lawyerSummary?.specialization?.join(', ') || 'Not listed'}</Text>
                  <Text numberOfLines={3} style={styles.compareDetail}>Experience: {proposal.lawyerSummary?.professionalExperience || 'Not listed'}</Text>
                  <Text numberOfLines={5} style={styles.compareMessage}>{proposal.message}</Text>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => {
                      setCompareVisible(false);
                      navigation.navigate('SharedChat', { screen: 'PublicProfile', params: { userId: proposal.lawyerId, proposalContext: true } });
                    }}
                  >
                    <Text style={styles.actionText}>View profile</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: 16 },
  header: { gap: 10, marginBottom: 14 },
  count: { color: Colors.textSecondary, fontSize: 13, fontWeight: '600' },
  pendingCount: { color: Colors.textSecondary, fontSize: 12, marginTop: -7 },
  search: { backgroundColor: Colors.surface, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text },
  filterInputs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterInput: { flexGrow: 1, flexBasis: '47%', backgroundColor: Colors.surface, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, paddingVertical: 9, color: Colors.text, fontSize: 12 },
  sortButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: Colors.surface },
  sortText: { color: Colors.text, fontSize: 12, fontWeight: '600' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterButton: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 20, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  filterButtonActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterText: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600' },
  filterTextActive: { color: Colors.surface },
  card: { padding: 16, backgroundColor: Colors.surface, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  lawyerName: { fontSize: 17, fontWeight: 'bold', color: Colors.text },
  specialization: { fontSize: 12, color: Colors.textSecondary, marginTop: 3 },
  status: { fontSize: 9, fontWeight: '700', color: Colors.primary },
  bidDetails: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, marginBottom: 8 },
  bidAmount: { fontSize: 16, fontWeight: '700', color: Colors.primary },
  rating: { fontSize: 14, fontWeight: 'bold', color: Colors.text },
  experience: { color: Colors.textSecondary, fontSize: 12, marginBottom: 6 },
  bio: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  message: { fontSize: 14, color: Colors.text, backgroundColor: Colors.background, padding: 12, borderRadius: 10, lineHeight: 20 },
  historyToggle: { color: Colors.primary, fontSize: 12, fontWeight: '700', marginTop: 10 },
  revision: { marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: Colors.background },
  revisionFee: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  revisionMessage: { color: Colors.textSecondary, fontSize: 12, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 12 },
  actionButton: { borderWidth: 1, borderColor: Colors.border, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  actionButtonActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  actionText: { color: Colors.primary, fontSize: 11, fontWeight: '700' },
  actionTextActive: { color: Colors.surface },
  acceptButton: { marginTop: 0, paddingVertical: 8 },
  compareButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: Colors.primary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  compareButtonDisabled: { opacity: 0.45 },
  compareButtonText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)', padding: 16 },
  compareModal: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, maxHeight: '85%' },
  compareHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  compareTitle: { color: Colors.text, fontSize: 18, fontWeight: '700' },
  closeText: { color: Colors.primary, fontWeight: '700' },
  compareCard: { width: 260, padding: 13, marginRight: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 12 },
  compareFee: { color: Colors.primary, fontWeight: '800', fontSize: 16, marginTop: 8 },
  compareDetail: { color: Colors.textSecondary, fontSize: 12, marginTop: 7 },
  compareMessage: { color: Colors.text, backgroundColor: Colors.background, fontSize: 12, lineHeight: 17, padding: 9, borderRadius: 8, marginTop: 8 },
  empty: { marginTop: 40, alignItems: 'center' },
  skeletonContainer: { paddingTop: 16 },
  footer: { textAlign: 'center', color: Colors.textSecondary, padding: 16 },
});
