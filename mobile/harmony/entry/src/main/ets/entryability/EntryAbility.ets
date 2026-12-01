import { UIAbility, Want } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { hilog } from '@kit.PerformanceAnalysisKit'
import { agentLiveView } from '../web/AgentLiveView'
import { receiveAttentionWant } from '../attention/AttentionLaunch'

export default class EntryAbility extends UIAbility {
  onCreate(want: Want): void {
    receiveAttentionWant(want)
  }

  onNewWant(want: Want): void {
    receiveAttentionWant(want)
  }

  onDestroy(): void {
    void agentLiveView.sync('')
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
