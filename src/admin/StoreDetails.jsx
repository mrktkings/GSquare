import { useState } from 'react'
import Field, { isEmail } from '../components/Field.jsx'
import useLoad from '../hooks/useLoad.js'
import { loadSettings, saveSettings } from './settings.js'
import { shopChanged } from './shopChanged.js'
import { Head, LoadError, Loading, Panel, useToast } from './ui.jsx'

const SOCIAL = [
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['pinterest', 'Pinterest'],
  ['tiktok', 'TikTok'],
]
const KEYS = ['store_email', 'phone', 'whatsapp', 'hours', ...SOCIAL.map(([k]) => k)]

export default function StoreDetails() {
  const [toast, say] = useToast()
  const { data, error, reload } = useLoad(loadSettings, [])
  if (!data) return error ? <LoadError onRetry={reload} /> : <Loading />
  return (
    <>
      <Head title="Store details" note="How shoppers reach you. Shown in the footer, on the Contact page and in emails. Anything left empty isn’t shown." />
      <Details key={data.updated_at} start={data} onSaved={() => { say('Saved'); shopChanged({ meta: false }); reload() }} />
      {toast}
    </>
  )
}

function Details({ start, onSaved }) {
  const [f, setForm] = useState(() => Object.fromEntries(KEYS.map((k) => [k, start[k]])))
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const changed = KEYS.some((k) => f[k] !== start[k])
  const field = (key, label, more) => <Field label={label} value={f[key]} problem={problems[key]} onChange={(e) => { setForm({ ...f, [key]: e.target.value }); setProblems({ ...problems, [key]: undefined, form: undefined }) }} {...more} />

  const submit = async (e) => {
    e.preventDefault()
    const values = Object.fromEntries(KEYS.map((k) => [k, f[k].trim()]))
    const found = {}
    if (!isEmail(values.store_email)) found.store_email = 'Enter a valid email address.'
    for (const k of ['phone', 'whatsapp']) if (values[k] && values[k].replace(/\D/g, '').length < 10) found[k] = 'Enter the whole number, with its area code.'
    for (const [k, label] of SOCIAL) {
      if (values[k] && !/^https:\/\//.test(values[k])) values[k] = `https://${values[k].replace(/^http:\/\//, '')}`
      // The site's front page isn't the shop's own page.
      if (values[k] && !/^https:\/\/[^/]+\/[^/]/.test(values[k])) found[k] = `Paste the link to the shop’s own ${label} page.`
    }
    setProblems(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await saveSettings(values)
      onSaved()
    } catch (err) {
      console.error(err)
      setProblems({ form: 'That didn’t save. Please try again.' })
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="offers">
        <Panel title="Contact">
          <div className="form">
            {field('store_email', 'Email', { type: 'email' })}
            {field('phone', 'Phone', { type: 'tel', maxLength: 30, optional: true })}
            {field('whatsapp', 'WhatsApp number', { type: 'tel', maxLength: 30, optional: true })}
            {field('hours', 'Opening hours', { maxLength: 120, optional: true })}
          </div>
        </Panel>
        <Panel title="Social pages">
          <div className="form">{SOCIAL.map(([k, label]) => <div key={k}>{field(k, label, { type: 'url', placeholder: `https://${k}.com/…`, optional: true })}</div>)}</div>
        </Panel>
      </div>
      {(changed || problems.form) && (
        <div className="savebar">
          <p className={problems.form ? 'problem' : ''}>{problems.form || 'Changes not saved'}</p>
          <button type="button" className="btn btn--ghost" onClick={() => { setForm(Object.fromEntries(KEYS.map((k) => [k, start[k]]))); setProblems({}) }}>
            Undo
          </button>
          <button type="submit" className="btn btn--brass" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </form>
  )
}
