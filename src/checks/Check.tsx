import type { ReactNode } from 'react'
import type { CheckResult } from '../store/db'

const WORDS = { pass: 'Pass', fail: 'Fail', skip: 'Not on this device' }

function StatusIcon({ status }: { status?: CheckResult['status'] }) {
  const paths = {
    pass: <path d="M4 13l5 6L21 5" />,
    fail: <path d="M5 5l14 14M19 5L5 19" />,
    skip: <path d="M5 12h14" />,
  }
  return (
    <svg className="status-icon" viewBox="0 0 24 24" aria-hidden="true">
      {status ? paths[status] : <circle cx="12" cy="12" r="8" />}
    </svg>
  )
}

export function Check(props: { title: string; result?: CheckResult; children: ReactNode }) {
  const { title, result, children } = props
  return (
    <section className={`check ${result?.status ?? 'todo'}`}>
      <div className="check-head">
        <h2>{title}</h2>
        <p className="status" role="status">
          <StatusIcon status={result?.status} />
          {result ? WORDS[result.status] : 'Not checked yet'}
        </p>
      </div>
      {result && <p className="detail">{result.detail}</p>}
      {children}
    </section>
  )
}
