import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../../../services/firebaseConfig';
import { updateCase } from '../services/caseService';
import { LegalCase } from '../../../types/models';
import { useAuthStore } from '../../../store/authStore';
import { Colors } from '../../../utils/Colors';
import { Typography } from '../../../utils/Typography';
import { Button } from '../../../components/ui/Button';
import { SkeletonCard } from '../../../components/ui/SkeletonCard';
import { RateLawyerModal } from '../components/RateLawyerModal';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Avatar } from '../../../components/ui/Avatar';
import { CaseResolutionActions } from '../../shared/components/CaseResolutionActions';

interface Props {
  navigation: any;
}

export const ActiveCasesScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuthStore();
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [ratingCaseId, setRatingCaseId] = useState<string | null>(null);
  const [ratingLawyerId, setRatingLawyerId] = useState<string | null>(null);
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editCity, setEditCity] = useState('');
  const [savingCase, setSavingCase] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'cases'),
      where('clientId', '==', user.id)
    );

    const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
      const caseData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as LegalCase[];
      
      // Sort by creation date descending
      caseData.sort((a, b) => b.createdAt - a.createdAt);
      setCases(caseData);
      
      // Stop the skeleton loader immediately so the UI doesn't hang waiting for server cache invalidation
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  const handleListingAction = (item: LegalCase, action: 'pause' | 'resume' | 'cancel') => {
    if (action === 'cancel') {
      Alert.alert(
        'Cancel listing?',
        'Pending proposals will be closed and this listing cannot be reopened.',
        [
          { text: 'Keep listing', style: 'cancel' },
          {
            text: 'Cancel listing',
            style: 'destructive',
            onPress: async () => {
              try {
                await updateCase(item.id, action);
                Alert.alert('Listing cancelled', 'Existing proposals are now closed.');
              } catch (error) {
                Alert.alert('Could not update listing', error instanceof Error ? error.message : 'Please try again.');
              }
            },
          },
        ]
      );
      return;
    }
    void updateCase(item.id, action)
      .then(() => Alert.alert('Listing updated', action === 'pause' ? 'No new proposals can be submitted while paused.' : 'The listing is open for proposals again.'))
      .catch((error) => Alert.alert('Could not update listing', error instanceof Error ? error.message : 'Please try again.'));
  };

  const openEditCase = (item: LegalCase) => {
    setEditingCase(item);
    setEditTitle(item.title);
    setEditDescription(item.description);
    setEditCategory(item.category);
    setEditCity(item.jurisdictionCity || item.city || '');
  };

  const saveCaseEdit = async () => {
    if (!editingCase) return;
    if (editTitle.trim().length < 10 || editTitle.trim().length > 100 ||
      editDescription.trim().length < 25 || editDescription.trim().length > 2500 ||
      !editCategory.trim() || !editCity.trim()) {
      Alert.alert('Check listing details', 'Use a title of 10–100 characters, a description of 25–2,500 characters, and enter a practice area and city.');
      return;
    }
    setSavingCase(true);
    try {
      await updateCase(editingCase.id, 'edit', {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory.trim(),
        city: editCity.trim(),
      });
      setEditingCase(null);
      Alert.alert('Listing updated', 'Your case details have been saved.');
    } catch (error) {
      Alert.alert('Could not update listing', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingCase(false);
    }
  };

  const renderTimeline = (c: LegalCase) => {
    return (
      <View style={styles.timelineContainer}>
        {c.timeline.map((event, index) => (
          <View key={event.id} style={styles.timelineEvent}>
            <View style={styles.timelineDot} />
            {index !== c.timeline.length - 1 && <View style={styles.timelineLine} />}
            <View style={styles.timelineContent}>
               <Text style={styles.timelineTitle}>{event.title}</Text>
               <Text style={styles.timelineDate}>{new Date(event.date).toLocaleDateString()}</Text>
               {event.description && <Text style={styles.timelineDesc}>{event.description}</Text>}
            </View>
          </View>
        ))}
      </View>
    );
  };

  const renderCase = ({ item }: { item: LegalCase }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{item.title}</Text>
        <View style={[styles.statusBadge, item.status === 'active' ? styles.statusActive : item.status === 'open' ? styles.statusOpen : styles.statusOther]}>
          <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
        </View>
      </View>
      <Text style={styles.categoryText}>{item.category}</Text>

      {item.status === 'active' && item.assignedLawyerId && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
          <Avatar seed={item.assignedLawyerId} size={32} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 14, color: Colors.textSecondary, fontWeight: '500' }}>Assigned Lawyer Attached</Text>
        </View>
      )}

      {item.status !== 'open' && item.status !== 'paused' && (
        <View style={styles.cardFooter}>
          <Button
            title="Proposal history"
            variant="outline"
            onPress={() => navigation.navigate('Proposals', { caseId: item.id, caseTitle: item.title })}
          />
        </View>
      )}

      <Text style={styles.sectionHeader}>Case Timeline</Text>
      {renderTimeline(item)}

      {(item.status === 'open' || item.status === 'paused') && (
        <View style={styles.cardFooter}>
          <Button 
            title={typeof item.pendingProposalCount === 'number' ? `View Proposals (${item.pendingProposalCount})` : 'View Proposals'}
            onPress={() => navigation.navigate('Proposals', { caseId: item.id, caseTitle: item.title })}
            variant="primary"
          />
          <View style={styles.listingActions}>
            <Button title="Edit" variant="outline" onPress={() => openEditCase(item)} style={{ flex: 1 }} />
            <Button
              title={item.status === 'open' ? 'Pause' : 'Resume'}
              variant="outline"
              onPress={() => handleListingAction(item, item.status === 'open' ? 'pause' : 'resume')}
              style={{ flex: 1 }}
            />
            <Button title="Cancel" variant="outline" onPress={() => handleListingAction(item, 'cancel')} style={{ flex: 1 }} />
          </View>
        </View>
      )}

      {item.status === 'active' && item.assignedLawyerId && (
        <View style={styles.cardFooter}>
          <View style={{ width: '100%' }}>
            <Button 
              title="Chat Lawyer" 
              icon="chatbubble-ellipses-outline"
              onPress={() => navigation.navigate('SharedChat', { 
                screen: 'ChatRoom', 
                params: { 
                  chatId: item.chatId || item.id,
                  caseId: item.id, 
                  chatTitle: item.title || 'Case Discussion' 
                } 
              })}
              variant="outline"
              style={{ width: '100%', height: 48, paddingHorizontal: 12 }}
            />
            <CaseResolutionActions legalCase={item} currentUserId={user?.id || ''} />
          </View>
        </View>
      )}

      {item.status === 'closed' && (
        <View style={styles.cardFooter}>
          {!item.hasBeenRated && item.assignedLawyerId ? (
            <Button
              title="Rate Your Lawyer"
              onPress={() => { setRatingCaseId(item.id); setRatingLawyerId(item.assignedLawyerId!); }}
              variant="primary"
            />
          ) : (
            <Text style={{color: Colors.success, fontWeight: 'bold', textAlign: 'center', flex: 1}}>
              Case Closed • Rated
            </Text>
          )}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      {ratingCaseId && ratingLawyerId && (
        <RateLawyerModal
          visible={!!ratingCaseId}
          caseId={ratingCaseId}
          lawyerId={ratingLawyerId}
          clientId={user?.id || ''}
          onClose={() => { setRatingCaseId(null); setRatingLawyerId(null); }}
          onSuccess={() => { setRatingCaseId(null); setRatingLawyerId(null); }}
        />
      )}
      <Modal visible={editingCase !== null} transparent animationType="slide" onRequestClose={() => setEditingCase(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.editModal}>
            <Text style={styles.editHeading}>Edit case listing</Text>
            <TextInput value={editTitle} onChangeText={setEditTitle} maxLength={100} placeholder="Title" style={styles.editInput} />
            <TextInput value={editDescription} onChangeText={setEditDescription} multiline maxLength={2500} placeholder="Description" style={[styles.editInput, styles.editDescription]} />
            <TextInput value={editCategory} onChangeText={setEditCategory} maxLength={100} placeholder="Practice area" style={styles.editInput} />
            <TextInput value={editCity} onChangeText={setEditCity} maxLength={100} placeholder="City" style={styles.editInput} />
            <View style={styles.editActions}>
              <Button title="Cancel" variant="outline" onPress={() => setEditingCase(null)} style={{ flex: 1 }} />
              <Button title="Save changes" onPress={() => void saveCaseEdit()} disabled={savingCase} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
      <FlatList
        data={cases}
        keyExtractor={item => item.id}
        renderItem={renderCase}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyContainer}>
              <Text style={Typography.body}>You have no active or completed cases yet.</Text>
              <Button title="Post a New Case" onPress={() => navigation.navigate('Home')} style={{marginTop: 16}}/>
            </View>
          ) : (
            <View style={styles.skeletonContainer}>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          )
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContainer: { padding: 16 },
  card: {
    backgroundColor: Colors.surface,
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: Colors.text, flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  statusOpen: { backgroundColor: '#E0F2F1' },
  statusActive: { backgroundColor: '#E3F2FD' },
  statusOther: { backgroundColor: '#F1F5F9' },
  statusText: { fontSize: 10, fontWeight: 'bold', color: Colors.primary },
  categoryText: { fontSize: 14, color: Colors.textSecondary, marginBottom: 16 },
  sectionHeader: { fontSize: 16, fontWeight: '600', color: Colors.text, marginBottom: 12 },
  timelineContainer: { paddingLeft: 8 },
  timelineEvent: { flexDirection: 'row', marginBottom: 16 },
  timelineDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.primary, marginTop: 4, zIndex: 2 },
  timelineLine: { position: 'absolute', left: 5, top: 16, bottom: -16, width: 2, backgroundColor: Colors.border, zIndex: 1 },
  timelineContent: { marginLeft: 16, flex: 1 },
  timelineTitle: { fontSize: 14, fontWeight: 'bold', color: Colors.text },
  timelineDate: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  timelineDesc: { fontSize: 13, color: Colors.text, marginTop: 4 },
  cardFooter: { marginTop: 16, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 16 },
  listingActions: { flexDirection: 'row', gap: 6, marginTop: 8 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  editModal: { backgroundColor: Colors.surface, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  editHeading: { color: Colors.text, fontSize: 18, fontWeight: '800', marginBottom: 14 },
  editInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, marginBottom: 10 },
  editDescription: { minHeight: 100, textAlignVertical: 'top' },
  editActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  emptyContainer: { alignItems: 'center', marginTop: 40 },
  skeletonContainer: { flex: 1, padding: 16 }
});
