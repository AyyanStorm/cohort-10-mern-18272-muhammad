import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';

export const userService = {
  async getProfile(userId) {
    const user = await userRepository.findProfileById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    return { ...user, aiSuggestionsEnabled: Boolean(user.ai_suggestions_enabled) };
  },

  async updateProfile(userId, { aiSuggestionsEnabled }) {
    const patch = {};
    if (aiSuggestionsEnabled !== undefined) patch.ai_suggestions_enabled = aiSuggestionsEnabled;

    const user = await userRepository.updatePreferences(userId, patch);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    return { ...user, aiSuggestionsEnabled: Boolean(user.ai_suggestions_enabled) };
  },
};

export default userService;
