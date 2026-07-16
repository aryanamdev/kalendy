"use client";

import { useRouter } from "next/navigation";
import { ChevronsUpDown, Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/trpc/client";

export function OrgSwitcher({
  currentName,
  currentId,
}: {
  currentName: string;
  currentId: string;
}) {
  const router = useRouter();
  const utils = api.useUtils();
  const me = api.auth.me.useQuery();
  const switchActive = api.organizations.switchActive.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push("/team");
      router.refresh();
    },
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="w-full justify-between px-2 font-medium" />}
      >
        <span className="truncate">{currentName}</span>
        <ChevronsUpDown className="text-muted-foreground size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        {me.data?.memberships.map((m) => (
          <DropdownMenuItem
            key={m.organizationId}
            disabled={switchActive.isPending}
            onClick={() => {
              if (m.organizationId !== currentId)
                switchActive.mutate({ organizationId: m.organizationId });
            }}
          >
            <span className="flex-1 truncate">{m.organization.name}</span>
            {m.organizationId === currentId && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/onboarding")}>
          <Plus className="size-3.5" />
          Create organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
