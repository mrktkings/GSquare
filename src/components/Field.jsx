import { useId } from 'react'

// A labelled form field with its problem underneath. `as` can be 'textarea' or 'select'.
export default function Field({ label, hint, problem, as: Tag = 'input', optional, className = '', children, ...rest }) {
  const id = useId()
  const notes = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(' ') || undefined
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span className="soft"> (optional)</span>}
      </label>
      {hint && (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <Tag id={id} aria-invalid={!!problem || undefined} aria-describedby={notes} {...rest}>
        {children}
      </Tag>
      {problem && (
        <p className="problem" id={`${id}-problem`} role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}

export const isEmail = (text) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text.trim())

// Moves to the first field with a problem, so nobody has to hunt for it.
export const focusProblem = (form) => requestAnimationFrame(() => form?.querySelector('[aria-invalid="true"]')?.focus())
