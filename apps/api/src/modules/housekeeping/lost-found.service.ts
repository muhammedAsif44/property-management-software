import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LostFoundStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { BookingHelperService } from '../bookings/services/booking-helper.service';
import { CreateLostFoundDto, UpdateLostFoundDto } from './dto/lost-found.dto';

const ITEM_INCLUDE = {
  roomUnit: { select: { id: true, unitNumber: true, roomType: { select: { name: true } } } },
  loggedByUser: { select: { id: true, email: true, fullName: true } },
  _count: { select: { photos: true } },
} satisfies Prisma.LostFoundItemInclude;

const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 500 * 1024;

/**
 * Lost and found log. Items are kept per property and, when known, per room.
 * An item is STORED until it is RETURNED to someone or DISPOSED of; closing records who and when.
 */
@Injectable()
export class LostFoundService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly helper: BookingHelperService,
  ) {}

  async list(userId: string, filters: { propertyId?: string; status?: string; roomUnitId?: string; search?: string }) {
    const propertyId = await this.helper.resolvePropertyId(userId, filters.propertyId);
    const status = filters.status && filters.status in LostFoundStatus ? (filters.status as LostFoundStatus) : undefined;
    const q = filters.search?.trim();

    const where: Prisma.LostFoundItemWhereInput = {
      propertyId,
      ...(status && { status }),
      ...(filters.roomUnitId && { roomUnitId: filters.roomUnitId }),
      ...(q && {
        OR: [
          { description: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { guestName: { contains: q, mode: 'insensitive' } },
          { storageLocation: { contains: q, mode: 'insensitive' } },
          { roomUnit: { unitNumber: { contains: q, mode: 'insensitive' } } },
        ],
      }),
    };

    const [items, counts] = await Promise.all([
      this.prisma.lostFoundItem.findMany({ where, include: ITEM_INCLUDE, orderBy: { foundAt: 'desc' }, take: 300 }),
      this.prisma.lostFoundItem.groupBy({ by: ['status'], where: { propertyId }, _count: { _all: true } }),
    ]);

    const count = (s: LostFoundStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
    return {
      items,
      summary: { stored: count('STORED'), returned: count('RETURNED'), disposed: count('DISPOSED') },
    };
  }

  async create(userId: string, dto: CreateLostFoundDto) {
    const propertyId = await this.helper.resolvePropertyId(userId, dto.propertyId);
    await this.assertRoomInProperty(dto.roomUnitId, propertyId);

    const foundAt = dto.foundAt ? new Date(dto.foundAt) : new Date();
    if (Number.isNaN(foundAt.getTime()) || foundAt.getTime() > Date.now() + 60_000) {
      throw new BadRequestException('The found date cannot be in the future.');
    }

    // Link the stay the item most likely belongs to: the latest booking in that room up to the found date.
    const booking = dto.roomUnitId
      ? await this.prisma.booking.findFirst({
          where: { propertyId, roomUnitId: dto.roomUnitId, checkInDate: { lte: foundAt }, deletedAt: null },
          orderBy: { checkInDate: 'desc' },
          select: { id: true, guest: { select: { fullName: true, phone: true } } },
        })
      : null;

    return this.prisma.lostFoundItem.create({
      data: {
        propertyId,
        roomUnitId: dto.roomUnitId || null,
        bookingId: booking?.id ?? null,
        description: dto.description.trim(),
        category: dto.category?.trim() || null,
        foundAt,
        foundByName: dto.foundByName?.trim() || null,
        storageLocation: dto.storageLocation?.trim() || null,
        guestName: dto.guestName?.trim() || booking?.guest?.fullName || null,
        guestPhone: dto.guestPhone?.trim() || booking?.guest?.phone || null,
        notes: dto.notes?.trim() || null,
        loggedByUserId: userId,
      },
      include: ITEM_INCLUDE,
    });
  }

  async update(userId: string, id: string, dto: UpdateLostFoundDto) {
    const item = await this.prisma.lostFoundItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Item not found');
    await this.helper.resolvePropertyId(userId, item.propertyId);
    if (dto.roomUnitId !== undefined) await this.assertRoomInProperty(dto.roomUnitId, item.propertyId);

    const closing = dto.status && dto.status !== LostFoundStatus.STORED && item.status === LostFoundStatus.STORED;
    const reopening = dto.status === LostFoundStatus.STORED && item.status !== LostFoundStatus.STORED;
    if (dto.status === LostFoundStatus.RETURNED && !(dto.returnedTo?.trim() || item.returnedTo)) {
      throw new BadRequestException('Enter who the item was returned to.');
    }

    return this.prisma.lostFoundItem.update({
      where: { id },
      data: {
        ...(dto.description !== undefined && { description: dto.description.trim() }),
        ...(dto.category !== undefined && { category: dto.category.trim() || null }),
        ...(dto.roomUnitId !== undefined && { roomUnitId: dto.roomUnitId || null }),
        ...(dto.storageLocation !== undefined && { storageLocation: dto.storageLocation.trim() || null }),
        ...(dto.guestName !== undefined && { guestName: dto.guestName.trim() || null }),
        ...(dto.guestPhone !== undefined && { guestPhone: dto.guestPhone.trim() || null }),
        ...(dto.notes !== undefined && { notes: dto.notes.trim() || null }),
        ...(dto.returnedTo !== undefined && { returnedTo: dto.returnedTo.trim() || null }),
        ...(dto.status && { status: dto.status }),
        ...(closing && { closedAt: new Date() }),
        ...(reopening && { closedAt: null, returnedTo: null }),
      },
      include: ITEM_INCLUDE,
    });
  }

  /** Load an item the caller may see. */
  private async itemFor(userId: string, id: string) {
    const item = await this.prisma.lostFoundItem.findUnique({ where: { id }, select: { id: true, propertyId: true } });
    if (!item) throw new NotFoundException('Item not found');
    await this.helper.resolvePropertyId(userId, item.propertyId);
    return item;
  }

  async listPhotos(userId: string, id: string) {
    await this.itemFor(userId, id);
    return this.prisma.lostFoundPhoto.findMany({
      where: { itemId: id },
      select: { id: true, dataUrl: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addPhoto(userId: string, id: string, dataUrl: string) {
    await this.itemFor(userId, id);
    const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    if (bytes > MAX_PHOTO_BYTES) throw new BadRequestException('The photo is too large. Use a photo under 500 KB.');
    const count = await this.prisma.lostFoundPhoto.count({ where: { itemId: id } });
    if (count >= MAX_PHOTOS) throw new BadRequestException(`An item can have up to ${MAX_PHOTOS} photos. Remove one first.`);
    return this.prisma.lostFoundPhoto.create({
      data: { itemId: id, dataUrl, bytes },
      select: { id: true, dataUrl: true, createdAt: true },
    });
  }

  async removePhoto(userId: string, id: string, photoId: string) {
    await this.itemFor(userId, id);
    const res = await this.prisma.lostFoundPhoto.deleteMany({ where: { id: photoId, itemId: id } });
    if (res.count === 0) throw new NotFoundException('Photo not found');
    return { message: 'Photo removed' };
  }

  private async assertRoomInProperty(roomUnitId: string | undefined, propertyId: string) {
    if (!roomUnitId) return;
    const room = await this.prisma.roomUnit.findFirst({ where: { id: roomUnitId, propertyId }, select: { id: true } });
    if (!room) throw new BadRequestException('That room is not in this property.');
  }
}
