import { STATES } from '../data/catalog.js'
import Field from './Field.jsx'

export const EMPTY_ADDRESS = { name: '', line1: '', line2: '', city: '', state: '', zip: '', phone: '' }

// What's wrong with each field, or false. src/server/address.ts checks the same again.
export const ADDRESS_CHECKS = {
  name: (v) => v.trim().length < 2 && 'Enter the full name for delivery.',
  line1: (v) => v.trim().length < 3 && 'Enter the street address.',
  city: (v) => v.trim().length < 2 && 'Enter the city.',
  state: (v) => !v && 'Choose the state.',
  zip: (v) => !/^\d{5}(-\d{4})?$/.test(v.trim()) && 'Enter a 5-digit ZIP code.',
  phone: (v) => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length !== 10 && 'Enter a 10-digit US phone number.',
}

// `bind(name)` gives a field its value, handlers and problem.
export default function AddressFields({ bind }) {
  return (
    <>
      <Field label="Full name" name="name" autoComplete="name" {...bind('name')} />
      <Field label="Street address" name="line1" autoComplete="address-line1" {...bind('line1')} />
      <Field label="Apartment, suite or floor" name="line2" autoComplete="address-line2" optional {...bind('line2')} />
      <Field label="City" name="city" autoComplete="address-level2" {...bind('city')} />
      <div className="pairs">
        <Field label="State" name="state" as="select" autoComplete="address-level1" {...bind('state')}>
          <option value="">Choose</option>
          {Object.entries(STATES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Field>
        <Field label="ZIP code" name="zip" inputMode="numeric" autoComplete="postal-code" maxLength={10} {...bind('zip')} />
      </div>
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" hint="For the delivery driver." {...bind('phone')} />
    </>
  )
}
