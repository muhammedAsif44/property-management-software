import { UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

/**
 * The organization whose role settings apply to a user: for staff, the one of
 * the owner they work for. Falls back to the user's own organization.
 */
export async function rolesOrganizationId(
  prisma: PrismaService,
  user: { id: string; role: UserRole; organizationId: string },
): Promise<string> {
  if (user.role === UserRole.OWNER || user.role === UserRole.SUPER_ADMIN) return user.organizationId;
  const membership = await prisma.staffMember.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
    select: { property: { select: { owner: { select: { user: { select: { organizationId: true } } } } } } },
  });
  return membership?.property.owner.user.organizationId ?? user.organizationId;
}
