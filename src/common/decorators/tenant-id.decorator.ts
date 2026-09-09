import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

export const TenantId = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    const clinicId = request.user?.clinicId;
    if (!clinicId) {
      throw new ForbiddenException(
        'No tenant/clinic context found in active session.',
      );
    }
    return clinicId;
  },
);
