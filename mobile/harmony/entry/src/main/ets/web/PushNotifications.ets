import { common } from '@kit.AbilityKit'
import { notificationManager } from '@kit.NotificationKit'
import { pushService } from '@kit.PushKit'

export async function harmonyNotificationPermission(context: common.UIAbilityContext, request: boolean): Promise<string> {
  if (!canIUse('SystemCapability.Push.PushService')) {
    return 'unsupported'
  }
  if (!(await notificationManager.isNotificationEnabled()) && request) {
    try { await notificationManager.requestEnableNotification(context) } catch {}
  }
  return (await notificationManager.isNotificationEnabled()) ? 'granted' : 'disabled'
}

export async function harmonyDevicePushToken(): Promise<string | undefined> {
  if (!canIUse('SystemCapability.Push.PushService') || !(await notificationManager.isNotificationEnabled())) {
    return undefined
  }
  const token = await pushService.getToken()
  return token.length <= 4096 && /^[\x21-\x7e]+$/.test(token) ? token : undefined
}
