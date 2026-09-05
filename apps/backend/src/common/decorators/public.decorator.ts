import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route as public — JwtAuthGuard will skip verification.
 * No auth context is populated for public routes.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
