"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Contact, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { CreateCustomerDialog } from "./create-customer-dialog";

export default function CustomersPage() {
  const org = api.organizations.get.useQuery();
  const [search, setSearch] = useState("");
  const customers = api.customers.list.useQuery({ search: search || undefined });
  const [createOpen, setCreateOpen] = useState(false);
  const canCreate = org.data?.permissions.includes("customers:create") ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Customers"
        description="Every customer relationship, in one place."
        action={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              Add customer
            </Button>
          ) : undefined
        }
      />

      <div className="relative max-w-sm">
        <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          placeholder="Search by name, email, or phone"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {customers.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : customers.data?.length === 0 ? (
        <EmptyState
          icon={Contact}
          title="Add your first customer"
          action={
            canCreate ? (
              <Button onClick={() => setCreateOpen(true)}>Add customer</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {customers.data?.map((c) => (
            <Link key={c.id} href={`/customers/${c.id}`}>
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{c.name}</CardTitle>
                    {c.status === "ARCHIVED" && <Badge variant="secondary">Archived</Badge>}
                  </div>
                  <CardDescription>{c.email ?? c.phone ?? "No contact info"}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {customers.data?.length === 100 && (
        <p className="text-muted-foreground text-xs">
          Showing the first 100 results — refine your search to narrow this down.
        </p>
      )}

      <CreateCustomerDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
