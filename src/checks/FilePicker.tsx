import { useState } from 'react'
import { fingerprint } from '../import/hash'
import { db, type FileSlot, type TestFile } from '../store/db'

interface Props {
  slot: FileSlot
  label: string
  accept: string
  file?: TestFile
}

export function FilePicker({ slot, label, accept, file }: Props) {
  const [message, setMessage] = useState('')

  async function pick(blob: File | undefined) {
    if (!blob) return
    setMessage(`Saving ${blob.name} on this device…`)
    try {
      await db.files.put({ slot, name: blob.name, hash: await fingerprint(blob), blob })
      setMessage('')
    } catch (error) {
      const full = error instanceof Error && /quota/i.test(error.name + error.message)
      setMessage(
        full
          ? 'There is not enough space on this device. Free some up, then choose the file again.'
          : 'The file could not be saved on this device. Choose it again.',
      )
    }
  }

  return (
    <div className="picker">
      <label className="button">
        <input
          type="file"
          accept={accept}
          onChange={(event) => {
            void pick(event.target.files?.[0])
            event.target.value = ''
          }}
        />
        {file ? 'Choose another' : label}
      </label>
      <span role="status">{message || (file && `${file.name}, saved on this device`)}</span>
    </div>
  )
}
