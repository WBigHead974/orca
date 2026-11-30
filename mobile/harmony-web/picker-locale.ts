const chinese = /^zh(?:-|$)/i.test(navigator.language)
export const localize = (english: string, zh: string): string => (chinese ? zh : english)

export function pairingErrorMessage(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : localize('Orca could not connect to the computer.', 'Orca 无法连接到电脑。')
}

if (chinese) {
  document.documentElement.lang = 'zh-Hans'
  const labels = {
    restoring: '正在查找已配对的电脑…',
    'pair-title': '配对电脑',
    'pair-instructions':
      '在电脑上的 Orca 中打开「设置 → 移动端」，查看配对二维码和链接。请将手机和电脑连接到同一网络，或连接到同一个 Tailnet。',
    'pair-label': '移动端配对链接',
    'pair-button': '配对',
    'scan-button': '扫描二维码',
    'paired-title': '电脑',
    'settings-button': '设置',
    'pair-more-button': '配对电脑',
    'new-workspace-button': '新建工作区',
    'retry-button': '重试已保存的连接',
    'clear-button': '清除已保存的配对',
    'workspace-loading': '正在打开工作区…',
    'notice-close': '关闭',
    'forget-title': '忘记此电脑？',
    'forget-description': '要再次从这台手机连接，请在电脑上生成新的移动端配对链接。',
    'cancel-forget': '取消',
    'confirm-forget': '忘记电脑'
  }
  for (const [id, value] of Object.entries(labels)) {
    const element = document.getElementById(id)
    if (element) {
      element.textContent = value
    }
  }
  document.getElementById('host-view')?.setAttribute('aria-label', 'Orca 工作区')
}
