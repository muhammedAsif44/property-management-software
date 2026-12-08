import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AccessService } from './access.service';
import { permissionFor } from './route-permission';

/**
 * Runs after the auth guards, so `request.user` is set. It can only narrow what
 * the existing role guards allow, and only for roles an owner has customised.
 */
@Injectable()
export class PermissionsInterceptor implements NestInterceptor {
  constructor(private readonly access: AccessService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest();
    const needed = request.user ? permissionFor(request.method, request.originalUrl) : null;
    if (!needed) return next.handle();

    const { permissions, customised } = await this.access.resolve(request.user);
    const [module, action] = needed;
    if (customised && !permissions[module][action]) {
      throw new ForbiddenException(`Your role does not allow you to ${action} ${module.replace('_', ' ')}`);
    }
    return next.handle();
  }
}
