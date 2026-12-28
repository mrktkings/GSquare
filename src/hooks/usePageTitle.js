import { useEffect } from 'react'
import { fullTitle } from '../data/pages.js'

export default function usePageTitle(title) {
  useEffect(() => {
    document.title = fullTitle(title)
  }, [title])
}
