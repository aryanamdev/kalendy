"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { ProductsTab } from "./products-tab";
import { VendorsTab } from "./vendors-tab";
import { StockTab } from "./stock-tab";
import { TransfersTab } from "./transfers-tab";
import { PurchaseOrdersTab } from "./purchase-orders-tab";

export default function InventoryPage() {
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const activeLocationId =
    locationId || locations.data?.find((l) => l.isPrimary)?.id || locations.data?.[0]?.id || "";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Inventory"
        description="Products, vendors, stock levels, transfers, and purchase orders."
      />

      <Select
        value={activeLocationId}
        onValueChange={(v) => setLocationId(v as string)}
        items={locations.data?.map((l) => ({ label: l.name, value: l.id }))}
      >
        <SelectTrigger className="w-48">
          <SelectValue placeholder="Location" />
        </SelectTrigger>
        <SelectContent>
          {locations.data?.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="vendors">Vendors</TabsTrigger>
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="transfers">Transfers</TabsTrigger>
          <TabsTrigger value="purchase-orders">Purchase Orders</TabsTrigger>
        </TabsList>
        <TabsContent value="products">
          <ProductsTab />
        </TabsContent>
        <TabsContent value="vendors">
          <VendorsTab />
        </TabsContent>
        <TabsContent value="stock">
          {activeLocationId && <StockTab locationId={activeLocationId} />}
        </TabsContent>
        <TabsContent value="transfers">
          {activeLocationId && (
            <TransfersTab locationId={activeLocationId} locations={locations.data ?? []} />
          )}
        </TabsContent>
        <TabsContent value="purchase-orders">
          {activeLocationId && <PurchaseOrdersTab locationId={activeLocationId} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
