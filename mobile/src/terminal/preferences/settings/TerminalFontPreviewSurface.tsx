import { useEffect, useMemo, useRef } from 'react'
import { Platform } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { DEFAULT_TERMINAL_THEME } from '../../terminal-webview-html/theme'
import type { TerminalFontStyle } from '../terminal-font-style'
import { terminalFontPreviewHtml, terminalFontPreviewLook } from './terminal-font-preview-html'

export type TerminalFontPreviewSurfaceProps = {
  textScale: number
  fontStyle: TerminalFontStyle
  onCellWidth: (width: number) => void
}

const webviewStyle = { flex: 1, backgroundColor: DEFAULT_TERMINAL_THEME.background }

// RN Text cannot draw bundled woff2 fonts.
export function TerminalFontPreviewSurface({
  textScale,
  fontStyle,
  onCellWidth
}: TerminalFontPreviewSurfaceProps) {
  const webViewRef = useRef<WebView>(null)
  const look = terminalFontPreviewLook(textScale, fontStyle, Platform.OS === 'ios')
  const lookJson = JSON.stringify(look)
  // Rebuild only when the font file changes.
  const source = useMemo(
    () => ({ html: terminalFontPreviewHtml(fontStyle.font, look) }),
    [fontStyle.font]
  )
  const apply = () =>
    webViewRef.current?.injectJavaScript(
      `window.__orcaPreview && window.__orcaPreview(${lookJson});true;`
    )
  useEffect(apply, [lookJson])

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const msg: unknown = JSON.parse(event.nativeEvent.data)
      if (
        typeof msg === 'object' &&
        msg !== null &&
        'cellWidth' in msg &&
        typeof msg.cellWidth === 'number' &&
        msg.cellWidth > 0
      ) {
        onCellWidth(msg.cellWidth)
      }
    } catch {}
  }

  return (
    <WebView
      ref={webViewRef}
      source={source}
      style={webviewStyle}
      originWhitelist={['*']}
      javaScriptEnabled
      scrollEnabled={false}
      textZoom={100}
      onLoadEnd={apply}
      onMessage={onMessage}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    />
  )
}
