"use client";

import type { UseFormRegister } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/layout/form-field";

type LocationFieldName =
  | "name"
  | "timezone"
  | "address1"
  | "address2"
  | "city"
  | "state"
  | "postalCode"
  | "country"
  | "phone"
  | "email";

/**
 * Shared between the create and edit location forms, whose zod schemas differ only in which of
 * these fields are required — a structural prop type (rather than a shared `UseFormReturn<T>`
 * generic) is what lets both forms' distinct schemas satisfy this without an `any` escape hatch.
 */
interface LocationFormLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- register's field-value generic differs between the create/update schemas; only the field-name union needs to be exact.
  register: UseFormRegister<any>;
  formState: { errors: Partial<Record<LocationFieldName, { message?: string } | undefined>> };
}

/** Shared address/contact fields for the create and edit location forms. */
export function LocationFormFields({
  form,
  disabled,
}: {
  form: LocationFormLike;
  disabled?: boolean;
}) {
  return (
    <>
      <FormField id="loc-name" label="Location name" error={form.formState.errors.name?.message}>
        <Input id="loc-name" disabled={disabled} {...form.register("name")} />
      </FormField>
      <FormField id="loc-timezone" label="Timezone" error={form.formState.errors.timezone?.message}>
        <Input
          id="loc-timezone"
          placeholder="America/New_York"
          disabled={disabled}
          {...form.register("timezone")}
        />
      </FormField>
      <FormField id="loc-address1" label="Address" error={form.formState.errors.address1?.message}>
        <Input id="loc-address1" disabled={disabled} {...form.register("address1")} />
      </FormField>
      <FormField
        id="loc-address2"
        label="Address line 2"
        error={form.formState.errors.address2?.message}
      >
        <Input id="loc-address2" disabled={disabled} {...form.register("address2")} />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField id="loc-city" label="City" error={form.formState.errors.city?.message}>
          <Input id="loc-city" disabled={disabled} {...form.register("city")} />
        </FormField>
        <FormField id="loc-state" label="State" error={form.formState.errors.state?.message}>
          <Input id="loc-state" disabled={disabled} {...form.register("state")} />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <FormField
          id="loc-postal"
          label="Postal code"
          error={form.formState.errors.postalCode?.message}
        >
          <Input id="loc-postal" disabled={disabled} {...form.register("postalCode")} />
        </FormField>
        <FormField id="loc-country" label="Country" error={form.formState.errors.country?.message}>
          <Input
            id="loc-country"
            placeholder="US"
            maxLength={2}
            disabled={disabled}
            {...form.register("country")}
          />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <FormField id="loc-phone" label="Phone" error={form.formState.errors.phone?.message}>
          <Input id="loc-phone" disabled={disabled} {...form.register("phone")} />
        </FormField>
        <FormField id="loc-email" label="Email" error={form.formState.errors.email?.message}>
          <Input id="loc-email" type="email" disabled={disabled} {...form.register("email")} />
        </FormField>
      </div>
    </>
  );
}
