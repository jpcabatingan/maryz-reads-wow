import { useEffect, useRef, useState } from 'react'
import type { EpubBook } from '../import/epub'
import './epub.css'

export function EpubView({ book }: { book: EpubBook }) {
  const [index, setIndex] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  const chapter = book.chapters[index]

  useEffect(() => {
    const element = page.current!
    // Safe to insert: readEpub has already run every chapter through DOMPurify.
    element.innerHTML = chapter.html
    element.scrollTop = 0
    const urls: string[] = []
    for (const img of Array.from(element.querySelectorAll<HTMLImageElement>('img[data-src]'))) {
      const blob = book.images.get(img.dataset.src!)
      if (!blob) continue
      const url = URL.createObjectURL(blob)
      urls.push(url)
      img.src = url
    }
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [book, chapter])

  return (
    <div>
      <div className="epub-nav">
        <button type="button" className="quiet" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          Previous part
        </button>
        <span>
          {index + 1} of {book.chapters.length}
        </span>
        <button
          type="button"
          className="quiet"
          disabled={index === book.chapters.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          Next part
        </button>
      </div>
      <div ref={page} className="epub" role="region" aria-label={`${book.title}, part ${index + 1}`} tabIndex={0} />
    </div>
  )
}
