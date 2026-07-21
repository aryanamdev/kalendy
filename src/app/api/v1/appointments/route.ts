import { requireApiKey } from "@/server/api-auth";
import { withOrgContext } from "@/server/db/org-context";
import * as appointmentsService from "@/features/appointments/server/service";
import { createAppointmentSchema, listRangeSchema } from "@/features/appointments/schemas";

export async function GET(req: Request) {
  const result = await requireApiKey(req);
  if ("error" in result) return result.error;

  const { searchParams } = new URL(req.url);
  const parsed = listRangeSchema.safeParse({
    locationId: searchParams.get("locationId") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
  });
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid query parameters.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const appointments = await withOrgContext(result.auth.organizationId, (scopedDb) =>
    appointmentsService.listRange(scopedDb, parsed.data),
  );
  return Response.json({ data: appointments });
}

export async function POST(req: Request) {
  const result = await requireApiKey(req);
  if ("error" in result) return result.error;

  const body = await req.json().catch(() => null);
  const parsed = createAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request body.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const appointment = await withOrgContext(result.auth.organizationId, (scopedDb) =>
      appointmentsService.createAppointment(
        scopedDb,
        result.auth.organizationId,
        result.auth.createdByUserId,
        parsed.data,
      ),
    );
    return Response.json({ data: appointment }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the appointment.";
    return Response.json({ error: message }, { status: 400 });
  }
}
