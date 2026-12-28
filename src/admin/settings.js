import { backend, run } from '../lib/backend.js'

// The shop's one row of settings, edited on the Offers and Store details pages.
export const loadSettings = () => run(backend.from('settings').select('*').single())
export const saveSettings = (values) => run(backend.from('settings').update(values).eq('id', true))
