import { useState } from 'react'
import { todayIso } from '../../domain/doctors'
import { useT } from '../../i18n'
import { fetchExportData } from '../../lib/api/exportData'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** « Tout exporter » : télécharge horaires-export-AAAA-MM-JJ.xlsx (admins). */
export default function ExportButton() {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function run() {
    setBusy(true)
    setError(false)
    try {
      // ExcelJS est lourd : chargé seulement au moment d'exporter.
      const { buildWorkbook } = await import('../../lib/exportWorkbook')
      const buffer = await buildWorkbook(await fetchExportData())
      const url = URL.createObjectURL(new Blob([buffer], { type: XLSX_TYPE }))
      const link = document.createElement('a')
      link.href = url
      link.download = `horaires-export-${todayIso()}.xlsx`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-[15px] font-semibold text-white active:opacity-70 disabled:opacity-50"
      >
        {busy ? t('export.busy') : t('export.button')}
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-danger)]">
          {t('export.error')}
        </p>
      )}
    </div>
  )
}
