import { describe, expect, it } from 'vitest';
import {
  buildPublicProfile,
  isValidDocumentId,
  parseRequestedIds,
} from '../../api/_lib/publicProfiles';

describe('buildPublicProfile', () => {
  it('returns only allowlisted fields for a verified lawyer', () => {
    const profile = buildPublicProfile('lawyer-1', {
      role: 'lawyer',
      status: 'verified',
      displayName: 'Ayesha Khan',
      photoURL: 'https://example.com/avatar.png',
      email: 'private@example.com',
      phone: '03001234567',
      licenseNumber: 'LIC-123',
      barCouncil: 'Punjab Bar Council',
      credentialUrl: 'https://private.example.com/doc',
      city: 'Lahore',
      specialization: ['Family Law'],
      rating: 4.5,
      ratingCount: 8,
      isPremium: true,
      bio: 'Family law practitioner.',
      languages: ['English', 'Urdu'],
      courtLevels: ['district', 'high_court'],
      consultationModes: ['online', 'in_person'],
    });

    expect(profile).toMatchObject({
      id: 'lawyer-1',
      role: 'lawyer',
      status: 'verified',
      displayName: 'Ayesha Khan',
      photoURL: 'https://example.com/avatar.png',
      city: 'Lahore',
      specialization: ['Family Law'],
      rating: 4.5,
      ratingCount: 8,
      isPremium: true,
      bio: 'Family law practitioner.',
      languages: ['English', 'Urdu'],
      courtLevels: ['district', 'high_court'],
      consultationModes: ['online', 'in_person'],
    });
    expect(JSON.stringify(profile)).not.toContain('private@example.com');
    expect(JSON.stringify(profile)).not.toContain('03001234567');
    expect(JSON.stringify(profile)).not.toContain('LIC-123');
    expect(JSON.stringify(profile)).not.toContain('Punjab Bar Council');
    expect(JSON.stringify(profile)).not.toContain('credential');
  });

  it('hides lawyer details until the lawyer is verified', () => {
    const profile = buildPublicProfile('lawyer-2', {
      role: 'lawyer',
      status: 'pending',
      displayName: 'Pending Advocate',
      city: 'Karachi',
      specialization: ['Civil Litigation'],
    });

    expect(profile).toEqual({
      id: 'lawyer-2',
      role: 'lawyer',
      status: 'pending',
      displayName: 'Pending Advocate',
      photoURL: null,
    });
  });

  it('includes lawyer details for the unverified owner viewing their own profile', () => {
    const profile = buildPublicProfile(
      'lawyer-3',
      {
        role: 'lawyer',
        status: 'pending',
        displayName: 'Self Advocate',
        city: 'Islamabad',
      },
      { includeUnverifiedDetails: true }
    );

    expect(profile?.city).toBe('Islamabad');
  });

  it('returns only name, avatar and role for clients', () => {
    const profile = buildPublicProfile('client-1', {
      role: 'client',
      status: 'verified',
      displayName: 'Sara Ali',
      photoURL: 'https://example.com/sara.png',
      email: 'sara@example.com',
      phone: '03000000000',
      city: 'Lahore',
    });

    expect(profile).toEqual({
      id: 'client-1',
      role: 'client',
      displayName: 'Sara Ali',
      photoURL: 'https://example.com/sara.png',
    });
  });

  it('rejects non-http avatars and non-public roles', () => {
    expect(
      buildPublicProfile('user-1', {
        role: 'client',
        displayName: 'Client',
        photoURL: 'javascript:alert(1)',
      })?.photoURL
    ).toBeNull();

    expect(buildPublicProfile('admin-1', { role: 'admin', status: 'verified' })).toBeNull();
  });
});

describe('parseRequestedIds', () => {
  it('accepts unique comma separated and repeated ids', () => {
    expect(parseRequestedIds({ ids: 'a,b', id: ['a', 'c'] })).toEqual(['a', 'b', 'c']);
  });

  it('rejects empty, oversized and path-like ids', () => {
    expect(() => parseRequestedIds({})).toThrow();
    expect(() => parseRequestedIds({ ids: 'a/b' })).toThrow();
    expect(() => parseRequestedIds({ ids: Array.from({ length: 51 }, (_, i) => `u${i}`).join(',') })).toThrow();
    expect(isValidDocumentId('a/b')).toBe(false);
  });
});
