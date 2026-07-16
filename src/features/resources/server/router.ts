import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import * as service from "./service";
import {
  listResourcesSchema,
  createRoomSchema,
  updateRoomSchema,
  roomIdSchema,
  createChairSchema,
  updateChairSchema,
  chairIdSchema,
  createEquipmentSchema,
  updateEquipmentSchema,
  equipmentIdSchema,
} from "../schemas";

export const resourcesRouter = createTRPCRouter({
  listRooms: permissionProcedure("resources:view")
    .input(listResourcesSchema)
    .query(({ input, ctx }) => service.listRooms(ctx.db, input.locationId)),
  createRoom: permissionProcedure("resources:manage")
    .input(createRoomSchema)
    .mutation(({ input, ctx }) =>
      service.createRoom(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  updateRoom: permissionProcedure("resources:manage")
    .input(updateRoomSchema)
    .mutation(({ input, ctx }) =>
      service.updateRoom(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  deleteRoom: permissionProcedure("resources:manage")
    .input(roomIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteRoom(ctx.db, ctx.organization.id, ctx.user.id, input.roomId);
      return { success: true as const };
    }),

  listChairs: permissionProcedure("resources:view")
    .input(listResourcesSchema)
    .query(({ input, ctx }) => service.listChairs(ctx.db, input.locationId)),
  createChair: permissionProcedure("resources:manage")
    .input(createChairSchema)
    .mutation(({ input, ctx }) =>
      service.createChair(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  updateChair: permissionProcedure("resources:manage")
    .input(updateChairSchema)
    .mutation(({ input, ctx }) =>
      service.updateChair(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  deleteChair: permissionProcedure("resources:manage")
    .input(chairIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteChair(ctx.db, ctx.organization.id, ctx.user.id, input.chairId);
      return { success: true as const };
    }),

  listEquipment: permissionProcedure("resources:view")
    .input(listResourcesSchema)
    .query(({ input, ctx }) => service.listEquipment(ctx.db, input.locationId)),
  createEquipment: permissionProcedure("resources:manage")
    .input(createEquipmentSchema)
    .mutation(({ input, ctx }) =>
      service.createEquipment(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  updateEquipment: permissionProcedure("resources:manage")
    .input(updateEquipmentSchema)
    .mutation(({ input, ctx }) =>
      service.updateEquipment(ctx.db, ctx.organization.id, ctx.user.id, input),
    ),
  deleteEquipment: permissionProcedure("resources:manage")
    .input(equipmentIdSchema)
    .mutation(async ({ input, ctx }) => {
      await service.deleteEquipment(ctx.db, ctx.organization.id, ctx.user.id, input.equipmentId);
      return { success: true as const };
    }),
});
