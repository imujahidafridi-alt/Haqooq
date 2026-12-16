"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.backfillPublicProfiles = exports.syncPublicProfile = exports.buildPublicProfile = void 0;
const admin = __importStar(require("firebase-admin"));
const boundedString = (value, maxLength) => typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : undefined;
const stringList = (value, maxItems, maxLength) => Array.isArray(value)
    ? value
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .slice(0, maxItems)
        .map((item) => item.trim().slice(0, maxLength))
    : [];
const buildPublicProfile = (userId, user) => {
    if (!['client', 'lawyer'].includes(user.role) || user.status !== 'verified')
        return null;
    const profile = {
        id: userId,
        role: user.role,
        status: 'verified',
        displayName: boundedString(user.displayName, 150) || (user.role === 'lawyer' ? 'Advocate' : 'Client'),
        photoURL: typeof user.photoURL === 'string' ? user.photoURL : null,
        createdAt: user.createdAt || null,
    };
    if (user.role === 'lawyer') {
        const rating = typeof user.rating === 'number' && Number.isFinite(user.rating)
            ? Math.min(5, Math.max(0, user.rating))
            : 0;
        const ratingCount = typeof user.ratingCount === 'number' && Number.isFinite(user.ratingCount)
            ? Math.max(0, Math.floor(user.ratingCount))
            : 0;
        profile.city = boundedString(user.city, 100) || 'Pakistan';
        profile.specialization = stringList(user.specialization, 5, 100);
        profile.rating = rating;
        profile.ratingCount = ratingCount;
        profile.discoveryScore = Number((rating * Math.log10(ratingCount + 2)).toFixed(2));
        profile.isPremium = user.isPremium === true;
        profile.bio = boundedString(user.bio, 600) || '';
        profile.professionalExperience = boundedString(user.professionalExperience, 1200) || '';
        profile.education = boundedString(user.education, 200) || '';
        profile.languages = stringList(user.languages, 8, 40);
        profile.courtLevels = stringList(user.courtLevels, 5, 40);
        profile.consultationModes = stringList(user.consultationModes, 2, 40);
    }
    return profile;
};
exports.buildPublicProfile = buildPublicProfile;
const syncPublicProfile = async (userId, user) => {
    const db = admin.firestore();
    const profileRef = db.collection('public_profiles').doc(userId);
    const profile = user ? (0, exports.buildPublicProfile)(userId, user) : null;
    if (profile) {
        await profileRef.set(profile);
    }
    else {
        await profileRef.delete();
    }
};
exports.syncPublicProfile = syncPublicProfile;
const BACKFILL_PAGE_SIZE = 300;
const backfillPublicProfiles = async () => {
    const db = admin.firestore();
    const stateRef = db.collection('maintenance_state').doc('public_profile_backfill');
    const state = await stateRef.get();
    if (state.get('completed') === true)
        return;
    let query = db.collection('users')
        .orderBy(admin.firestore.FieldPath.documentId(), 'asc')
        .limit(BACKFILL_PAGE_SIZE);
    const cursor = state.get('lastUserId');
    if (typeof cursor === 'string' && cursor)
        query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) {
        await stateRef.set({ completed: true, completedAt: Date.now(), updatedAt: Date.now() }, { merge: true });
        return;
    }
    const batch = db.batch();
    for (const userDoc of page.docs) {
        const profileRef = db.collection('public_profiles').doc(userDoc.id);
        const profile = (0, exports.buildPublicProfile)(userDoc.id, userDoc.data());
        if (profile)
            batch.set(profileRef, profile);
        else
            batch.delete(profileRef);
    }
    await batch.commit();
    const lastUserId = page.docs[page.docs.length - 1].id;
    const now = Date.now();
    await stateRef.set({
        lastUserId,
        completed: page.size < BACKFILL_PAGE_SIZE,
        ...(page.size < BACKFILL_PAGE_SIZE ? { completedAt: now } : {}),
        updatedAt: now,
    }, { merge: true });
};
exports.backfillPublicProfiles = backfillPublicProfiles;
//# sourceMappingURL=publicProfiles.js.map