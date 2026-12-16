import React, { useEffect, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore';
import { submitLawyerVerification, uploadFile } from '../../../services/blobService';
import { db } from '../../../services/firebaseConfig';
import { useAuthStore } from '../../../store/authStore';
import { logoutUser } from '../../auth/services/authService';
import { BAR_COUNCILS } from '../../../constants/barCouncils';
import { Button } from '../../../components/ui/Button';

export const PendingApprovalScreen = () => {
  const { user, logout } = useAuthStore();
  const [application, setApplication] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [barCouncil, setBarCouncil] = useState(user?.barCouncil || '');
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber || '');
  const [courtLevel, setCourtLevel] = useState('');
  const [enrollmentDate, setEnrollmentDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [relativeName, setRelativeName] = useState('');
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [declared, setDeclared] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    const stopIntent = onSnapshot(doc(db, 'registration_intents', user.id), snapshot => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      setBarCouncil(current => current || data.barCouncil || '');
      setLicenseNumber(current => current || data.licenseNumber || '');
    }, error => console.error('Could not load the registration intent:', error));
    const stop = onSnapshot(doc(db, 'lawyer_verifications', user.id), snapshot => {
      const data = snapshot.exists() ? snapshot.data() : null;
      setApplication(data);
      if (data) {
        setFullName(data.fullName || ''); setBarCouncil(current => data.barCouncil || current);
        setLicenseNumber(current => data.licenseNumber || current); setCourtLevel(data.courtLevel || '');
        setEnrollmentDate(data.enrollmentDate || ''); setExpiryDate(data.expiryDate || '');
        setRelativeName(data.relativeName || '');
      }
      setLoading(false);
    }, () => { setLoading(false); Alert.alert('Unable to load application', 'Check your connection and reopen this screen.'); });
    const stopHistory = onSnapshot(
      query(collection(db, 'lawyer_verifications', user.id, 'history'), orderBy('createdAt', 'desc'), limit(10)),
      snapshot => setHistory(snapshot.docs.map(event => ({ id: event.id, ...event.data() }))),
      error => console.error('Could not load verification history:', error)
    );
    return () => { stopIntent(); stop(); stopHistory(); };
  }, [user?.id]);

  const chooseFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (result.canceled) return;
    const selected = result.assets[0];
    if (selected.size != null && selected.size >= 10 * 1024 * 1024) {
      Alert.alert('File too large', 'Choose a PDF or image under 10 MB.'); return;
    }
    setFile(selected);
  };

  const saveDraft = async () => {
    if (!user || saving) return;
    if (licenseNumber && !/^[0-9]{1,100}$/.test(licenseNumber)) { Alert.alert('Check license number', 'Use digits only.'); return; }
    try {
      setSaving(true);
      await setDoc(doc(db, 'lawyer_verifications', user.id), {
        fullName: fullName.trim(), barCouncil, licenseNumber: licenseNumber.trim(), courtLevel,
        enrollmentDate, expiryDate, relativeName: relativeName.trim(), status: 'draft'
      }, { merge: true });
      Alert.alert('Draft saved', 'Upload the document when you submit your application.');
    } catch (error: any) { Alert.alert('Unable to save draft', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  };

  const submit = async () => {
    if (!user || saving) return;
    if (!fullName.trim() || !barCouncil || !licenseNumber.trim() || !courtLevel || !declared) {
      Alert.alert('Complete your application', 'Enter the required details and accept the declaration.'); return;
    }
    if (!/^[0-9]{1,100}$/.test(licenseNumber)) { Alert.alert('Check license number', 'Use digits only.'); return; }
    const validDate = (value: string) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0, 10) === value);
    try {
      if (!validDate(enrollmentDate) || !validDate(expiryDate) || (enrollmentDate && expiryDate && expiryDate < enrollmentDate)) {
        Alert.alert('Check dates', 'Enter valid dates as YYYY-MM-DD. Expiry must be after enrollment.'); return;
      }
    } catch { Alert.alert('Check dates', 'Enter valid dates as YYYY-MM-DD.'); return; }
    if (user.status === 'rejected' && !file) {
      Alert.alert('Replacement required', 'Choose a new license document to replace the rejected one.'); return;
    }
    if (!file && !application?.documentPath) { Alert.alert('License required', 'Choose your license document.'); return; }
    try {
      setSaving(true);
      let documentPath = application?.documentPath || '';
      if (file) {
        const mime = file.mimeType || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
        if (mime !== 'application/pdf' && !mime.startsWith('image/')) throw new Error('Choose a PDF or image.');
        const blob = await (await fetch(file.uri)).blob();
        if (blob.size >= 10 * 1024 * 1024) throw new Error('Choose a file under 10 MB.');
        const uploaded = await uploadFile('license', blob, mime);
        documentPath = uploaded.pathname;
      }
      const result = await submitLawyerVerification({
        fullName: fullName.trim(), barCouncil, licenseNumber: licenseNumber.trim(), courtLevel,
        enrollmentDate, expiryDate, relativeName: relativeName.trim(), documentPath, declaration: true
      });
      void deleteDoc(doc(db, 'registration_intents', user.id)).catch(error => {
        console.error('Could not clear the registration intent after verification submission:', error);
      });
      setFile(null);
      Alert.alert(
        result.cleanupWarning ? 'Application submitted with a cleanup warning' : 'Application submitted',
        result.cleanupWarning || 'Your license is now under review.'
      );
    } catch (error: any) {
      Alert.alert('Unable to submit', error.message || 'Please try again.');
    }
    finally { setSaving(false); }
  };

  const select = (title: string, value: string, options: readonly { label: string; value: string }[], onSelect: (v: string) => void) => (
    <View><Text style={styles.label}>{title}</Text>
      {options.map(option => <TouchableOpacity key={option.value} style={styles.option} accessibilityRole="radio"
        accessibilityState={{ selected: value === option.value }} onPress={() => onSelect(option.value)}>
        <Text style={styles.optionText}>{value === option.value ? '◉' : '○'} {option.label}</Text>
      </TouchableOpacity>)}</View>
  );
  const field = (label: string, value: string, onChangeText: (s: string) => void, placeholder?: string) => (
    <View><Text style={styles.label}>{label}</Text><TextInput style={styles.input} accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} editable={!saving} /></View>
  );

  if (!user) return null;
  return <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>Lawyer verification</Text>
    <Text style={styles.title}>License verification application</Text>
    <Text style={styles.description}>Submit your details and license for a manual review. Marketplace access begins after approval.</Text>
    {loading ? <Text>Loading your application…</Text> : user.status === 'suspended' ?
      <Text style={styles.notice}>Your account is suspended. Contact support for assistance.</Text> :
      user.status === 'under_review' ? <Text style={styles.notice}>Your application is under review. We will update your account after the review.</Text> : <>
        {(user.status === 'rejected' || user.status === 'more_info') && <Text style={styles.notice}>
          {user.status === 'more_info' ? 'More information required. ' : 'Application rejected. '}
          {application?.reviewReason || user.rejectionReason || 'Please check your details and resubmit.'}
          {user.status === 'rejected' ? ' A new license file is required.' : ''}
        </Text>}
        {history.length > 0 && <View style={styles.history}>
          <Text style={styles.heading}>Verification history</Text>
          {history.map(event => <View key={event.id} style={styles.historyItem}>
            <Text style={styles.historyTitle}>{String(event.type || 'verification update').replaceAll('_', ' ')}</Text>
            {event.reason ? <Text style={styles.description}>{event.reason}</Text> : null}
            <Text style={styles.historyDate}>{event.createdAt ? new Date(event.createdAt).toLocaleString() : ''}</Text>
          </View>)}
        </View>}
        <Text style={styles.heading}>Lawyer and license details</Text>
        {field('Full name as shown on license *', fullName, setFullName)}
        {select('Bar Council *', barCouncil, BAR_COUNCILS.map(c => ({ label: c, value: c })), setBarCouncil)}
        <View><Text style={styles.label}>Enrollment or license number *</Text><TextInput style={styles.input} accessibilityLabel="Enrollment or license number" value={licenseNumber} onChangeText={text => setLicenseNumber(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={100} editable={!saving} /></View>
        {select('Court enrollment level *', courtLevel, [{ label: 'Lower court', value: 'lower_court' }, { label: 'High Court', value: 'high_court' }, { label: 'Supreme Court', value: 'supreme_court' }], setCourtLevel)}
        {field('Enrollment date (optional)', enrollmentDate, setEnrollmentDate, 'YYYY-MM-DD')}
        {field('License expiry date (optional)', expiryDate, setExpiryDate, 'YYYY-MM-DD')}
        {field('Father’s or husband’s name (optional)', relativeName, setRelativeName)}
        <Text style={styles.heading}>License document</Text>
        <Text style={styles.description}>{user.status === 'rejected' ? 'Select a new PDF or image under 10 MB; the rejected file cannot be reused.' : 'PDF or image under 10 MB.'}</Text>
        <Button title={file ? file.name : application?.documentPath ? 'Replace submitted document' : 'Choose license document'} variant="outline" onPress={chooseFile} disabled={saving} />
        <TouchableOpacity style={styles.option} accessibilityRole="checkbox" accessibilityState={{ checked: declared }} onPress={() => setDeclared(!declared)}>
          <Text style={styles.optionText}>{declared ? '☑' : '☐'} I confirm these details and the license belong to me and are accurate. Haqooq may contact the relevant Bar Council.</Text>
        </TouchableOpacity>
        <Button title="Submit for review" onPress={submit} isLoading={saving} />
        <Button title="Save draft" variant="outline" onPress={saveDraft} disabled={saving} />
      </>}
    <Button title="Sign out" variant="outline" onPress={async () => { await logoutUser(); logout(); }} />
  </ScrollView></SafeAreaView>;
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 24, gap: 14 },
  eyebrow: { fontSize: 14, fontWeight: '700', color: '#1A365D' },
  title: { fontSize: 25, fontWeight: '700', color: '#0F172A' },
  description: { fontSize: 14, color: '#475569', lineHeight: 21 },
  notice: { backgroundColor: '#EFF6FF', color: '#1E3A8A', padding: 16, borderRadius: 12 },
  history: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, gap: 8 },
  historyItem: { borderLeftWidth: 2, borderLeftColor: '#CBD5E1', paddingLeft: 10, paddingVertical: 4, gap: 2 },
  historyTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A', textTransform: 'capitalize' },
  historyDate: { fontSize: 12, color: '#64748B' },
  heading: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginTop: 10 },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 6 },
  input: { minHeight: 50, backgroundColor: '#fff', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, color: '#0F172A' },
  option: { paddingVertical: 10, minHeight: 42 },
  optionText: { fontSize: 14, color: '#334155', lineHeight: 21 },
});

