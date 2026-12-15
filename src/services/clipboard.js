const KO_APP_RE = /KO APP:\(.*\)/g

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

const highlightKoApp = (value) => escapeHtml(value).replace(
  KO_APP_RE,
  match => `<span style="color:#ff0000;font-weight:bold">${match}</span>`
)

export async function copyTable(rows, header = null, options = {}) {
  const { bordered = true } = options
  const textRows = header ? [header, ...rows] : rows
  const text = textRows.map(row => row.map(v => String(v ?? '')).join('\t')).join('\n')

  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const tableStyle = bordered
        ? ' style="border-collapse:collapse;border:1px solid #000"'
        : ''
      const cellStyle = bordered
        ? ' style="border:1px solid #000;padding:4px 6px;vertical-align:top"'
        : ''
      const headerCellStyle = bordered
        ? ' style="border:1px solid #000;padding:4px 6px;font-weight:700;text-align:center;vertical-align:middle"'
        : ''
      const thead = header
        ? `<thead><tr>${header.map(h => `<th${headerCellStyle}>${escapeHtml(h)}</th>`).join('')}</tr></thead>`
        : ''
      const tbody = `<tbody>${rows
        .map(row => `<tr>${row.map(cell => `<td${cellStyle}>${highlightKoApp(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`
      const borderAttr = bordered ? ' border="1" cellspacing="0" cellpadding="4"' : ''
      const html = `<table${borderAttr}${tableStyle}>${thead}${tbody}</table>`
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      return
    }
    await navigator.clipboard.writeText(text)
  } catch {
    await navigator.clipboard.writeText(text)
  }
}
