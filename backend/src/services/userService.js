import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';

export const userService = {
  async getProfile(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    return user;
  },
};

export default userService;
