import Joi from 'joi';

export const signupSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  email: Joi.string().trim().lowercase().email().max(255).required(),
  password: Joi.string().min(8).max(72).required(),
});

export const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(255).required(),
  password: Joi.string().min(1).max(72).required(),
});

export const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(255).required(),
});

export const resetPasswordSchema = Joi.object({
  // 32 random bytes, hex encoded — anything else cannot match a stored hash.
  token: Joi.string().trim().hex().length(64).required(),
  password: Joi.string().min(8).max(72).required(),
});

export const supabaseLoginSchema = Joi.object({
  accessToken: Joi.string().trim().min(20).max(8192).required(),
});

export const verifyEmailSchema = Joi.object({
  token: Joi.string().trim().hex().length(64).required(),
});

export const resendVerificationSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(255).required(),
});
