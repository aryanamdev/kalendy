import { requireApiKey } from "@/server/api-auth";
import { withOrgContext } from "@/server/db/org-context";
import * as customersService from "@/features/customers/server/service";
import { createCustomerSchema, listCustomersSchema } from "@/features/customers/schemas";

/**
 * Public REST API (phase-16-platform.md §2) — Bearer-key auth via `requireApiKey`, everything
 * else delegates straight to the same service functions the tRPC app uses, so a third-party
 * integration and the app's own UI are always kept in sync by construction.
 */
export async function GET(req: Request) {
  const result = await requireApiKey(req);
  if ("error" in result) return result.error;

  const { searchParams } = new URL(req.url);
  const parsed = listCustomersSchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    status: searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid query parameters.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const customers = await withOrgContext(result.auth.organizationId, (scopedDb) =>
    customersService.listCustomers(scopedDb, parsed.data),
  );
  return Response.json({ data: customers });
}

export async function POST(req: Request) {
  const result = await requireApiKey(req);
  if ("error" in result) return result.error;

  const body = await req.json().catch(() => null);
  const parsed = createCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request body.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const customer = await withOrgContext(result.auth.organizationId, (scopedDb) =>
      customersService.createCustomer(
        scopedDb,
        result.auth.organizationId,
        result.auth.createdByUserId,
        parsed.data,
      ),
    );
    return Response.json({ data: customer }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the customer.";
    return Response.json({ error: message }, { status: 400 });
  }
}
