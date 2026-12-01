import { z } from 'zod';

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters long')
  .max(150, 'Full name must not exceed 150 characters')
  .refine((val) => /\p{L}/u.test(val), 'Full name must contain at least one letter');

const optionalPhoneSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || /^\+?[\d\s\-()]{7,20}$/.test(val),
    'Phone number must be 7-20 characters and contain only digits, spaces, +, -, or parentheses'
  )
  .refine(
    (val) => {
      if (val === '') return true;
      const digitsCount = val.replace(/\D/g, '').length;
      return digitsCount >= 7 && digitsCount <= 15;
    },
    'Phone number must contain between 7 and 15 digits'
  )
  .optional()
  .nullable();

export const registerSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  fullName: fullNameSchema,
  role: z.enum(['ADMIN', 'DISPATCHER', 'DRIVER']).default('DISPATCHER'),
  phone: optionalPhoneSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  fullName: fullNameSchema.optional(),
  phone: optionalPhoneSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters long'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters long'),
});
