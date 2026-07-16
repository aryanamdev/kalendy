import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { assertLocationInOrg } from "@/features/locations/server/service";
import type {
  CreateRoomInput,
  UpdateRoomInput,
  CreateChairInput,
  UpdateChairInput,
  CreateEquipmentInput,
  UpdateEquipmentInput,
} from "../schemas";

async function assertRoomInLocation(
  scopedDb: TenantScopedClient,
  roomId: string,
  locationId: string,
): Promise<void> {
  const room = await scopedDb.room.findFirst({
    where: { id: roomId, locationId, deletedAt: null },
    select: { id: true },
  });
  if (!room) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Room not found at this location." });
  }
}

// --- Rooms -------------------------------------------------------------

export async function listRooms(scopedDb: TenantScopedClient, locationId: string) {
  await assertLocationInOrg(scopedDb, locationId);
  return scopedDb.room.findMany({
    where: { locationId, deletedAt: null },
    include: { _count: { select: { chairs: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function createRoom(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateRoomInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);

  const clash = await scopedDb.room.findFirst({
    where: { locationId: input.locationId, name: input.name, deletedAt: null },
  });
  if (clash) {
    throw new TRPCError({ code: "CONFLICT", message: "A room with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const room = await tx.room.create({
      data: {
        organizationId,
        locationId: input.locationId,
        name: input.name,
        capacity: input.capacity,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "room.created",
      entityType: "Room",
      entityId: room.id,
      after: { name: room.name, capacity: room.capacity },
    });
    return room;
  });
}

export async function updateRoom(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateRoomInput,
) {
  const before = await scopedDb.room.findFirst({ where: { id: input.roomId, deletedAt: null } });
  if (!before) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Room not found." });
  }

  return scopedDb.$transaction(async (tx) => {
    const room = await tx.room.update({
      where: { id: input.roomId },
      data: { name: input.name, capacity: input.capacity, status: input.status },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "room.updated",
      entityType: "Room",
      entityId: room.id,
      before: { name: before.name, capacity: before.capacity, status: before.status },
      after: { name: room.name, capacity: room.capacity, status: room.status },
    });
    return room;
  });
}

export async function deleteRoom(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  roomId: string,
) {
  const room = await scopedDb.room.findFirst({ where: { id: roomId, deletedAt: null } });
  if (!room) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Room not found." });
  }

  await scopedDb.$transaction(async (tx) => {
    const now = new Date();
    await tx.room.update({ where: { id: roomId }, data: { deletedAt: now, status: "INACTIVE" } });
    // Chairs assigned to a retired room become standalone rather than dangling on a deleted room.
    await tx.chair.updateMany({ where: { roomId }, data: { roomId: null } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "room.deleted",
      entityType: "Room",
      entityId: roomId,
      before: { name: room.name },
    });
  });
}

// --- Chairs --------------------------------------------------------------

export async function listChairs(scopedDb: TenantScopedClient, locationId: string) {
  await assertLocationInOrg(scopedDb, locationId);
  return scopedDb.chair.findMany({
    where: { locationId, deletedAt: null },
    include: { room: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function createChair(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateChairInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);
  if (input.roomId) {
    await assertRoomInLocation(scopedDb, input.roomId, input.locationId);
  }

  const clash = await scopedDb.chair.findFirst({
    where: { locationId: input.locationId, name: input.name, deletedAt: null },
  });
  if (clash) {
    throw new TRPCError({ code: "CONFLICT", message: "A chair with this name already exists." });
  }

  return scopedDb.$transaction(async (tx) => {
    const chair = await tx.chair.create({
      data: {
        organizationId,
        locationId: input.locationId,
        roomId: input.roomId,
        name: input.name,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "chair.created",
      entityType: "Chair",
      entityId: chair.id,
      after: { name: chair.name, roomId: chair.roomId },
    });
    return chair;
  });
}

export async function updateChair(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateChairInput,
) {
  const before = await scopedDb.chair.findFirst({ where: { id: input.chairId, deletedAt: null } });
  if (!before) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Chair not found." });
  }
  if (input.roomId) {
    await assertRoomInLocation(scopedDb, input.roomId, before.locationId);
  }

  return scopedDb.$transaction(async (tx) => {
    const chair = await tx.chair.update({
      where: { id: input.chairId },
      data: { name: input.name, roomId: input.roomId, status: input.status },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "chair.updated",
      entityType: "Chair",
      entityId: chair.id,
      before: { name: before.name, roomId: before.roomId, status: before.status },
      after: { name: chair.name, roomId: chair.roomId, status: chair.status },
    });
    return chair;
  });
}

export async function deleteChair(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  chairId: string,
) {
  const chair = await scopedDb.chair.findFirst({ where: { id: chairId, deletedAt: null } });
  if (!chair) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Chair not found." });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.chair.update({
      where: { id: chairId },
      data: { deletedAt: new Date(), status: "INACTIVE" },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "chair.deleted",
      entityType: "Chair",
      entityId: chairId,
      before: { name: chair.name },
    });
  });
}

// --- Equipment -------------------------------------------------------------

export async function listEquipment(scopedDb: TenantScopedClient, locationId: string) {
  await assertLocationInOrg(scopedDb, locationId);
  return scopedDb.equipment.findMany({
    where: { locationId, deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
}

export async function createEquipment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateEquipmentInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);

  const clash = await scopedDb.equipment.findFirst({
    where: { locationId: input.locationId, name: input.name, deletedAt: null },
  });
  if (clash) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Equipment with this name already exists.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const equipment = await tx.equipment.create({
      data: {
        organizationId,
        locationId: input.locationId,
        name: input.name,
        quantity: input.quantity,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "equipment.created",
      entityType: "Equipment",
      entityId: equipment.id,
      after: { name: equipment.name, quantity: equipment.quantity },
    });
    return equipment;
  });
}

export async function updateEquipment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateEquipmentInput,
) {
  const before = await scopedDb.equipment.findFirst({
    where: { id: input.equipmentId, deletedAt: null },
  });
  if (!before) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Equipment not found." });
  }

  return scopedDb.$transaction(async (tx) => {
    const equipment = await tx.equipment.update({
      where: { id: input.equipmentId },
      data: { name: input.name, quantity: input.quantity, status: input.status },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "equipment.updated",
      entityType: "Equipment",
      entityId: equipment.id,
      before: { name: before.name, quantity: before.quantity, status: before.status },
      after: { name: equipment.name, quantity: equipment.quantity, status: equipment.status },
    });
    return equipment;
  });
}

export async function deleteEquipment(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  equipmentId: string,
) {
  const equipment = await scopedDb.equipment.findFirst({
    where: { id: equipmentId, deletedAt: null },
  });
  if (!equipment) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Equipment not found." });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.equipment.update({
      where: { id: equipmentId },
      data: { deletedAt: new Date(), status: "INACTIVE" },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "equipment.deleted",
      entityType: "Equipment",
      entityId: equipmentId,
      before: { name: equipment.name },
    });
  });
}
