import React, { useState, useEffect, useRef } from 'react';
import {
  View, StyleSheet, TextInput, Text, Alert, AccessibilityInfo,
  TouchableOpacity, ActivityIndicator, KeyboardAvoidingView,
  Platform, TouchableWithoutFeedback, Keyboard, ScrollView, Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthStore } from '../../../store/authStore';
import { registerUser, signInWithGoogleCredential } from '../services/authService';
import { UserRole } from '../../../types/models';
import { GoogleSignin, statusCodes, isErrorWithCode } from '@react-native-google-signin/google-signin';
import { Ionicons } from '@expo/vector-icons';
import { handleAuthError } from '../../../utils/authErrorHandler';
import { CITIES, CANONICAL_PRACTICE_AREAS, PracticeArea } from '../../../constants/legalDomains';
import { BAR_COUNCILS } from '../../../constants/barCouncils';
import { KeyboardAwareScrollView, KeyboardAwareTextInput } from '../../../components/ui/KeyboardAwareScrollView';

export const RegisterScreen = ({ navigation }: any) => {
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [barCouncil, setBarCouncil] = useState('');
  const [councilPickerOpen, setCouncilPickerOpen] = useState(false);
  const [licenseNumber, setLicenseNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('client');
  const [city, setCity] = useState('');
  const [specialization, setSpecialization] = useState<PracticeArea[]>([]);
  const [isLocalLoading, setIsLocalLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [method, setMethod] = useState<'email' | 'google'>('email');
  const [step, setStep] = useState(0);
  const [sameNumber, setSameNumber] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refs = useRef<Record<string, TextInput | null>>({});
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => { if (sameNumber) setWhatsapp(phone); }, [phone, sameNumber]);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const { setUser } = useAuthStore();

  const toggleSpecialization = (area: PracticeArea) => {
    if (specialization.includes(area)) {
      setSpecialization(specialization.filter(item => item !== area));
      return;
    }
    if (specialization.length >= 5) {
      Alert.alert('Selection Limit', 'You can select up to 5 practice areas.');
      return;
    }
    setSpecialization([...specialization, area]);
  };

  const validate = (account: boolean, professional: boolean) => {
    const next: Record<string, string> = {};
    const validNumber = (value: string) => /^03[0-9]{9}$/.test(value.trim());
    if (account && method === 'email') {
      if (!displayName.trim()) next.displayName = 'Enter your full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\s\S]{8,}$/.test(password)) next.password = 'Use 8 or more characters with uppercase, lowercase and a number.';
      if (password !== confirmPassword) next.confirmPassword = 'Passwords do not match.';
    }
    if (account && !validNumber(phone)) next.phone = 'Enter an 11-digit mobile number starting with 03.';
    if (account && !validNumber(whatsapp)) next.whatsapp = 'Enter an 11-digit WhatsApp number starting with 03.';
    if (professional && role === 'lawyer') {
      if (!barCouncil) next.barCouncil = 'Select your Bar Council.';
      if (!/^[0-9]{1,100}$/.test(licenseNumber)) next.licenseNumber = 'Enter your enrollment or license number using digits only.';
      if (!city) next.city = 'Select your primary practice city.';
      if (!specialization.length) next.specialization = 'Select at least one practice area.';
    }
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      AccessibilityInfo.announceForAccessibility(next[first]);
      if (refs.current[first]) refs.current[first]?.focus();
      else scrollRef.current?.scrollToEnd({ animated: true });
      return false;
    }
    return true;
  };

  const handleGoogleRegisterBtn = async () => {
    try {
      setIsGoogleLoading(true);
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const userInfo = await GoogleSignin.signIn();
      const idToken = userInfo.data?.idToken;

      if (idToken) {
        const profile = await signInWithGoogleCredential(
          idToken, 
          role, 
          true,
          { city: city || undefined, specialization: role === 'lawyer' ? specialization : [], phone: phone.trim(), whatsapp: whatsapp.trim(), ...(role === 'lawyer' ? { barCouncil: barCouncil.trim(), licenseNumber: licenseNumber.trim() } : {}) }
        );
        setUser(profile);
      } else {
        throw new Error('Google Sign-In failed to return an ID token.');
      }
    } catch (error: any) {
      if (isErrorWithCode(error)) {
        if (error.code === statusCodes.SIGN_IN_CANCELLED) return;
        if (error.code === statusCodes.IN_PROGRESS) {
          Alert.alert('Please Wait', 'Sign in is already in progress.');
          return;
        }
        if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          Alert.alert('Google Play Services', 'Google Play Services are not available or outdated.');
          return;
        }
      }
      Alert.alert("Google Auth Error", handleAuthError(error));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleRegister = async () => {
    if (role === 'lawyer' && step === 0) {
      if (validate(true, false)) { Keyboard.dismiss(); setStep(1); scrollRef.current?.scrollTo({ y: 0, animated: true }); }
      return;
    }
    if (!validate(role !== 'lawyer', true)) return;
    if (method === 'google') { await handleGoogleRegisterBtn(); return; }

    try {
      Keyboard.dismiss();
      setIsLocalLoading(true);
      const profile = await registerUser(
        email, 
        password, 
        role, 
        displayName,
        city || undefined,
        role === 'lawyer' ? specialization : undefined,
        { phone: phone.trim(), whatsapp: whatsapp.trim(), ...(role === 'lawyer' ? { barCouncil: barCouncil.trim(), licenseNumber: licenseNumber.trim() } : {}) }
      );
      setUser(profile);
    } catch (error: any) {
      Alert.alert("Registration Failed", handleAuthError(error));
    } finally {
      setIsLocalLoading(false);
    }
  };

  const isLoading = isLocalLoading || isGoogleLoading;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAwareScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        extraScrollHeight={50}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={{ flex: 1 }}>
            {/* Header Section */}
            <View style={styles.headerContainer}>
              <Text style={styles.title}>Create Account</Text>
              <Text style={styles.subtitle}>Join Haqooq to get started</Text>
            </View>

            {/* Role Selection */}
            <View style={styles.roleWrapper}>
              <Text style={styles.roleLabel}>I am signing up as a:</Text>
              <View style={styles.roleContainer}>
                <TouchableOpacity
                  style={[styles.roleButton, role === 'client' && styles.roleActive, isLoading && { opacity: 0.7 }]}
                  accessibilityRole="radio" accessibilityState={{ selected: role === 'client', disabled: isLoading }}
                  onPress={() => { if (!isLoading) { setRole('client'); setStep(0); setErrors({}); } }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="person-outline" size={20} color={role === 'client' ? '#fff' : '#64748B'} style={styles.roleIcon} />
                  <Text style={role === 'client' ? styles.roleTextActive : styles.roleText}>Client</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.roleButton, role === 'lawyer' && styles.roleActive, isLoading && { opacity: 0.7 }]}
                  accessibilityRole="radio" accessibilityState={{ selected: role === 'lawyer', disabled: isLoading }}
                  onPress={() => { if (!isLoading) { setRole('lawyer'); setStep(0); setErrors({}); } }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="briefcase-outline" size={20} color={role === 'lawyer' ? '#fff' : '#64748B'} style={styles.roleIcon} />
                  <Text style={role === 'lawyer' ? styles.roleTextActive : styles.roleText}>Lawyer</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Form Section */}
            <View style={styles.formContainer}>
              {role === 'lawyer' && <Text style={styles.sectionTitle}>{step === 0 ? 'Step 1 of 2 ? Account and contact' : 'Step 2 of 2 ? Professional details'}</Text>}
              {(role !== 'lawyer' || step === 0) && <>
                <Text style={styles.sectionTitle}>Account details</Text>
                <View style={styles.roleContainer}>
                  {(['email', 'google'] as const).map(option => (
                    <TouchableOpacity key={option} style={[styles.roleButton, method === option && styles.roleActive]}
                      accessibilityRole="radio" accessibilityState={{ selected: method === option }}
                      onPress={() => { setMethod(option); setErrors({}); }} disabled={isLoading}>
                      <Text style={method === option ? styles.roleTextActive : styles.roleText}>{option === 'email' ? 'Email' : 'Google'}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {method === 'email' ? <>
                  <Text style={styles.label}>Full legal name</Text>
                  <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.displayName = node; }} accessibilityLabel="Full legal name" style={styles.input} value={displayName} onChangeText={setDisplayName} autoCapitalize="words" autoComplete="name" editable={!isLoading} /></View>
                  {errors.displayName && <Text style={styles.errorText}>{errors.displayName}</Text>}
                  <Text style={styles.label}>Email address</Text>
                  <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.email = node; }} accessibilityLabel="Email address" style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!isLoading} /></View>
                  {errors.email && <Text style={styles.errorText}>{errors.email}</Text>}
                  <Text style={styles.label}>Password</Text>
                  <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.password = node; }} accessibilityLabel="Password" style={styles.input} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoComplete="new-password" editable={!isLoading} />
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword(!showPassword)}><Ionicons name={showPassword ? 'eye-outline' : 'eye-off-outline'} size={22} /></TouchableOpacity></View>
                  <Text style={styles.helperText}>At least 8 characters, including uppercase, lowercase and a number.</Text>
                  {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}
                  <Text style={styles.label}>Re-type password</Text>
                  <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.confirmPassword = node; }} accessibilityLabel="Confirm password" style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showConfirmPassword} editable={!isLoading} />
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} onPress={() => setShowConfirmPassword(!showConfirmPassword)}><Ionicons name={showConfirmPassword ? 'eye-outline' : 'eye-off-outline'} size={22} /></TouchableOpacity></View>
                  {errors.confirmPassword && <Text style={styles.errorText}>{errors.confirmPassword}</Text>}
                </> : <Text style={styles.helperText}>You will choose your Google account after entering your details.</Text>}
                <Text style={styles.sectionTitle}>Contact details</Text>
                <Text style={styles.label}>Phone number</Text>
                <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.phone = node; }} accessibilityLabel="Phone number" style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="03XXXXXXXXX" editable={!isLoading} /></View>
                <Text style={styles.helperText}>Enter 11 digits starting with 03.</Text>
                {errors.phone && <Text style={styles.errorText}>{errors.phone}</Text>}
                <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: sameNumber }} onPress={() => setSameNumber(!sameNumber)} disabled={isLoading} style={styles.checkRow}>
                  <Ionicons name={sameNumber ? 'checkbox' : 'square-outline'} size={22} color="#1A365D" /><Text style={styles.checkText}>WhatsApp number is the same as my phone</Text>
                </TouchableOpacity>
                <Text style={[styles.label, sameNumber && styles.disabledLabel]}>WhatsApp number</Text>
                <View style={[styles.inputContainer, sameNumber && styles.inputDisabled]}><KeyboardAwareTextInput ref={node => { refs.current.whatsapp = node; }} accessibilityLabel="WhatsApp number" accessibilityState={{ disabled: isLoading || sameNumber }} style={[styles.input, sameNumber && styles.disabledLabel]} value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="03XXXXXXXXX" editable={!isLoading && !sameNumber} /></View>
                {errors.whatsapp && <Text style={styles.errorText}>{errors.whatsapp}</Text>}
              </>}
              {(role !== 'lawyer' || step === 1) && <>
                {role === 'lawyer' && <>
                  <Text style={styles.sectionTitle}>Professional details</Text>
                  <Text style={styles.label}>Bar Council</Text>
                  <TouchableOpacity style={styles.inputContainer} accessibilityRole="button" accessibilityLabel="Bar Council" accessibilityHint="Select your Bar Council" onPress={() => setCouncilPickerOpen(true)} disabled={isLoading}>
                    <Text style={[styles.input, styles.selectText, !barCouncil && styles.selectPlaceholder]}>{barCouncil || 'Select your Bar Council'}</Text>
                    <Ionicons name="chevron-down" size={20} color="#64748B" />
                  </TouchableOpacity>
                  {errors.barCouncil && <Text style={styles.errorText}>{errors.barCouncil}</Text>}
                  <Text style={styles.label}>Enrollment / license number</Text>
                  <View style={styles.inputContainer}><KeyboardAwareTextInput ref={node => { refs.current.licenseNumber = node; }} accessibilityLabel="Enrollment or license number" style={styles.input} value={licenseNumber} onChangeText={text => setLicenseNumber(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={100} editable={!isLoading} /></View>
                  {errors.licenseNumber && <Text style={styles.errorText}>{errors.licenseNumber}</Text>}
                </>}
              {role === 'lawyer' ? (
                <View style={styles.lawyerSetupContainer}>
                  <Text style={styles.sectionTitle}>Lawyer Details</Text>
                  
                  <Text style={styles.label}>Primary Practice City</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                    {CITIES.map((c) => (
                      <TouchableOpacity
                        key={c}
                        style={[styles.chip, city === c && styles.chipActive]}
                        accessibilityRole="radio" accessibilityState={{ selected: city === c }}
                        onPress={() => setCity(c)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.chipText, city === c && styles.chipTextActive]}>{c}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {errors.city && <Text accessibilityRole="alert" style={styles.errorText}>{errors.city}</Text>}
                  <Text style={styles.label}>Practice Areas (choose 1 to 5)</Text>
                  <Text style={styles.helperText}>{specialization.length}/5 selected</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                    {CANONICAL_PRACTICE_AREAS.map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.chip, specialization.includes(cat) && styles.chipActive]}
                        accessibilityRole="checkbox" accessibilityState={{ checked: specialization.includes(cat) }}
                        onPress={() => toggleSpecialization(cat)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.chipText, specialization.includes(cat) && styles.chipTextActive]}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  {errors.specialization && <Text accessibilityRole="alert" style={styles.errorText}>{errors.specialization}</Text>}
                  <Text style={styles.helperText}>
                    After signup, upload your Bar Council license or enrollment certificate for review.
                    Lawyer accounts remain pending until credentials are approved.
                  </Text>
                </View>
              ) : (
                <View style={styles.lawyerSetupContainer}>
                  <Text style={styles.sectionTitle}>Client Location</Text>
                  <Text style={styles.label}>City (optional)</Text>
                  <Text style={styles.helperText}>Used to prefill the location when you post a case.</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                    {CITIES.map((c) => (
                      <TouchableOpacity
                        key={c}
                        style={[styles.chip, city === c && styles.chipActive]}
                        accessibilityRole="radio" accessibilityState={{ selected: city === c }}
                        onPress={() => setCity(city === c ? '' : c)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.chipText, city === c && styles.chipTextActive]}>{c}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              </>}
              {role === 'lawyer' && step === 1 && <TouchableOpacity accessibilityRole="button" onPress={() => { setStep(0); setErrors({}); scrollRef.current?.scrollTo({ y: 0, animated: true }); }}><Text style={styles.label}>Back to account details</Text></TouchableOpacity>}
              <TouchableOpacity 
                style={[styles.primaryBtn, isLoading && styles.primaryBtnDisabled]} 
                onPress={handleRegister}
                disabled={isLoading}
              >
                {isLocalLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{role === 'lawyer' && step === 0 ? 'Continue' : method === 'google' ? 'Continue with Google' : 'Create account'}</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <TouchableOpacity onPress={() => navigation.goBack()} disabled={isLoading}>
                <Text style={styles.footerLink}>Login Here</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAwareScrollView>
      <Modal visible={councilPickerOpen} transparent animationType="fade" onRequestClose={() => setCouncilPickerOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard} accessibilityViewIsModal>
            <Text style={styles.sectionTitle}>Select your Bar Council</Text>
            <ScrollView>
              {BAR_COUNCILS.map(council => (
                <TouchableOpacity key={council} style={styles.councilOption} accessibilityRole="radio" accessibilityState={{ selected: barCouncil === council }} onPress={() => { setBarCouncil(council); setErrors(current => ({ ...current, barCouncil: '' })); setCouncilPickerOpen(false); }}>
                  <Text style={styles.councilText}>{council}</Text>
                  {barCouncil === council && <Ionicons name="checkmark" size={20} color="#1A365D" />}
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" onPress={() => setCouncilPickerOpen(false)} style={styles.councilOption}>
              <Text style={styles.councilText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  headerContainer: {
    marginBottom: 32,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1A365D',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 16,
    color: '#64748B',
  },
  roleWrapper: {
    marginBottom: 24,
  },
  roleLabel: {
    fontSize: 14,
    color: '#64748B',
    marginBottom: 12,
    fontWeight: '600',
  },
  roleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
  },
  roleButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleActive: {
    backgroundColor: '#1A365D',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  roleIcon: {
    marginRight: 6,
  },
  roleText: {
    color: '#64748B',
    fontWeight: '600',
    fontSize: 15,
  },
  roleTextActive: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
  },
  formContainer: {
    marginBottom: 12,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    marginBottom: 16,
    paddingHorizontal: 14,
    height: 56,
  },
  errorText: { color: '#B91C1C', fontSize: 13, marginBottom: 8 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 },
  checkText: { color: '#334155', fontSize: 14, flexShrink: 1 },
  inputDisabled: {
    backgroundColor: '#F1F5F9',
    opacity: 0.7,
  },
  disabledLabel: {
    color: '#94A3B8',
  },
  selectText: { textAlignVertical: 'center' },
  selectPlaceholder: { color: '#94A3B8' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxHeight: '80%' },
  councilOption: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingVertical: 12 },
  councilText: { fontSize: 15, color: '#0F172A', flexShrink: 1 },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#0F172A',
    height: '100%',
  },
  primaryBtn: {
    backgroundColor: '#1A365D',
    height: 56,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1A365D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
    marginTop: 8,
  },
  primaryBtnDisabled: {
    backgroundColor: '#94A3B8',
    elevation: 0,
    shadowOpacity: 0,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  orText: {
    marginHorizontal: 16,
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '500',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    height: 56,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  googleBtnDisabled: {
    backgroundColor: '#F8FAFC',
    opacity: 0.7,
  },
  googleBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#334155',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: {
    color: '#64748B',
    fontSize: 15,
  },
  footerLink: {
    color: '#1A365D',
    fontSize: 15,
    fontWeight: '700',
  },
  lawyerSetupContainer: {
    marginBottom: 20,
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
    marginTop: 8,
    marginBottom: 8,
  },
  helperText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 8,
  },
  chipScroll: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: '#1A365D',
    borderColor: '#1A365D',
  },
  chipText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '500',
  },
  chipTextActive: {
    color: '#fff',
  }
});
