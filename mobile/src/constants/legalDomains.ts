import { Ionicons } from '@expo/vector-icons';

export const CANONICAL_PRACTICE_AREAS = [
  'Property / Real Estate Law',
  'Family Law',
  'Corporate Law',
  'Criminal Law',
  'Civil Litigation',
  'Labor & Employment',
] as const;

export type PracticeArea = typeof CANONICAL_PRACTICE_AREAS[number];

export const PRACTICE_AREA_ICONS: Record<PracticeArea, keyof typeof Ionicons.glyphMap> = {
  'Property / Real Estate Law': 'home-outline',
  'Family Law': 'people-outline',
  'Corporate Law': 'business-outline',
  'Criminal Law': 'shield-outline',
  'Civil Litigation': 'document-text-outline',
  'Labor & Employment': 'briefcase-outline',
};

/**
 * Normalizes legacy specialization strings stored in older user profiles
 * so advocates remain discoverable in new search queries.
 */
export const normalizeSpecialization = (raw: string): PracticeArea => {
  const lower = (raw || '').toLowerCase().trim();
  if (lower.includes('property') || lower.includes('real estate') || lower.includes('land')) {
    return 'Property / Real Estate Law';
  }
  if (lower.includes('family') || lower.includes('divorce') || lower.includes('custody') || lower.includes('child')) {
    return 'Family Law';
  }
  if (lower.includes('corporate') || lower.includes('business') || lower.includes('company') || lower.includes('tax')) {
    return 'Corporate Law';
  }
  if (lower.includes('criminal') || lower.includes('bail') || lower.includes('fir') || lower.includes('police')) {
    return 'Criminal Law';
  }
  if (lower.includes('labor') || lower.includes('employment') || lower.includes('workplace')) {
    return 'Labor & Employment';
  }
  return 'Civil Litigation';
};

export const CITIES = [
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Peshawar',
  'Multan',
  'Faisalabad',
  'Quetta',
  'Other'
] as const;

export type CityName = typeof CITIES[number];

export const LAWYER_LANGUAGES = [
  'English',
  'Urdu',
  'Punjabi',
  'Pashto',
  'Sindhi',
  'Balochi',
  'Saraiki',
  'Hindko',
  'Kashmiri',
  'Arabic',
] as const;

export const LAWYER_COURT_LEVELS = [
  'district',
  'high_court',
  'supreme_court',
  'tribunal',
  'other',
] as const;

export const LAWYER_CONSULTATION_MODES = ['online', 'in_person'] as const;

export type ConsultationMode = typeof LAWYER_CONSULTATION_MODES[number];

export const COURT_LEVEL_LABELS: Record<typeof LAWYER_COURT_LEVELS[number], string> = {
  district: 'District Courts',
  high_court: 'High Courts',
  supreme_court: 'Supreme Court',
  tribunal: 'Tribunals',
  other: 'Other forums',
};

export const CONSULTATION_MODE_LABELS: Record<ConsultationMode, string> = {
  online: 'Online',
  in_person: 'In person',
};
