import { fileIo } from '@kit.CoreFileKit'
import { formBindingData, formProvider } from '@kit.FormKit'
import { attentionBinding, AttentionRow, AttentionSnapshot } from './AttentionSnapshot'

const SNAPSHOT = 'attention-widget.json'
const WIDGET_PREFIX = 'attention-widget-id-'
const WIDGET_ID = /^\d{1,20}$/

export function readAttentionWidget(filesDir: string): string {
  try {
    return fileIo.readTextSync(`${filesDir}/${SNAPSHOT}`, { length: 8192 })
  } catch {
    return ''
  }
}

export function recordAttentionWidget(filesDir: string, id: string): void {
  if (WIDGET_ID.test(id)) {
    fileIo.closeSync(fileIo.openSync(`${filesDir}/${WIDGET_PREFIX}${id}`, fileIo.OpenMode.CREATE | fileIo.OpenMode.WRITE_ONLY))
  }
}

export function removeAttentionWidget(filesDir: string, id: string): void {
  if (WIDGET_ID.test(id)) {
    try {
      fileIo.unlinkSync(`${filesDir}/${WIDGET_PREFIX}${id}`)
    } catch {}
  }
}

export function attentionWidgetIds(filesDir: string): string[] {
  return fileIo.listFileSync(filesDir)
    .filter((name) => name.startsWith(WIDGET_PREFIX))
    .map((name) => name.slice(WIDGET_PREFIX.length))
    .filter((id) => WIDGET_ID.test(id))
}

export function attentionWidgetData(payload: string): formBindingData.FormBindingData {
  return formBindingData.createFormBindingData(JSON.stringify(attentionBinding(payload)))
}

export async function refreshAttentionWidget(filesDir: string, id: string, payload: string): Promise<void> {
  try {
    await formProvider.updateForm(id, attentionWidgetData(payload))
  } catch (error) {
    const code = (error as BusinessError).code
    if (code === 16501001) {
      removeAttentionWidget(filesDir, id)
    }
  }
}

export function writeAttentionWidget(filesDir: string, payload: string): void {
  // An empty sync request removes names from the persisted snapshot even without installed forms.
  const redact = payload === ''
  const binding = attentionBinding(redact ? readAttentionWidget(filesDir) : payload)
  // Keep only admitted card fields in app-private storage, never the bridge request.
  const rows: AttentionRow[] = [
    { target: binding.firstTarget, title: redact ? '' : binding.firstTitle,
      workspace: redact ? '' : binding.firstWorkspace },
    { target: binding.secondTarget, title: redact ? '' : binding.secondTitle,
      workspace: redact ? '' : binding.secondWorkspace }
  ]
  const clean: AttentionSnapshot = {
    state: binding.status,
    syncedAt: Number(binding.syncedAt),
    running: Number(binding.running),
    needsAttention: Number(binding.needsAttention),
    rows: rows.filter((row) => row.target !== '')
  }
  const safe = JSON.stringify(clean)
  const path = `${filesDir}/${SNAPSHOT}`
  const file = fileIo.openSync(`${path}.tmp`, fileIo.OpenMode.CREATE | fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.TRUNC)
  try {
    fileIo.writeSync(file.fd, safe)
  } finally {
    fileIo.closeSync(file)
  }
  fileIo.renameSync(`${path}.tmp`, path)
}

export async function refreshAttentionWidgets(filesDir: string): Promise<void> {
  const payload = readAttentionWidget(filesDir)
  await Promise.all(attentionWidgetIds(filesDir).map((id) => refreshAttentionWidget(filesDir, id, payload)))
}
