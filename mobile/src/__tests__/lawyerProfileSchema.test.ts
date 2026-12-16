import { editableLawyerProfileSchema } from '../types/schemas';

const baseProfile = {
  displayName: 'Ayesha Khan',
  city: 'Lahore',
  specialization: ['Family Law'],
};

describe('editableLawyerProfileSchema', () => {
  it('accepts optional client-facing professional details', () => {
    const result = editableLawyerProfileSchema.safeParse({
      ...baseProfile,
      bio: 'Practices family law and civil litigation.',
      professionalExperience: 'Associate Advocate, 2018-2021; independent practice since 2021.',
      education: 'LL.B., University of Punjab',
      languages: ['English', 'Urdu'],
      courtLevels: ['district', 'high_court'],
      consultationModes: ['online', 'in_person'],
    });

    expect(result.success).toBe(true);
  });

  it('rejects professional details that exceed supported limits', () => {
    const result = editableLawyerProfileSchema.safeParse({
      ...baseProfile,
      bio: 'x'.repeat(601),
      professionalExperience: 'x'.repeat(1201),
      languages: Array(9).fill('Urdu'),
    });

    expect(result.success).toBe(false);
  });
});
