import Dexie, { type Table } from 'dexie'

export type FileSlot = 'big-pdf' | 'text-pdf' | 'epub'

export interface TestFile {
  slot: FileSlot
  name: string
  hash: string
  blob: Blob
}

export type CheckId = 'install' | 'pdf-offline' | 'big-pdf' | 'storage' | 'selection' | 'epub' | 'pen'

export interface CheckResult {
  id: CheckId
  status: 'pass' | 'fail' | 'skip'
  detail: string
  at: number
}

interface Setting {
  key: string
  value: unknown
}

// Separate from the real app's database, so test data never needs migrating.
class TestDb extends Dexie {
  files!: Table<TestFile, FileSlot>
  results!: Table<CheckResult, CheckId>
  settings!: Table<Setting, string>

  constructor() {
    super('maryz-reads-test')
    this.version(1).stores({ files: 'slot', results: 'id', settings: 'key' })
  }
}

export const db = new TestDb()
