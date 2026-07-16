"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface AssignedSkill {
  skillId: string;
  proficiency: "BEGINNER" | "INTERMEDIATE" | "EXPERT";
  skill: { id: string; name: string };
}

export function SkillsTab({
  staffId,
  assignedSkills,
  canUpdate,
}: {
  staffId: string;
  assignedSkills: AssignedSkill[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const allSkills = api.skills.list.useQuery();
  const [selectedSkillId, setSelectedSkillId] = useState("");

  const assign = api.staff.assignSkill.useMutation({
    onSuccess: async () => {
      await utils.staff.get.invalidate({ staffId });
      setSelectedSkillId("");
    },
  });
  const unassign = api.staff.unassignSkill.useMutation({
    onSuccess: () => utils.staff.get.invalidate({ staffId }),
  });

  const assignedIds = new Set(assignedSkills.map((s) => s.skillId));
  const available = (allSkills.data ?? []).filter((s) => !assignedIds.has(s.id));

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        {canUpdate && (
          <div className="flex items-end gap-2">
            <Select value={selectedSkillId} onValueChange={(v) => setSelectedSkillId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a skill to assign" />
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
              disabled={!selectedSkillId || assign.isPending}
              onClick={() =>
                selectedSkillId && assign.mutate({ staffId, skillId: selectedSkillId })
              }
            >
              Assign
            </Button>
          </div>
        )}
        {assign.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(assign.error)}</AlertDescription>
          </Alert>
        )}

        {assignedSkills.length === 0 ? (
          <EmptyState icon={Sparkles} title="No skills tagged yet" className="py-8" />
        ) : (
          <ul className="flex flex-wrap gap-2">
            {assignedSkills.map((s) => (
              <li key={s.skillId}>
                <Badge variant="outline" className="gap-1.5 py-1">
                  {s.skill.name}
                  <span className="text-muted-foreground text-xs">
                    {s.proficiency.toLowerCase()}
                  </span>
                  {canUpdate && (
                    <button
                      type="button"
                      className="hover:text-destructive"
                      onClick={() => unassign.mutate({ staffId, skillId: s.skillId })}
                      aria-label={`Remove ${s.skill.name}`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
