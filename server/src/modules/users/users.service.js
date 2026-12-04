import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../common/errors/apiError.js';
import { auditService } from '../audit/audit.service.js';

export class UsersService {
  async getUsers({ page = 1, limit = 10, role, search } = {}) {
    const skip = (page - 1) * limit;
    const where = {};

    if (role) {
      where.role = role;
    }

    if (search && search.trim()) {
      const term = search.trim();
      where.OR = [
        { fullName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          phone: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      data: users,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async createUser(actorOrId, { email, password, fullName, role, phone }) {
    const actor = typeof actorOrId === 'object' ? actorOrId : { id: actorOrId };

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw ApiError.badRequest('User with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const createdUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        role,
        phone: phone && phone.trim() ? phone.trim() : null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await auditService.log({
      actor,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: createdUser.id,
      details: {
        email: createdUser.email,
        fullName: createdUser.fullName,
        role: createdUser.role,
      },
    });

    return createdUser;
  }

  async updateUserRole(actorOrId, targetUserId, newRole) {
    const currentUserId = typeof actorOrId === 'object' ? actorOrId?.id : actorOrId;
    const actor = typeof actorOrId === 'object' ? actorOrId : { id: actorOrId };

    if (currentUserId === targetUserId) {
      throw ApiError.badRequest('Cannot change your own role');
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!targetUser) {
      throw ApiError.notFound('User not found');
    }

    const updatedUser = await prisma.user.update({
      where: { id: targetUserId },
      data: { role: newRole },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await auditService.log({
      actor,
      action: 'USER_ROLE_UPDATED',
      entityType: 'USER',
      entityId: updatedUser.id,
      details: {
        email: updatedUser.email,
        fullName: updatedUser.fullName,
        previousRole: targetUser.role,
        newRole,
      },
    });

    return updatedUser;
  }

  async deleteUser(actorOrId, targetUserId) {
    const currentUserId = typeof actorOrId === 'object' ? actorOrId?.id : actorOrId;
    const actor = typeof actorOrId === 'object' ? actorOrId : { id: actorOrId };

    if (currentUserId === targetUserId) {
      throw ApiError.badRequest('Cannot delete your own account');
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        vehiclesAssigned: true,
        routesDriven: {
          where: { status: 'ACTIVE' },
        },
      },
    });

    if (!targetUser) {
      throw ApiError.notFound('User not found');
    }

    if (
      (targetUser.vehiclesAssigned && targetUser.vehiclesAssigned.length > 0) ||
      (targetUser.routesDriven && targetUser.routesDriven.length > 0)
    ) {
      throw ApiError.badRequest('Cannot delete user with active assignments');
    }

    const deleted = await prisma.user.delete({
      where: { id: targetUserId },
    });

    await auditService.log({
      actor,
      action: 'USER_DELETED',
      entityType: 'USER',
      entityId: targetUserId,
      details: {
        email: targetUser.email,
        fullName: targetUser.fullName,
        role: targetUser.role,
      },
    });

    return deleted;
  }
}

export const usersService = new UsersService();
