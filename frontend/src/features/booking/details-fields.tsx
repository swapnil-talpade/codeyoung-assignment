import type { ComponentProps } from "react"

import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  fieldId,
  type Details,
  type DetailsErrors,
  type DetailsField,
} from "@/features/booking/details"

/** The server's limit for a name. */
const NAME_MAX_LENGTH = 80

interface DetailsFieldsProps {
  details: Details
  errors: DetailsErrors
  onChange: (field: DetailsField, value: string) => void
}

export function DetailsFields({ details, errors, onChange }: DetailsFieldsProps) {
  const shared = { details, errors, onChange }

  return (
    <FieldGroup className="sm:grid-cols-2">
      <DetailsInput
        {...shared}
        field="parentName"
        label="Your name"
        autoComplete="name"
        maxLength={NAME_MAX_LENGTH}
        required
      />
      <DetailsInput
        {...shared}
        field="email"
        label="Your email"
        type="email"
        inputMode="email"
        autoComplete="email"
        spellCheck={false}
        // The longest address there can be. Cut short without a word, a long one would
        // become an address that is not theirs.
        maxLength={254}
        required
      />
      <DetailsInput
        {...shared}
        field="childName"
        label="Your child's name"
        autoComplete="off"
        maxLength={NAME_MAX_LENGTH}
        required
      />
      <DetailsInput
        {...shared}
        field="grade"
        label="Grade (optional)"
        description="A number from 1 to 12."
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
      />
    </FieldGroup>
  )
}

interface DetailsInputProps
  extends DetailsFieldsProps, Omit<ComponentProps<"input">, "onChange" | "value" | "id"> {
  field: DetailsField
  label: string
  description?: string
}

function DetailsInput({
  field,
  label,
  description,
  details,
  errors,
  onChange,
  ...inputProps
}: DetailsInputProps) {
  const id = fieldId(field)
  const error = errors[field]
  const describedBy = [description && `${id}-description`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ")

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={field}
        value={details[field]}
        onChange={(event) => onChange(field, event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...inputProps}
      />
      {/* Below the input, so inputs side by side stay level whether or not they have a hint. */}
      {description ? <FieldDescription id={`${id}-description`}>{description}</FieldDescription> : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  )
}
