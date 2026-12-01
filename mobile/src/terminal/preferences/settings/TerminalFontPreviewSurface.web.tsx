import { useEffect, useState, type CSSProperties } from 'react'
import { hostOs } from '../../../platform/host-os'
import { terminalBundledFontCss } from '../../fonts/terminal-bundled-font-css'
import type { TerminalFontPreviewSurfaceProps } from './TerminalFontPreviewSurface'
import {
  TERMINAL_FONT_PREVIEW_CSS,
  TERMINAL_FONT_PREVIEW_SAMPLE,
  terminalFontPreviewLook
} from './terminal-font-preview-html'

export function TerminalFontPreviewSurface({
  textScale,
  fontStyle,
  onCellWidth
}: TerminalFontPreviewSurfaceProps) {
  const { family, px, lineHeight, weight, bold } = terminalFontPreviewLook(
    textScale,
    fontStyle,
    hostOs() === 'ios'
  )
  const [fontHeight, setFontHeight] = useState<number | null>(null)
  const ratio = window.devicePixelRatio || 1
  useEffect(() => {
    const canvas = document.createElement('canvas').getContext('2d')
    if (canvas === null) {
      return
    }
    let active = true
    const font = `${weight} ${px}px ${family}`
    const measure = () => {
      if (!active) {
        return
      }
      canvas.font = font
      const metrics = canvas.measureText('W')
      const width = Math.floor(metrics.width * ratio) / ratio
      setFontHeight((metrics.fontBoundingBoxAscent || 0) + (metrics.fontBoundingBoxDescent || 0))
      if (width > 0) {
        onCellWidth(width)
      }
    }
    void document.fonts.load(font).then(measure, measure)
    return () => {
      active = false
    }
  }, [family, onCellWidth, px, ratio, weight])

  const previewStyle: CSSProperties & Record<`--${string}`, string | number> = {
    '--f': family,
    '--s': `${px}px`,
    '--w': weight,
    '--bw': bold,
    lineHeight: Math.floor(Math.ceil((fontHeight || px * 1.2) * ratio) * lineHeight) / ratio
  }
  return (
    <>
      <style>{TERMINAL_FONT_PREVIEW_CSS + (terminalBundledFontCss(fontStyle.font) ?? '')}</style>
      <pre
        aria-hidden="true"
        className="orca-terminal-font-preview"
        style={previewStyle}
        dangerouslySetInnerHTML={{ __html: TERMINAL_FONT_PREVIEW_SAMPLE }}
      />
    </>
  )
}
