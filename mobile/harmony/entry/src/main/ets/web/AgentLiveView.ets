import { common, wantAgent, WantAgent } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { liveViewManager } from '@kit.LiveViewKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

const LIVE_VIEW_ID = 1201
const NOT_FOUND = 1003500009
const ENDED = 1003500010
const ALREADY_EXISTS = 1003500006

interface AgentStatus {
  title: string
  capsule: string
  detail: string
  canStart: boolean
}

export async function agentLiveViewAvailable(): Promise<string> {
  return String(await liveViewManager.isLiveViewEnabled())
}

export class AgentLiveView {
  private active = false
  private work: Promise<string> = Promise.resolve('0')
  private clickAction: WantAgent | undefined

  sync(raw: string, context?: common.UIAbilityContext): Promise<string> {
    this.work = this.work.then(async () => {
      try {
        const code = raw === '' || context === undefined
          ? await this.stop() : await this.show(readStatus(raw), context)
        if (code !== 0) {
          this.logFailure(code)
        }
        return String(code)
      } catch (error) {
        const code = (error as BusinessError).code ?? -1
        this.logFailure(code)
        return String(code)
      }
    })
    return this.work
  }

  private logFailure(code: number): void {
    hilog.warn(0, 'OrcaLiveView', 'Live View request failed with code %{public}d', code)
  }

  private async stop(): Promise<number> {
    try {
      const current = await liveViewManager.getActiveLiveView(LIVE_VIEW_ID)
      current.isMute = true
      if (current.sequence !== undefined && current.sequence < 2147483647) {
        current.sequence++
      }
      current.liveViewData.primary.keepTime = 0
      if (current.liveViewData.capsule !== undefined) {
        current.liveViewData.capsule.status = -1
      }
      const result = await liveViewManager.stopLiveView(current)
      this.active = result.resultCode !== 0
      return result.resultCode
    } catch (error) {
      if (missing(error as BusinessError)) {
        this.active = false
        return 0
      }
      return (error as BusinessError).code ?? -1
    }
  }

  private async show(status: AgentStatus, context: common.UIAbilityContext): Promise<number> {
    if (!this.active && !status.canStart) {
      return 0
    }
    if (!await liveViewManager.isLiveViewEnabled()) {
      return 1003500004
    }
    this.clickAction ??= await wantAgent.getWantAgent({
      wants: [{ bundleName: context.abilityInfo.bundleName, abilityName: context.abilityInfo.name }],
      actionType: wantAgent.OperationType.START_ABILITY,
      requestCode: LIVE_VIEW_ID,
      actionFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
    })
    const view: liveViewManager.LiveView = {
      id: LIVE_VIEW_ID,
      event: 'PROGRESS',
      isMute: true,
      liveViewData: {
        primary: {
          title: status.title,
          content: [{ text: status.detail }],
          layoutData: { layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_DEFAULT },
          clickAction: this.clickAction
        },
        capsule: {
          type: liveViewManager.CapsuleType.CAPSULE_TYPE_TEXT,
          status: 1,
          icon: 'orca/harmony-icon.png',
          backgroundColor: '#FF225BE3',
          title: status.capsule
        }
      }
    }
    if (this.active) {
      try {
        return (await liveViewManager.updateLiveView(view)).resultCode
      } catch (error) {
        if (!missing(error as BusinessError)) {
          return (error as BusinessError).code ?? -1
        }
        this.active = false
      }
    }
    if (!status.canStart) {
      return 0
    }
    try {
      const result = await liveViewManager.startLiveView(view)
      this.active = result.resultCode === 0
      return result.resultCode
    } catch (error) {
      if ((error as BusinessError).code !== ALREADY_EXISTS) {
        return (error as BusinessError).code ?? -1
      }
      this.active = true
      return (await liveViewManager.updateLiveView(view)).resultCode
    }
  }
}

export const agentLiveView = new AgentLiveView()

function missing(error: BusinessError): boolean {
  return error.code === NOT_FOUND || error.code === ENDED
}

function readStatus(raw: string): AgentStatus {
  if (typeof raw !== 'string' || raw.length > 1024) {
    throw new Error('Invalid Live View payload')
  }
  const data = JSON.parse(raw) as AgentStatus
  if (!data || !validText(data.title, 48) || !validText(data.capsule, 48) ||
    !validText(data.detail, 96) || typeof data.canStart !== 'boolean') {
    throw new Error('Invalid Live View payload')
  }
  return data
}

function validText(value: string, limit: number): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\x00-\x1f\x7f]/.test(value)
}
