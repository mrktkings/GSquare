import { useEffect, useRef, useState } from 'react'
import Field, { focusProblem, isEmail } from '../components/Field.jsx'
import { CloseIcon, PhotoIcon } from '../components/Icons.jsx'
import Photo from '../components/Photo.jsx'
import usePageTitle from '../hooks/usePageTitle.js'
import { send } from '../lib/api.js'
import { jpegUnder, onWhite, shrink } from '../lib/photo.js'
import { plural } from '../lib/format.js'
import { trackLead } from '../lib/pixel.js'

const MAX_PHOTOS = 5
const shot = (path) => `/media/products/${path}.webp`

export default function Custom() {
  usePageTitle('Custom and trade')
  return (
    <div className="project">
      <div className="wrap page-head">
        <h1>Made to your measurements</h1>
        <p>Tell us what you need. We reply within one business day.</p>
      </div>
      <div className="wrap project__photos">
        <Photo src={shot('patra-double-sconce/opal-cone-bathroom')} alt="Two double sconces either side of a bathroom mirror" sizes="(max-width: 700px) 100vw, 40vw" eager />
        <Photo src={shot('lata-chandelier/amber-chevron-foyer')} alt="A chandelier in a two-story foyer" sizes="(max-width: 700px) 50vw, 30vw" eager />
        <Photo src={shot('jali-candle-sconce/quilted-frost-dining')} alt="A sconce above a dining room sideboard" sizes="(max-width: 700px) 50vw, 30vw" />
      </div>
      <div className="wrap project__cols">
        <ProjectForm />
        <aside>
          <h2>How it works</h2>
          <ol>
            <li>You send the idea.</li>
            <li>We send a price.</li>
            <li>You approve the drawing.</li>
            <li>We make it and ship it.</li>
          </ol>
          <h2>For the trade</h2>
          <p>Choose “A trade project” in the form and we’ll set up trade terms.</p>
        </aside>
      </div>
    </div>
  )
}

function ProjectForm() {
  const [who, setWho] = useState('home')
  const [photos, setPhotos] = useState([]) // [{ blob, url }]
  const [problems, setProblems] = useState({})
  const [state, setState] = useState('idle')
  const [kept, setKept] = useState(0)
  const input = useRef(null)
  const urls = useRef([])
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), [])

  const add = async (files) => {
    setProblems((p) => ({ ...p, photos: null }))
    const room = MAX_PHOTOS - photos.length
    const list = [...files]
    if (list.length > room) setProblems((p) => ({ ...p, photos: `You can send up to ${MAX_PHOTOS} photos.` }))
    for (const file of list.slice(0, room)) {
      try {
        const blob = await jpegUnder(1_200_000, onWhite(await shrink(file, 1800)))
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        setPhotos((p) => [...p, { blob, url }])
      } catch (err) {
        setProblems((p) => ({ ...p, photos: err.message }))
      }
    }
    if (input.current) input.current.value = ''
  }

  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = Object.fromEntries(new FormData(form))
    const found = {
      ...(!v.name.trim() && { name: 'Enter your name.' }),
      ...(!isEmail(v.email) && { email: 'Enter a valid email address.' }),
      ...(!v.message.trim() && { message: 'Tell us a little about the project.' }),
    }
    setProblems(found)
    if (Object.keys(found).length) return focusProblem(form)
    setState('sending')
    try {
      const body = new FormData()
      body.append(
        'request',
        JSON.stringify({
          name: v.name,
          email: v.email,
          phone: v.phone,
          message: v.message,
          details: { Company: v.company, 'Working on': who === 'trade' ? 'Trade project' : 'My home', Room: v.room, 'How many': v.howMany, Finish: v.finish, Size: v.size, 'Needed by': v.neededBy, Budget: v.budget },
        }),
      )
      photos.forEach((p, i) => body.append('photos', p.blob, `${i + 1}.jpg`))
      const answer = await send('project', body)
      trackLead('Project')
      setKept(answer.photos)
      setState('done')
      window.scrollTo({ top: form.offsetTop - 140 })
    } catch (err) {
      setProblems({ ...(err.field ? { [err.field]: err.message } : { form: err.message }) })
      setState('idle')
    }
  }

  if (state === 'done') {
    return (
      <div className="sent" role="status">
        <h2>Thank you, we’ve got your project</h2>
        <p>We’ll reply by email within one business day.</p>
        {photos.length > 0 && kept < photos.length && <p>{kept ? `Only ${plural(kept, 'photo')} arrived.` : 'Your photos didn’t arrive.'} Please send them again when we reply.</p>}
      </div>
    )
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="seg" role="group" aria-label="Who is it for?">
        <button type="button" aria-pressed={who === 'home'} onClick={() => setWho('home')}>
          My home
        </button>
        <button type="button" aria-pressed={who === 'trade'} onClick={() => setWho('trade')}>
          A trade project
        </button>
      </div>
      <Field label="What would you like us to make?" name="message" as="textarea" rows={5} maxLength={4000} problem={problems.message} hint="Based on a light in the shop? Name it." />
      <div className="field">
        <span className="field__label" id="photos-label">
          Drawings or photos <span className="soft">(optional, up to {MAX_PHOTOS})</span>
        </span>
        <div className="uploads">
          {photos.map((p, i) => (
            <div key={p.url} className="uploads__one">
              <img src={p.url} alt={`Your photo ${i + 1}`} />
              <button type="button" className="icon-btn" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((all) => all.filter((x) => x !== p))}>
                <CloseIcon size={16} />
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="uploads__add">
              <PhotoIcon size={26} />
              Add photos
              <input ref={input} type="file" accept="image/*" multiple aria-labelledby="photos-label" onChange={(e) => add(e.target.files)} />
            </label>
          )}
        </div>
        {problems.photos && (
          <p className="problem" role="alert">
            {problems.photos}
          </p>
        )}
      </div>
      <div className="folds">
        <details>
          <summary>
            <span>
              Size, finish and budget <span className="soft">(optional)</span>
            </span>
          </summary>
          <div className="pairs">
            <Field label="Room" name="room" maxLength={200} optional />
            <Field label="How many" name="howMany" maxLength={200} optional />
            <Field label="Finish" name="finish" as="select" optional>
              <option value="">Not sure yet</option>
              <option>Antique brass</option>
              <option>Satin brass</option>
              <option>Polished brass</option>
              <option>Other</option>
            </Field>
            <Field label="Size" name="size" maxLength={200} placeholder="e.g. 36 in wide" optional />
            <Field label="Needed by" name="neededBy" maxLength={200} optional />
            <Field label="Budget" name="budget" maxLength={200} optional />
          </div>
        </details>
      </div>
      <div className="pairs">
        <Field label="Name" name="name" autoComplete="name" maxLength={120} problem={problems.name} />
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={200} problem={problems.email} />
        <Field label="Phone" name="phone" type="tel" autoComplete="tel" maxLength={30} optional />
        {who === 'trade' && <Field label="Company" name="company" autoComplete="organization" maxLength={200} optional />}
      </div>
      {problems.form && (
        <p className="problem" role="alert">
          {problems.form}
        </p>
      )}
      <button type="submit" className="btn" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send project'}
      </button>
    </form>
  )
}
