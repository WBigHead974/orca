import { UIAbility, Want } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { hilog } from '@kit.PerformanceAnalysisKit'
import { receiveAttentionWant } from '../attention/AttentionLaunch'
import { interruptBackgroundDictation } from '../web/DictationForeground'
import { receivePushNotificationWant } from '../web/PushNotificationLaunch'

export default class EntryAbility extends UIAbility {
  onCreate(want: Want): void {
    receiveAttentionWant(want)
    receivePushNotificationWant(want)
  }

  onNewWant(want: Want): void {
    receiveAttentionWant(want)
    receivePushNotificationWant(want)
  }

  onBackground(): void {
    interruptBackgroundDictation()
  }

  onWindowStageCreate(stage: window.WindowStage): void {
    this.loadOrca(stage).catch(() => hilog.error(0x0000, 'Orca', 'Unable to load the Orca page'))
  }

  private async loadOrca(stage: window.WindowStage): Promise<void> {
    try {
      await stage.getMainWindowSync().setWindowLayoutFullScreen(true)
    } catch {
      hilog.warn(0x0000, 'Orca', 'Unable to enable full-screen layout')
    }
    await stage.loadContent('pages/Orca')
  }
}
