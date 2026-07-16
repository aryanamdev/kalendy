import { z } from "zod";

const resourceStatusSchema = z.enum(["ACTIVE", "INACTIVE", "MAINTENANCE"]);

export const listResourcesSchema = z.object({ locationId: z.uuid() });

export const createRoomSchema = z.object({
  locationId: z.uuid(),
  name: z.string().trim().min(1, "Room name is required.").max(100),
  capacity: z.number().int().min(1).max(100).default(1),
});
export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const updateRoomSchema = z.object({
  roomId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  capacity: z.number().int().min(1).max(100).optional(),
  status: resourceStatusSchema.optional(),
});
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;

export const roomIdSchema = z.object({ roomId: z.uuid() });

export const createChairSchema = z.object({
  locationId: z.uuid(),
  roomId: z.uuid().optional(),
  name: z.string().trim().min(1, "Chair name is required.").max(100),
});
export type CreateChairInput = z.infer<typeof createChairSchema>;

export const updateChairSchema = z.object({
  chairId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  roomId: z.uuid().nullable().optional(),
  status: resourceStatusSchema.optional(),
});
export type UpdateChairInput = z.infer<typeof updateChairSchema>;

export const chairIdSchema = z.object({ chairId: z.uuid() });

export const createEquipmentSchema = z.object({
  locationId: z.uuid(),
  name: z.string().trim().min(1, "Equipment name is required.").max(100),
  quantity: z.number().int().min(1).max(10_000).default(1),
});
export type CreateEquipmentInput = z.infer<typeof createEquipmentSchema>;

export const updateEquipmentSchema = z.object({
  equipmentId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  quantity: z.number().int().min(1).max(10_000).optional(),
  status: resourceStatusSchema.optional(),
});
export type UpdateEquipmentInput = z.infer<typeof updateEquipmentSchema>;

export const equipmentIdSchema = z.object({ equipmentId: z.uuid() });
