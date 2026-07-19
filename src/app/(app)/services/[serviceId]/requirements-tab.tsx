"use client";

import { useEffect, useState } from "react";
import { Trash2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface SkillReq {
  skillId: string;
  skill: { id: string; name: string };
}
interface EquipmentReq {
  equipmentId: string;
  quantity: number;
  equipment: { id: string; name: string };
}

export function RequirementsTab({
  serviceId,
  skillReqs,
  equipmentReqs,
  canUpdate,
}: {
  serviceId: string;
  skillReqs: SkillReq[];
  equipmentReqs: EquipmentReq[];
  canUpdate: boolean;
}) {
  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <SkillRequirements serviceId={serviceId} skillReqs={skillReqs} canUpdate={canUpdate} />
      <EquipmentRequirements
        serviceId={serviceId}
        equipmentReqs={equipmentReqs}
        canUpdate={canUpdate}
      />
    </div>
  );
}

function SkillRequirements({
  serviceId,
  skillReqs,
  canUpdate,
}: {
  serviceId: string;
  skillReqs: SkillReq[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const allSkills = api.skills.list.useQuery();
  const [selectedSkillId, setSelectedSkillId] = useState("");

  const setSkills = api.services.setSkillRequirements.useMutation({
    onSuccess: async () => {
      await utils.services.get.invalidate({ serviceId });
      setSelectedSkillId("");
    },
  });

  const assignedIds = skillReqs.map((r) => r.skillId);
  const available = (allSkills.data ?? []).filter((s) => !assignedIds.includes(s.id));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Required skills</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canUpdate && (
          <div className="flex items-end gap-2">
            <Select value={selectedSkillId} onValueChange={(v) => setSelectedSkillId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Add a required skill" />
              </SelectTrigger>
              <SelectContent>
                {available.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!selectedSkillId || setSkills.isPending}
              onClick={() =>
                setSkills.mutate({ serviceId, skillIds: [...assignedIds, selectedSkillId] })
              }
            >
              Add
            </Button>
          </div>
        )}
        {setSkills.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(setSkills.error)}</AlertDescription>
          </Alert>
        )}
        {skillReqs.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Any staff member can perform this service.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {skillReqs.map((r) => (
              <li
                key={r.skillId}
                className="bg-muted flex items-center gap-1.5 rounded-full px-3 py-1 text-sm"
              >
                {r.skill.name}
                {canUpdate && (
                  <button
                    type="button"
                    className="hover:text-destructive"
                    onClick={() =>
                      setSkills.mutate({
                        serviceId,
                        skillIds: assignedIds.filter((id) => id !== r.skillId),
                      })
                    }
                    aria-label={`Remove ${r.skill.name}`}
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function EquipmentRequirements({
  serviceId,
  equipmentReqs,
  canUpdate,
}: {
  serviceId: string;
  equipmentReqs: EquipmentReq[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const [selectedEquipmentId, setSelectedEquipmentId] = useState("");
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (!locationId && locations.data && locations.data.length > 0) {
      setLocationId(locations.data.find((l) => l.isPrimary)?.id ?? locations.data[0]!.id);
    }
  }, [locations.data, locationId]);

  const equipment = api.resources.listEquipment.useQuery({ locationId }, { enabled: !!locationId });

  const setEquipmentReqs = api.services.setEquipmentRequirements.useMutation({
    onSuccess: async () => {
      await utils.services.get.invalidate({ serviceId });
      setSelectedEquipmentId("");
      setQuantity(1);
    },
  });

  const current = equipmentReqs.map((r) => ({ equipmentId: r.equipmentId, quantity: r.quantity }));
  const assignedIds = current.map((r) => r.equipmentId);
  const available = (equipment.data ?? []).filter((e) => !assignedIds.includes(e.id));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Required equipment</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canUpdate && (
          <div className="flex flex-col gap-2">
            <Select value={locationId} onValueChange={(v) => setLocationId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {locations.data?.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-end gap-2">
              <Select
                value={selectedEquipmentId}
                onValueChange={(v) => setSelectedEquipmentId(v as string)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Add required equipment" />
                </SelectTrigger>
                <SelectContent>
                  {available.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={1}
                className="w-20"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
              <Button
                disabled={!selectedEquipmentId || setEquipmentReqs.isPending}
                onClick={() =>
                  setEquipmentReqs.mutate({
                    serviceId,
                    equipment: [...current, { equipmentId: selectedEquipmentId, quantity }],
                  })
                }
              >
                Add
              </Button>
            </div>
          </div>
        )}
        {setEquipmentReqs.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(setEquipmentReqs.error)}</AlertDescription>
          </Alert>
        )}
        {equipmentReqs.length === 0 ? (
          <p className="text-muted-foreground text-sm">No equipment required.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {equipmentReqs.map((r) => (
              <li key={r.equipmentId} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5">
                  <Wrench className="size-3.5" />
                  {r.equipment.name} × {r.quantity}
                </span>
                {canUpdate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      setEquipmentReqs.mutate({
                        serviceId,
                        equipment: current.filter((c) => c.equipmentId !== r.equipmentId),
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove {r.equipment.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
