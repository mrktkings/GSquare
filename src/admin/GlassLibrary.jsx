import { useState } from 'react'
import Field from '../components/Field.jsx'
import { PhotoIcon, PlusIcon } from '../components/Icons.jsx'
import { GLASS_FAMILIES } from '../data/catalog.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { plural } from '../lib/format.js'
import { uploadPhoto } from './images.js'
import { isTaken, slugify } from './money.js'
import { shopChanged } from './shopChanged.js'
import { Dialog, Head, LoadError, Loading, useToast } from './ui.jsx'

export default function GlassLibrary() {
  const [editing, setEditing] = useState(null)
  const [toast, say] = useToast()
  const { data, error, reload } = useLoad(async () => {
    const [glasses, used] = await Promise.all([run(backend.from('glasses').select('*').order('position')), run(backend.from('product_variants').select('glass').not('glass', 'is', null))])
    return glasses.map((g) => ({ ...g, used: used.filter((v) => v.glass === g.id).length }))
  }, [])

  return (
    <>
      <Head title="Glass library" note="Every glass a light can come in, with the swatch shoppers pick it by.">
        <button type="button" className="btn" onClick={() => setEditing({ family: 'mosaic', name: '', description: '', swatch: null })}>
          <PlusIcon size={19} /> Add a glass
        </button>
      </Head>
      {error && <LoadError onRetry={reload} />}
      {!data && !error && <Loading />}
      {data &&
        GLASS_FAMILIES.map((f) => (
          <section key={f.id} className="group" aria-labelledby={`fam-${f.id}`}>
            <h2 id={`fam-${f.id}`}>{f.label}</h2>
            <ul className="glassgrid">
              {data
                .filter((g) => g.family === f.id)
                .map((g) => (
                  <li key={g.id}>
                    <button type="button" className="panel" onClick={() => setEditing(g)}>
                      {g.swatch ? <img src={g.swatch} alt="" width="88" height="88" loading="lazy" /> : <span className="photo-none" />}
                      <strong>{g.name}</strong>
                      <small className="soft">{g.used ? plural(g.used, 'light') : 'Not used yet'}</small>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      {editing && (
        <GlassForm
          glass={editing}
          last={Math.max(0, ...(data ?? []).map((g) => g.position))}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null)
            say(message)
            shopChanged()
            reload()
          }}
        />
      )}
      {toast}
    </>
  )
}

function GlassForm({ glass, last, onClose, onDone }) {
  const [g, setGlass] = useState(glass)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const set = (key) => (e) => setGlass({ ...g, [key]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    const name = g.name.trim()
    if (!name) return setProblem('Give it a name.')
    if (!g.swatch) return setProblem('Add a close-up photo.')
    setBusy('Saving…')
    const row = { name, family: g.family, description: g.description.trim(), swatch: g.swatch }
    try {
      if (glass.id) {
        await run(backend.from('glasses').update(row).eq('id', glass.id))
        // The name shoppers see is on each product's option too.
        if (name !== glass.name) await run(backend.from('product_variants').update({ name }).eq('glass', glass.id).eq('name', glass.name))
      } else await run(backend.from('glasses').insert({ ...row, id: slugify(name), position: last + 1 }))
      onDone(`${name} saved`)
    } catch (err) {
      console.error(err)
      setProblem(isTaken(err) ? 'There’s already a glass with this name.' : 'That didn’t save. Please try again.')
      setBusy('')
    }
  }

  return (
    <Dialog title={glass.id ? glass.name : 'New glass'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="swatchpick">
          {g.swatch ? <img src={g.swatch} alt="" width="120" height="120" /> : <span className="photo-none" />}
          <label className="btn btn--line btn--small">
            <PhotoIcon size={18} /> {busy === 'Uploading…' ? busy : g.swatch ? 'Change photo' : 'Add a close-up'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files[0]
                e.target.value = ''
                if (!file) return
                setBusy('Uploading…')
                setProblem('')
                try {
                  const swatch = await uploadPhoto(file, { square: 480 })
                  setGlass((now) => ({ ...now, swatch }))
                } catch (err) {
                  setProblem(err.message)
                }
                setBusy('')
              }}
            />
          </label>
        </div>
        <Field label="Name" value={g.name} maxLength={60} onChange={set('name')} />
        <Field label="Kind" as="select" value={g.family} onChange={set('family')}>
          {GLASS_FAMILIES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </Field>
        <Field label="Description" as="textarea" rows={2} maxLength={300} value={g.description} onChange={set('description')} hint="One sentence, shown when it’s picked." />
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="btn" disabled={!!busy}>
            {busy || 'Save'}
          </button>
          {glass.id &&
            (glass.used ? (
              <p className="soft">Used by {plural(glass.used, 'light')}, so it can’t be deleted.</p>
            ) : (
              <button
                type="button"
                className="link link--bad"
                disabled={!!busy}
                onClick={async () => {
                  try {
                    await run(backend.from('glasses').delete().eq('id', glass.id))
                    onDone(`${glass.name} deleted`)
                  } catch (err) {
                    console.error(err)
                    setProblem('That didn’t work. Please try again.')
                  }
                }}
              >
                Delete
              </button>
            ))}
        </div>
      </form>
    </Dialog>
  )
}
