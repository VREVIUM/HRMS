import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

const inputClasses =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:bg-gray-50 disabled:text-gray-500'

interface FieldShellProps {
  label: string
  htmlFor: string
  error?: string
  children: ReactNode
}

function FieldShell({ label, htmlFor, error, children }: FieldShellProps) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  error?: string
  hint?: string
}

export function TextField({ label, error, hint, ...props }: TextFieldProps) {
  const generatedId = useId()
  const id = props.name ? `field-${props.name}` : generatedId
  return (
    <FieldShell label={label} htmlFor={id} error={error}>
      <input id={id} {...props} className={inputClasses} />
      {hint && !error && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </FieldShell>
  )
}

interface SelectFieldProps {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  error?: string
  disabled?: boolean
  placeholder?: string
  hint?: string
}

export function SelectField({
  label,
  name,
  value,
  onChange,
  options,
  error,
  disabled,
  placeholder,
  hint,
}: SelectFieldProps) {
  return (
    <FieldShell label={label} htmlFor={`field-${name}`} error={error}>
      <select
        id={`field-${name}`}
        name={name}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={inputClasses}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && !error && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </FieldShell>
  )
}

interface TextAreaFieldProps {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
  error?: string
  rows?: number
  maxLength?: number
  placeholder?: string
}

export function TextAreaField({
  label,
  name,
  value,
  onChange,
  error,
  rows = 3,
  maxLength,
  placeholder,
}: TextAreaFieldProps) {
  return (
    <FieldShell label={label} htmlFor={`field-${name}`} error={error}>
      <textarea
        id={`field-${name}`}
        name={name}
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={inputClasses}
      />
    </FieldShell>
  )
}
