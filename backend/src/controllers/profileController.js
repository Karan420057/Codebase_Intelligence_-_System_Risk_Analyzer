import mongoose from 'mongoose';
import Repository from '../models/Repository.js';
import AuditLog from '../models/AuditLog.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function identity(user) {
  return {
    id: user.id, name: user.name, email: user.email, role: user.role,
    createdAt: user.createdAt, bio: user.bio || '', location: user.location || '',
    portrait: user.portrait || '', coverImage: user.coverImage || '', profileEditedAt: user.profileEditedAt,
  };
}

export const getProfile = asyncHandler(async (request, response) => {
  const user = request.user;
  const [repositories, audit] = await Promise.all([
    Repository.find({ userId: user._id })
      .select('fullName owner name language languageBytes favorite profileReports createdAt updatedAt')
      .sort({ updatedAt: -1 }).lean(),
    AuditLog.find({ actor: user._id }).select('action outcome createdAt')
      .sort({ createdAt: -1 }).limit(30).lean(),
  ]);
  response.json({ profile: {
    ...identity(user), repositories, repositoryCount: repositories.length,
    preferences: {
      language: user.preferences?.language ?? 'en',
      theme: user.preferences?.theme ?? 'system',
    },
    audit,
  } });
});

export const updateProfile = asyncHandler(async (request, response) => {
  const { name, bio, location, portrait, coverImage } = request.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return response.status(400).json({ error: 'Name must contain between 2 and 80 characters.' });
  }
  for (const [value, limit] of [[bio, 240], [location, 80]]) {
    if (value !== undefined && (typeof value !== 'string' || value.trim().length > limit)) {
      return response.status(400).json({ error: 'Check the length of the profile fields.' });
    }
  }
  for (const [label, value, limit] of [['profile photo', portrait, 6200], ['cover image', coverImage, 180000]]) {
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > limit ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      return response.status(400).json({ error: `Invalid or oversized ${label}.` });
    }
  }
  const user = request.user;
  user.name = name.trim();
  if (bio !== undefined) user.bio = bio.trim();
  if (location !== undefined) user.location = location.trim();
  if (portrait !== undefined) user.portrait = portrait;
  if (coverImage !== undefined) user.coverImage = coverImage;
  user.profileEditedAt = new Date();
  await user.save();
  response.json({ profile: identity(user) });
});

export const setFavorite = asyncHandler(async (request, response) => {
  const { favorite } = request.body ?? {};
  if (!mongoose.isObjectIdOrHexString(request.params.id) || typeof favorite !== 'boolean') {
    return response.status(400).json({ error: 'Invalid favorite selection.' });
  }
  const result = await Repository.updateOne(
    { _id: request.params.id, userId: request.user._id },
    { $set: { favorite } }, { timestamps: false },
  );
  if (!result.matchedCount) return response.status(404).json({ error: 'Repository unavailable.' });
  response.json({ favorite });
});