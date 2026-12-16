import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Text, ActivityIndicator, ScrollView, Alert, TouchableOpacity } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../../../services/firebaseConfig';
import { CourtLevel, UserStatus } from '../../../types/models';
import {
  CONSULTATION_MODE_LABELS,
  COURT_LEVEL_LABELS,
  LAWYER_CONSULTATION_MODES,
  LAWYER_COURT_LEVELS,
  LAWYER_LANGUAGES,
} from '../../../constants/legalDomains';
import { publicLawyerProfileSchema } from '../../../types/schemas';
import { Avatar } from '../../../components/ui/Avatar';
import { Colors } from '../../../utils/Colors';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { useAuthStore } from '../../../store/authStore';
import { getLawyerVerificationStatusLabel, isVerifiedLawyer } from '../../../utils/userUtils';

export const PublicProfileScreen = () => {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const userId = route.params?.userId;
  const proposalContext = route.params?.proposalContext === true;
  const { user: currentUser } = useAuthStore();
  
  const [profile, setProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [isInitiating, setIsInitiating] = useState(false);
  const [profileUnavailable, setProfileUnavailable] = useState(false);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setProfile(null);
    setProfileUnavailable(false);

    const fetchProfile = async () => {
      try {
        const source = userId === currentUser?.id ? 'users' : 'public_profiles';
        const userDoc = await getDoc(doc(db, source, userId));
        if (userDoc.exists()) {
          const data = userDoc.data();
          
          if (data.role === 'lawyer') {
            const validStatuses: UserStatus[] = ['pending', 'under_review', 'more_info', 'verified', 'rejected', 'suspended'];
            const status: UserStatus = validStatuses.includes(data.status) ? data.status : 'pending';
            if (status !== 'verified' && currentUser?.id !== userDoc.id) {
              setProfileUnavailable(true);
              return;
            }

            // Validate & sanitize via strict public projection (Zero PII exposed)
            const rawPublic = {
              id: userDoc.id,
              displayName: data.displayName || 'Advocate',
              photoURL: data.photoURL || null,
              city: data.city || 'Pakistan',
              specialization: Array.isArray(data.specialization) ? data.specialization : [],
              rating: typeof data.rating === 'number' ? data.rating : 0,
              ratingCount: typeof data.ratingCount === 'number' ? data.ratingCount : 0,
              isPremium: Boolean(data.isPremium),
              discoveryScore: typeof data.discoveryScore === 'number' ? data.discoveryScore : 0,
              status,
              bio: typeof data.bio === 'string' ? data.bio.slice(0, 600) : undefined,
              professionalExperience:
                typeof data.professionalExperience === 'string'
                  ? data.professionalExperience.slice(0, 1200)
                  : undefined,
              education: typeof data.education === 'string' ? data.education.slice(0, 200) : undefined,
              languages: Array.isArray(data.languages)
                ? data.languages
                    .filter(
                      (language: unknown): language is string =>
                        typeof language === 'string' && LAWYER_LANGUAGES.some(option => option === language)
                    )
                    .slice(0, 8)
                : [],
              courtLevels: Array.isArray(data.courtLevels)
                ? data.courtLevels.filter(
                    (level: unknown): level is CourtLevel =>
                      typeof level === 'string' && LAWYER_COURT_LEVELS.some(option => option === level)
                  )
                : [],
              consultationModes: Array.isArray(data.consultationModes)
                ? data.consultationModes.filter(
                    (mode: unknown): mode is keyof typeof CONSULTATION_MODE_LABELS =>
                      typeof mode === 'string' && LAWYER_CONSULTATION_MODES.some(option => option === mode)
                  )
                : [],
            };

            const parsed = status === 'verified' ? publicLawyerProfileSchema.safeParse(rawPublic) : null;
            if (parsed?.success) {
              setProfile({ ...parsed.data, role: 'lawyer', createdAt: data.createdAt });
            } else {
              setProfile({ ...rawPublic, role: 'lawyer', createdAt: data.createdAt });
            }
          } else if (data.role === 'client') {
            // Client profile view (Sanitized: only name and join date)
            setProfile({
              id: userDoc.id,
              displayName: data.displayName || 'Client',
              photoURL: data.photoURL || null,
              role: 'client',
              status: data.status,
              createdAt: data.createdAt,
            });
          } else {
            setProfileUnavailable(true);
          }

          navigation.setOptions({ title: data.displayName || 'Profile' });
        } else {
          setProfileUnavailable(true);
        }
      } catch (e) {
        console.warn('Could not fetch public profile:', e);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [userId, navigation, currentUser?.id]);

  const handleStartConsultation = async () => {
    if (!currentUser) {
      Alert.alert('Sign In Required', 'Please sign in to start a consultation with this advocate.');
      return;
    }

    if (currentUser.id === profile?.id) {
      Alert.alert('Notice', 'You cannot initiate a consultation with your own profile.');
      return;
    }

    if (isInitiating) return; // Prevent duplicate rapid taps
    setIsInitiating(true);

    try {
      // Real-time liveness check: confirm advocate is still verified in Firestore
      const freshCheck = await getDoc(doc(db, 'public_profiles', profile.id));
      if (!freshCheck.exists() || freshCheck.data()?.status !== 'verified') {
        Alert.alert(
          'Advocate Unavailable',
          'This advocate is currently not accepting new consultations or their credentials are under review.'
        );
        setIsInitiating(false);
        return;
      }

      // Compute deterministic chat ID
      const [u1, u2] = [currentUser.id, profile.id].sort();
      const directChatId = `direct-${u1}-${u2}`;

      navigation.navigate('ChatRoom', {
        chatId: directChatId,
        chatTitle: `Advocate ${profile.displayName}`
      });
    } catch (err: any) {
      Alert.alert('Connection Error', 'Failed to initiate consultation. Please try again.');
    } finally {
      setIsInitiating(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.centerContainer}>
        <Ionicons name="person-remove-outline" size={48} color={Colors.textSecondary} />
        <Text style={styles.errorText}>
          {profileUnavailable ? 'This profile is not publicly available.' : 'User Profile Not Found'}
        </Text>
      </View>
    );
  }

  const isLawyer = profile.role === 'lawyer';

  return (
    <View style={styles.screenWrapper}>
      <ScrollView 
        style={styles.container} 
        contentContainerStyle={{ paddingBottom: isLawyer ? 100 : 30 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile Hero Header */}
        <View style={styles.header}>
          <View style={styles.avatarWrapper}>
            <Avatar seed={profile.id} size={90} imageUrl={profile.photoURL} style={styles.avatar} />
            {isLawyer && profile.status === 'verified' && (
              <View style={styles.verifiedBadgeCircle}>
                <Ionicons name="checkmark" size={14} color="#FFF" />
              </View>
            )}
          </View>

          <Text style={styles.name}>{profile.displayName || 'Unknown User'}</Text>
          <Text style={styles.role}>
            {isLawyer ? 'Advocate' : 'Client'}
          </Text>

          <View style={styles.badgeContainer}>
            {isLawyer ? (
              <View style={[
                styles.verifiedPill,
                profile.status === 'verified'
                  ? {}
                  : profile.status === 'rejected' || profile.status === 'suspended'
                    ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                    : { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }
              ]}>
                <Ionicons
                  name={profile.status === 'verified' ? 'shield-checkmark' : 'time-outline'}
                  size={14}
                  color={profile.status === 'verified' ? Colors.success : profile.status === 'rejected' || profile.status === 'suspended' ? Colors.error : '#B45309'}
                  style={{ marginRight: 4 }}
                />
                <Text style={[
                  styles.verifiedPillText,
                  profile.status === 'verified'
                    ? {}
                    : { color: profile.status === 'rejected' || profile.status === 'suspended' ? Colors.error : '#B45309' }
                ]}>
                  {getLawyerVerificationStatusLabel(profile.status)}
                </Text>
              </View>
            ) : (
              <View style={[styles.verifiedPill, { backgroundColor: '#F1F5F9', borderColor: Colors.border }]}>
                <Text style={[styles.verifiedPillText, { color: Colors.textSecondary }]}>Client</Text>
              </View>
            )}
          </View>

          {isLawyer && (
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={18} color="#EAB308" />
              <Text style={styles.ratingText}>
                {profile.rating > 0 ? profile.rating.toFixed(1) : 'New Advocate'}
              </Text>
              {profile.ratingCount > 0 && (
                <Text style={styles.reviewCountText}>
                  ({profile.ratingCount} client review{profile.ratingCount === 1 ? '' : 's'})
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Professional Details for Lawyers */}
        {isLawyer ? (
          <>
            <Card style={styles.card}>
              <Text style={styles.sectionTitle}>Legal Practice & Expertise</Text>
              <View style={styles.infoRow}>
                <Ionicons name="briefcase-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>Practice Areas</Text>
                  <Text style={styles.infoText}>
                    {profile.specialization && profile.specialization.length > 0 
                      ? profile.specialization.join(', ') 
                      : 'General Legal Practice'}
                  </Text>
                </View>
              </View>

              <View style={styles.infoRow}>
                <Ionicons name="location-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>Primary Practice City</Text>
                  <Text style={styles.infoText}>{profile.city || 'Pakistan'}</Text>
                </View>
              </View>

              {profile.bio && (
                <View style={styles.infoRow}>
                  <Ionicons name="person-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>About</Text>
                    <Text style={styles.infoText}>{profile.bio}</Text>
                  </View>
                </View>
              )}

              {profile.professionalExperience && (
                <View style={styles.infoRow}>
                  <Ionicons name="briefcase-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Professional Experience (Self-reported)</Text>
                    <Text style={styles.infoText}>{profile.professionalExperience}</Text>
                  </View>
                </View>
              )}

              {profile.education && (
                <View style={styles.infoRow}>
                  <Ionicons name="school-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Education &amp; Qualifications</Text>
                    <Text style={styles.infoText}>{profile.education}</Text>
                  </View>
                </View>
              )}

              {profile.languages?.length > 0 && (
                <View style={styles.infoRow}>
                  <Ionicons name="language-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Languages</Text>
                    <Text style={styles.infoText}>{profile.languages.join(', ')}</Text>
                  </View>
                </View>
              )}

              {profile.courtLevels?.length > 0 && (
                <View style={styles.infoRow}>
                  <Ionicons name="business-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Courts &amp; Forums</Text>
                    <Text style={styles.infoText}>
                      {profile.courtLevels.map((level: CourtLevel) => COURT_LEVEL_LABELS[level]).join(', ')}
                    </Text>
                  </View>
                </View>
              )}

              {profile.consultationModes?.length > 0 && (
                <View style={styles.infoRow}>
                  <Ionicons name="videocam-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Consultation Format</Text>
                    <Text style={styles.infoText}>
                      {profile.consultationModes
                        .map((mode: keyof typeof CONSULTATION_MODE_LABELS) => CONSULTATION_MODE_LABELS[mode])
                        .join(', ')}
                    </Text>
                  </View>
                </View>
              )}

              <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
                <Ionicons name="ribbon-outline" size={20} color={Colors.primary} style={styles.infoIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>Credential Status</Text>
                  <Text style={styles.infoText}>{getLawyerVerificationStatusLabel(profile.status)}</Text>
                </View>
              </View>
            </Card>

            <Card style={styles.card}>
              <Text style={styles.sectionTitle}>Client Protection & Privacy</Text>
              <View style={styles.infoRow}>
                <Ionicons name="lock-closed-outline" size={20} color={Colors.textSecondary} style={styles.infoIcon} />
                <Text style={styles.privacyNote}>
                  All discussions, case details, and consultations are protected by attorney-client confidentiality and encrypted within the Haqooq platform.
                </Text>
              </View>
            </Card>
          </>
        ) : (
          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>Client Information</Text>
            <View style={styles.infoRow}>
              <Ionicons name="calendar-outline" size={20} color={Colors.textSecondary} style={styles.infoIcon} />
              <Text style={styles.infoText}>
                {profile.createdAt
                  ? `Member since ${
                      typeof profile.createdAt.toDate === 'function'
                        ? profile.createdAt.toDate().getFullYear()
                        : new Date(profile.createdAt).getFullYear()
                    }`
                  : 'Haqooq client'}
              </Text>
            </View>
          </Card>
        )}
      </ScrollView>

      {/* Sticky Bottom Action Bar for Consultation */}
      {isLawyer && isVerifiedLawyer(profile) && currentUser?.id !== profile.id && !proposalContext && (
        <View style={styles.bottomBar}>
          <Button
            title="Start Direct Consultation"
            icon="chatbubble-ellipses-outline"
            onPress={handleStartConsultation}
            isLoading={isInitiating}
            style={styles.consultButton}
            textStyle={{ fontSize: 15, fontWeight: '700' }}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 24,
  },
  errorText: {
    fontSize: 16,
    color: Colors.error,
    marginTop: 8,
  },
  header: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: 12,
  },
  avatar: {
    borderWidth: 2,
    borderColor: Colors.border,
  },
  verifiedBadgeCircle: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: Colors.success,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFF',
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 4,
    textAlign: 'center',
  },
  role: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 10,
    textAlign: 'center',
  },
  badgeContainer: {
    marginBottom: 10,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  verifiedPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  ratingText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    marginLeft: 5,
  },
  reviewCountText: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginLeft: 4,
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  infoIcon: {
    marginRight: 12,
    marginTop: 2,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  infoText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
    lineHeight: 20,
  },
  privacyNote: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -4 },
  },
  consultButton: {
    height: 48,
    borderRadius: 10,
  }
});
