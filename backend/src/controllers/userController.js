import userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const userController = {
  me: asyncHandler(async (req, res) => {
    const user = await userService.getProfile(req.user.id);
    res.json({ success: true, data: { user } });
  }),
};

export default userController;
