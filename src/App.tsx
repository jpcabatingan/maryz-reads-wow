import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Check } from './checks/Check'
import { FilePicker } from './checks/FilePicker'
import { isInstalled, isOnline } from './checks/offline'
import { PenPad } from './checks/PenPad'
import { pdfProblems } from './checks/runPdfOffline'
import { judgePressure, judgeScroll, neededPointers, type Pointer, type ScrollRun } from './checks/verdicts'
import { readEpub, type EpubBook } from './import/epub'
import { PdfView, type PdfViewHandle } from './reader-pdf/PdfView'
import { samplePdf } from './reader-pdf/samplePdf'
import { EpubView } from './reader-epub/EpubView'
import { db, type CheckId, type CheckResult, type FileSlot, type TestFile } from './store/db'

const TITLES: Record<CheckId, string> = {
  install: 'Opens without internet',
  'pdf-offline': 'PDFs work without internet',
  'big-pdf': 'A big PDF scrolls smoothly',
  storage: 'Chrome keeps your files',
  selection: 'You can select text',
  epub: 'An EPUB opens',
  pen: 'The S Pen reports pressure',
}
const ORDER = Object.keys(TITLES) as CheckId[]
const HAS_TOUCH = navigator.maxTouchPoints > 0

type Save = (id: CheckId, status: CheckResult['status'], detail: string) => void
const save: Save = (id, status, detail) => void db.results.put({ id, status, detail, at: Date.now() })

/** Each read returns new Blob objects, so reuse the old one until the file changes. Otherwise every PDF reopens. */
function useTestFiles() {
  const files = useLiveQuery(() => db.files.toArray())
  const kept = useRef(new Map<FileSlot, TestFile>())
  return (slot: FileSlot) => {
    const latest = files?.find((f) => f.slot === slot)
    if (latest && kept.current.get(slot)?.hash !== latest.hash) kept.current.set(slot, latest)
    return latest && kept.current.get(slot)
  }
}

export function App() {
  const [online, setOnline] = useState<boolean>()
  const [copied, setCopied] = useState('')
  const {
    offlineReady: [justCached],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  const cached = justCached || Boolean(navigator.serviceWorker?.controller)

  const saved = useLiveQuery(() => db.results.toArray())
  const file = useTestFiles()
  const noPen = useLiveQuery(async () => (await db.settings.get('noPen'))?.value === true)
  const result = (id: CheckId) => saved?.find((r) => r.id === id)

  useEffect(() => {
    const look = () => void isOnline().then(setOnline)
    look()
    addEventListener('online', look)
    addEventListener('offline', look)
    return () => {
      removeEventListener('online', look)
      removeEventListener('offline', look)
    }
  }, [])

  // Opening the installed app with no connection is itself the test.
  useEffect(() => {
    void isOnline().then((connected) => {
      if (!connected && isInstalled()) save('install', 'pass', 'The installed app opened with no connection.')
    })
  }, [])

  async function copy() {
    const lines = ORDER.map((id) => {
      const r = result(id)
      const word = { pass: 'PASS', fail: 'FAIL', skip: 'NOT ON THIS DEVICE' }
      return `${TITLES[id]}: ${r ? `${word[r.status]}. ${r.detail}` : 'NOT CHECKED'}`
    })
    const device = `${HAS_TOUCH ? 'Touch screen' : 'No touch screen'}, ${screen.width}x${screen.height}, ${navigator.userAgent}`
    try {
      await navigator.clipboard.writeText([`Test app ${__BUILD__}`, device, ...lines].join('\n'))
      setCopied('Copied. Paste them into the project chat.')
    } catch {
      setCopied('The results could not be copied. Take a screenshot instead.')
    }
  }

  return (
    <main>
      <header className="top">
        <h1>Will the reading app work here?</h1>
        <p>Seven checks to run on your laptop and your tablet. Your files stay on this device.</p>
        <div className="now" role="status">
          <span>{online === undefined ? 'Checking the connection…' : online ? 'Online' : 'Offline'}</span>
          <span>{cached ? 'Saved for offline use' : 'Saving for offline use…'}</span>
          <span>{isInstalled() ? 'Installed app' : 'Browser tab'}</span>
          <span>Version {__BUILD__}</span>
        </div>
        {needRefresh && (
          <div className="notice row">
            <span>A new version is ready.</span>
            <button type="button" onClick={() => void updateServiceWorker(true)}>
              Update now
            </button>
          </div>
        )}
        <div className="row">
          <button type="button" className="main" onClick={() => void copy()}>
            Copy results
          </button>
          <span role="status">{copied}</span>
        </div>
      </header>

      <Check title={TITLES.install} result={result('install')}>
        <p>
          Wait until “Saved for offline use” shows above. Install the app from Chrome’s menu, close it, turn off wifi
          and mobile data, then open it from its icon. This check passes by itself.
        </p>
        <div className="row">
          <button
            type="button"
            className="quiet"
            onClick={() => save('install', 'fail', 'The app did not open without a connection.')}
          >
            It did not open
          </button>
        </div>
      </Check>

      <PdfOfflineCheck result={result('pdf-offline')} />
      <BigPdfCheck result={result('big-pdf')} file={file('big-pdf')} />
      <StorageCheck result={result('storage')} />
      <SelectionCheck result={result('selection')} file={file('text-pdf')} noPen={noPen ?? false} />
      <EpubCheck result={result('epub')} file={file('epub')} />

      <Check title={TITLES.pen} result={result('pen')}>
        {noPen ? (
          <div className="row">
            <button
              type="button"
              onClick={() => {
                void db.settings.put({ key: 'noPen', value: false })
                void db.results.bulkDelete(['pen', 'selection'])
              }}
            >
              This device has a pen
            </button>
          </div>
        ) : (
          <>
            <PenPad
              onStroke={(pressures) => {
                const verdict = judgePressure(pressures)
                if (verdict) save('pen', verdict.status, verdict.detail)
              }}
            />
            <div className="row">
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  void db.settings.put({ key: 'noPen', value: true })
                  save('pen', 'skip', 'This device has no pen.')
                }}
              >
                This device has no pen
              </button>
              <button
                type="button"
                className="quiet"
                onClick={() => save('pen', 'fail', 'The pen did not draw anything.')}
              >
                The pen does not draw
              </button>
            </div>
          </>
        )}
      </Check>
    </main>
  )
}

interface CheckProps {
  result?: CheckResult
  file?: TestFile
}

function PdfOfflineCheck({ result }: CheckProps) {
  const [message, setMessage] = useState('')

  async function run() {
    setMessage('Checking…')
    const online = await isOnline()
    const problems = await pdfProblems()
    if (problems.length) {
      setMessage('')
      save('pdf-offline', 'fail', `${online ? 'Online' : 'Offline'}: ${problems.join(', ')}.`)
    } else if (online) {
      setMessage('Everything works with internet. Now turn off wifi and mobile data, and run it again.')
    } else {
      setMessage('')
      save('pdf-offline', 'pass', 'With no connection, a PDF opened with its fonts, characters and image decoders.')
    }
  }

  return (
    <Check title={TITLES['pdf-offline']} result={result}>
      <p>Turn off wifi and mobile data first. The app opens a small PDF of its own, so you do not need a file.</p>
      <div className="row">
        <button type="button" onClick={() => void run()}>
          Run the PDF check
        </button>
        <span role="status">{message}</span>
      </div>
    </Check>
  )
}

const SCROLL_SECONDS = 8
const PAGES_PER_SECOND = 1.5

function BigPdfCheck({ result, file }: CheckProps) {
  const view = useRef<PdfViewHandle>(null)
  const [pages, setPages] = useState(0)
  const [running, setRunning] = useState(false)

  useEffect(() => setPages(0), [file?.hash])

  async function run() {
    const handle = view.current
    if (!handle) return
    setRunning(true)
    handle.scroller.scrollTop = 0
    // Jumping back to the start is not scrolling, so wait for the first page before measuring.
    for (let tries = 0; tries < 50 && handle.middle() !== 'whole'; tries++) await new Promise((r) => setTimeout(r, 100))
    handle.drawTimes.length = 0
    const measured: ScrollRun = { frames: [], middle: [], drawTimes: handle.drawTimes }
    let start = 0
    let previous = 0
    const step = (now: number) => {
      // A resize or a new file ends the run, because the numbers would mix two layouts.
      if (view.current !== handle) return setRunning(false)
      if (previous) {
        measured.frames.push(now - previous)
        measured.middle.push(handle.middle())
      } else start = now
      previous = now
      const seconds = (now - start) / 1000
      handle.scroller.scrollTop = seconds * PAGES_PER_SECOND * handle.pageStep
      const { scrollTop, scrollHeight, clientHeight } = handle.scroller
      if (seconds < SCROLL_SECONDS && scrollTop + clientHeight < scrollHeight - 1) return requestAnimationFrame(step)
      setRunning(false)
      const verdict = judgeScroll(measured)
      save('big-pdf', verdict.status, `${file!.name}, ${pages} pages. ${verdict.detail}`)
    }
    requestAnimationFrame(step)
  }

  return (
    <Check title={TITLES['big-pdf']} result={result}>
      <p>Choose your largest PDF, ideally a scanned one, because scans are the slowest to draw.</p>
      <FilePicker slot="big-pdf" label="Choose your largest PDF" accept="application/pdf,.pdf" file={file} />
      {file && (
        <>
          <PdfView
            data={file.blob}
            label={file.name}
            handle={view}
            onReady={setPages}
            onError={(message) => save('big-pdf', 'fail', message)}
          />
          <div className="row">
            <button type="button" disabled={!pages || running} onClick={() => void run()}>
              {running ? 'Scrolling…' : 'Run the scroll test'}
            </button>
            {pages > 0 && <span>{pages} pages</span>}
          </div>
        </>
      )}
    </Check>
  )
}

async function askToKeepFiles() {
  if (!navigator.storage?.persist) {
    save('storage', 'fail', 'This browser cannot promise to keep files. Open the app in Chrome.')
    return
  }
  const kept = await navigator.storage.persist()
  const { usage = 0, quota = 0 } = await navigator.storage.estimate()
  const where = isInstalled() ? 'Asked from the installed app.' : 'Asked from a browser tab.'
  const space = `Using ${(usage / 1e6).toFixed(0)} MB of ${(quota / 1e9).toFixed(0)} GB allowed. ${where}`
  if (kept) save('storage', 'pass', `Chrome will not clear your files to free up space. ${space}`)
  else save('storage', 'fail', `Chrome did not agree yet. ${space}`)
}

function StorageCheck({ result }: CheckProps) {
  // Chrome decides without asking the reader, and can change its mind as the app gets used, so ask on every start.
  useEffect(() => {
    if (isInstalled()) void askToKeepFiles()
  }, [])

  return (
    <Check title={TITLES.storage} result={result}>
      <p>
        The installed app asks each time it opens. Chrome is more likely to agree when the app is installed, bookmarked
        and used often.
      </p>
      {result?.status === 'fail' && (
        <p>
          Your files are still saved. Until Chrome agrees, it may clear them if this device runs very low on space.
          Bookmark this page in Chrome, then ask again from the installed app.
        </p>
      )}
      <div className="row">
        <button type="button" onClick={() => void askToKeepFiles()}>
          Ask Chrome to keep files
        </button>
      </div>
    </Check>
  )
}

const POINTER_WORDS: Record<Pointer, string> = { mouse: 'mouse', touch: 'finger', pen: 'S Pen' }

function SelectionCheck({ result, file, noPen }: CheckProps & { noPen: boolean }) {
  const sample = useMemo(samplePdf, [])
  const area = useRef<HTMLDivElement>(null)
  const pointer = useRef<Pointer>('mouse')
  const [picked, setPicked] = useState<Partial<Record<Pointer, string>>>({})
  const needed = neededPointers(HAS_TOUCH, HAS_TOUCH && !noPen)

  useEffect(() => {
    let timer: number | undefined
    const record = () => {
      const selection = document.getSelection()
      const words = selection?.toString().trim()
      if (!words || !area.current?.contains(selection!.anchorNode)) return
      setPicked((before) => ({ ...before, [pointer.current]: words.slice(0, 200) }))
    }
    // Showing the result moves the page, so wait until the selection has stopped changing.
    const wait = () => {
      clearTimeout(timer)
      timer = window.setTimeout(record, 700)
    }
    document.addEventListener('selectionchange', wait)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', wait)
    }
  }, [])

  const done = needed.every((p) => picked[p])
  const how = needed.map((p) => POINTER_WORDS[p]).join(' and ')
  useEffect(() => {
    if (done) save('selection', 'pass', `Text was selected with ${how}.`)
  }, [done, how])

  return (
    <Check title={TITLES.selection} result={result}>
      <p>Select some words on the page with your {how}. Try a real PDF too, because its words are laid out less neatly.</p>
      <FilePicker slot="text-pdf" label="Choose a PDF with real text" accept="application/pdf,.pdf" file={file} />
      <div ref={area} onPointerDownCapture={(event) => (pointer.current = event.pointerType as Pointer)}>
        <PdfView data={file?.blob ?? sample} label={file?.name ?? 'Sample page'} />
      </div>
      {(Object.keys(picked) as Pointer[]).map((p) => (
        <p key={p} className="picked">
          With {POINTER_WORDS[p]}: “{picked[p]}”
        </p>
      ))}
      <div className="row">
        <button
          type="button"
          className="quiet"
          onClick={() => {
            const missing = needed.filter((p) => !picked[p]).map((p) => POINTER_WORDS[p])
            save('selection', 'fail', `Selecting did not work well with ${missing.join(' and ') || how}.`)
          }}
        >
          Selecting does not work well
        </button>
      </div>
    </Check>
  )
}

function EpubCheck({ result, file }: CheckProps) {
  const [book, setBook] = useState<EpubBook>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    setBook(undefined)
    if (!file) return
    let gone = false
    setMessage('Opening the EPUB…')
    readEpub(file.blob).then(
      (opened) => {
        if (gone) return
        setBook(opened)
        setMessage('')
      },
      (error: unknown) => {
        if (gone) return
        const text = error instanceof Error ? error.message : 'This EPUB could not be opened.'
        setMessage(text)
        save('epub', 'fail', `${file.name}: ${text}`)
      },
    )
    return () => {
      gone = true
    }
  }, [file])

  const about =
    book &&
    `“${book.title}” has ${book.chapters.length} parts and ${book.images.size} images` +
      (book.missingImages.length ? `, with ${book.missingImages.length} images missing.` : '.')

  return (
    <Check title={TITLES.epub} result={result}>
      <p>Choose an EPUB and read a few parts, including one with pictures. Then say whether it looks right.</p>
      <FilePicker slot="epub" label="Choose an EPUB" accept="application/epub+zip,.epub" file={file} />
      {message && <p role="status">{message}</p>}
      {book && (
        <>
          <p>{about}</p>
          <EpubView key={file!.hash} book={book} />
          <div className="row">
            <button type="button" onClick={() => save('epub', 'pass', `${about} It looked right.`)}>
              It looks right
            </button>
            <button type="button" onClick={() => save('epub', 'fail', `${about} Something looked wrong.`)}>
              Something looks wrong
            </button>
          </div>
        </>
      )}
    </Check>
  )
}
