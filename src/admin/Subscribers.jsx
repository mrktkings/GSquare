import { useState } from 'react'
import { useNavigate } from 'react-router'
import { DownloadIcon, TrashIcon } from '../components/Icons.jsx'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { formatDate, plural } from '../lib/format.js'
import { PEOPLE } from './Customers.jsx'
import { Confirm, Head, LoadError, Loading, Tabs, useToast } from './ui.jsx'

// Everyone who signed up in the shop's footer. Newsletters are sent from another tool, which
// takes the downloaded file.
export default function Subscribers() {
  const navigate = useNavigate()
  const [removing, setRemoving] = useState(null)
  const [toast, say] = useToast()
  const { data, error, reload } = useLoad(() => run(backend.from('subscribers').select('email, created_at').order('created_at', { ascending: false }).limit(10000)), [])

  const download = () => {
    // A cell that starts with = + - or @ would run as a formula in Excel, so it gets a quote first.
    const cell = (v) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`
    const csv = ['Email,Signed up', ...data.map((s) => `${cell(s.email)},${s.created_at.slice(0, 10)}`)].join('\r\n')
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv' }))
    Object.assign(document.createElement('a'), { href: url, download: 'g-square-email-list.csv' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <Head title="Email list" note={data && `${plural(data.length, 'person', 'people')} signed up in the shop’s footer`}>
        {data?.length > 0 && (
          <button type="button" className="btn" onClick={download}>
            <DownloadIcon size={19} /> Download for Excel
          </button>
        )}
      </Head>
      <Tabs label="People" options={PEOPLE} value="subscribers" onChange={(id) => navigate(`/admin/${id}`)} />
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : data.length ? (
        <ul className="rows panel panel--list">
          {data.map((s) => (
            <li key={s.email} className="row row--plain">
              <span className="row__main">
                <strong>{s.email}</strong>
                <small>Signed up {formatDate(s.created_at)}</small>
              </span>
              <button type="button" className="icon-btn" aria-label={`Remove ${s.email}`} onClick={() => setRemoving(s.email)}>
                <TrashIcon size={20} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="panel soft">Nobody has signed up yet.</p>
      )}
      {removing && (
        <Confirm
          title="Remove from the list?"
          action="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await run(backend.from('subscribers').delete().eq('email', removing))
            setRemoving(null)
            say('Removed')
            reload()
          }}
        >
          <p>{removing} won’t be in the next download.</p>
        </Confirm>
      )}
      {toast}
    </>
  )
}
