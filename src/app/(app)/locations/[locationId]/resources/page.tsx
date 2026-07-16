"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, DoorOpen, Armchair, Wrench, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

type ResourceStatus = "ACTIVE" | "INACTIVE" | "MAINTENANCE";
const STATUS_OPTIONS: ResourceStatus[] = ["ACTIVE", "INACTIVE", "MAINTENANCE"];

export default function ResourcesPage({ params }: { params: Promise<{ locationId: string }> }) {
  const { locationId } = use(params);
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("resources:manage") ?? false;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/locations/${locationId}`}
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        Back to location
      </Link>

      <PageHeader title="Resources" description="Rooms, chairs, and equipment at this location." />

      <Tabs defaultValue="rooms">
        <TabsList>
          <TabsTrigger value="rooms">
            <DoorOpen className="size-3.5" /> Rooms
          </TabsTrigger>
          <TabsTrigger value="chairs">
            <Armchair className="size-3.5" /> Chairs
          </TabsTrigger>
          <TabsTrigger value="equipment">
            <Wrench className="size-3.5" /> Equipment
          </TabsTrigger>
        </TabsList>
        <TabsContent value="rooms">
          <RoomsTab locationId={locationId} canManage={canManage} />
        </TabsContent>
        <TabsContent value="chairs">
          <ChairsTab locationId={locationId} canManage={canManage} />
        </TabsContent>
        <TabsContent value="equipment">
          <EquipmentTab locationId={locationId} canManage={canManage} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function RoomsTab({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const rooms = api.resources.listRooms.useQuery({ locationId });
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState(1);

  const create = api.resources.createRoom.useMutation({
    onSuccess: async () => {
      await utils.resources.listRooms.invalidate({ locationId });
      setName("");
      setCapacity(1);
    },
  });
  const updateStatus = api.resources.updateRoom.useMutation({
    onSuccess: () => utils.resources.listRooms.invalidate({ locationId }),
  });
  const remove = api.resources.deleteRoom.useMutation({
    onSuccess: () => utils.resources.listRooms.invalidate({ locationId }),
  });

  return (
    <Card className="mt-3">
      <CardContent className="flex flex-col gap-4 pt-4">
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ locationId, name, capacity });
            }}
          >
            <Input
              placeholder="Room name"
              className="w-48"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              type="number"
              min={1}
              className="w-24"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
            />
            <Button type="submit" disabled={create.isPending}>
              <Plus className="size-3.5" />
              Add room
            </Button>
          </form>
        )}
        {create.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
          </Alert>
        )}

        {rooms.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : rooms.data?.length === 0 ? (
          <EmptyState icon={DoorOpen} title="No rooms yet" className="py-8" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Capacity</TableHead>
                <TableHead>Chairs</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rooms.data?.map((room) => (
                <TableRow key={room.id}>
                  <TableCell>{room.name}</TableCell>
                  <TableCell>{room.capacity}</TableCell>
                  <TableCell>{room._count.chairs}</TableCell>
                  <TableCell>
                    <StatusSelect
                      value={room.status}
                      disabled={!canManage}
                      onChange={(status) => updateStatus.mutate({ roomId: room.id, status })}
                    />
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate({ roomId: room.id })}
                      >
                        <Trash2 className="size-3.5" />
                        <span className="sr-only">Delete room</span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function ChairsTab({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const chairs = api.resources.listChairs.useQuery({ locationId });
  const rooms = api.resources.listRooms.useQuery({ locationId });
  const [name, setName] = useState("");
  const [roomId, setRoomId] = useState<string | undefined>(undefined);

  const create = api.resources.createChair.useMutation({
    onSuccess: async () => {
      await utils.resources.listChairs.invalidate({ locationId });
      setName("");
      setRoomId(undefined);
    },
  });
  const updateStatus = api.resources.updateChair.useMutation({
    onSuccess: () => utils.resources.listChairs.invalidate({ locationId }),
  });
  const remove = api.resources.deleteChair.useMutation({
    onSuccess: () => utils.resources.listChairs.invalidate({ locationId }),
  });

  return (
    <Card className="mt-3">
      <CardContent className="flex flex-col gap-4 pt-4">
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ locationId, name, roomId });
            }}
          >
            <Input
              placeholder="Chair name"
              className="w-48"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Select value={roomId} onValueChange={(v) => setRoomId(v as string)}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="No room" />
              </SelectTrigger>
              <SelectContent>
                {rooms.data?.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" disabled={create.isPending}>
              <Plus className="size-3.5" />
              Add chair
            </Button>
          </form>
        )}
        {create.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
          </Alert>
        )}

        {chairs.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : chairs.data?.length === 0 ? (
          <EmptyState icon={Armchair} title="No chairs yet" className="py-8" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Room</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {chairs.data?.map((chair) => (
                <TableRow key={chair.id}>
                  <TableCell>{chair.name}</TableCell>
                  <TableCell>{chair.room?.name ?? "—"}</TableCell>
                  <TableCell>
                    <StatusSelect
                      value={chair.status}
                      disabled={!canManage}
                      onChange={(status) => updateStatus.mutate({ chairId: chair.id, status })}
                    />
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate({ chairId: chair.id })}
                      >
                        <Trash2 className="size-3.5" />
                        <span className="sr-only">Delete chair</span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function EquipmentTab({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const equipment = api.resources.listEquipment.useQuery({ locationId });
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState(1);

  const create = api.resources.createEquipment.useMutation({
    onSuccess: async () => {
      await utils.resources.listEquipment.invalidate({ locationId });
      setName("");
      setQuantity(1);
    },
  });
  const updateStatus = api.resources.updateEquipment.useMutation({
    onSuccess: () => utils.resources.listEquipment.invalidate({ locationId }),
  });
  const remove = api.resources.deleteEquipment.useMutation({
    onSuccess: () => utils.resources.listEquipment.invalidate({ locationId }),
  });

  return (
    <Card className="mt-3">
      <CardContent className="flex flex-col gap-4 pt-4">
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ locationId, name, quantity });
            }}
          >
            <Input
              placeholder="Equipment name"
              className="w-48"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              type="number"
              min={1}
              className="w-24"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
            <Button type="submit" disabled={create.isPending}>
              <Plus className="size-3.5" />
              Add equipment
            </Button>
          </form>
        )}
        {create.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
          </Alert>
        )}

        {equipment.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : equipment.data?.length === 0 ? (
          <EmptyState icon={Wrench} title="No equipment yet" className="py-8" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {equipment.data?.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.name}</TableCell>
                  <TableCell>{item.quantity}</TableCell>
                  <TableCell>
                    <StatusSelect
                      value={item.status}
                      disabled={!canManage}
                      onChange={(status) => updateStatus.mutate({ equipmentId: item.id, status })}
                    />
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate({ equipmentId: item.id })}
                      >
                        <Trash2 className="size-3.5" />
                        <span className="sr-only">Delete equipment</span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function StatusSelect({
  value,
  disabled,
  onChange,
}: {
  value: ResourceStatus;
  disabled: boolean;
  onChange: (status: ResourceStatus) => void;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(v) => onChange(v as ResourceStatus)}>
      <SelectTrigger className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STATUS_OPTIONS.map((s) => (
          <SelectItem key={s} value={s}>
            {s.charAt(0) + s.slice(1).toLowerCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
