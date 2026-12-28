import { useState } from 'react'
import { ArrowIcon, BackIcon, PhotoIcon, TrashIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { uploadPhoto } from './images.js'

// A row of photos to add to, reorder (drag, or the arrows) and remove. `onChange` takes a function
// from the old list to the new one, since uploads finish at their own pace.
export default function Photos({ images, onChange, label }) {
  const [uploading, setUploading] = useState(0)
  const [problem, setProblem] = useState('')
  const [dragged, setDragged] = useState(null)

  const add = async (files) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setProblem('')
    setUploading((n) => n + list.length)
    // One at a time, so a slow connection shows steady progress.
    for (const file of list) {
      try {
        const url = await uploadPhoto(file)
        onChange((now) => [...now, url])
      } catch (err) {
        setProblem(err.message)
      }
      setUploading((n) => n - 1)
    }
  }
  const move = (from, to) =>
    onChange((now) => {
      const next = [...now]
      next.splice(to, 0, next.splice(from, 1)[0])
      return next
    })

  return (
    <div>
      <ul
        className="photos"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (dragged == null) add(e.dataTransfer.files)
        }}
      >
        {images.map((src, i) => (
          <li
            key={src}
            draggable
            className={dragged === i ? 'is-dragged' : ''}
            onDragStart={() => setDragged(i)}
            onDragEnd={() => setDragged(null)}
            onDragEnter={() => {
              if (dragged == null || dragged === i) return
              move(dragged, i)
              setDragged(i)
            }}
          >
            <img src={thumb(src)} alt={`${label}, photo ${i + 1}`} width="120" height="120" loading="lazy" />
            {i < 2 && <span className="photos__tag">{i ? 'On hover' : 'Main'}</span>}
            <span className="photos__tools">
              <button type="button" disabled={!i} aria-label={`Move photo ${i + 1} earlier`} onClick={() => move(i, i - 1)}>
                <BackIcon size={16} />
              </button>
              <button type="button" disabled={i === images.length - 1} aria-label={`Move photo ${i + 1} later`} onClick={() => move(i, i + 1)}>
                <ArrowIcon size={16} />
              </button>
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange((now) => now.filter((s) => s !== src))}>
                <TrashIcon size={16} />
              </button>
            </span>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`up-${i}`} className="photos__busy" role="status">
            Uploading…
          </li>
        ))}
        <li>
          <label className="photos__add">
            <PhotoIcon size={24} />
            Add photos
            <input type="file" accept="image/*" multiple aria-label={`Add photos: ${label}`} onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          </label>
        </li>
      </ul>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
