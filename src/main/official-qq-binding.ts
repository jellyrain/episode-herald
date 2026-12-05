import { randomInt } from 'node:crypto'
import type { QQBotEventMap } from '@tencent-connect/qqbot-nodejs'
import { normalizeOfficial, readOfficialSecret } from './official-qq'
import { UserFacingError } from './provider'
import type { SavedOfficialConfig } from './store'

interface BindingBot {
  on<K extends 'ready' | 'message'>(event: K, listener: QQBotEventMap[K]): void
  start(signal: AbortSignal): Promise<void>
}

export class OfficialQqBinding {
  private active?: AbortController

  constructor(private readonly createBot: (appId: string, appSecret: string) => BindingBot) {}

  cancel(): void { this.active?.abort() }

  async find(input: Record<string, unknown>, saved: SavedOfficialConfig, decrypt: (cipher: string) => string,
    showCode: (code: string) => void): Promise<string | null> {
    if (this.active) throw new UserFacingError('正在绑定，请先取消当前绑定。')
    const { appId, secret, targetType } = normalizeOfficial({ ...input, enabled: false, targetId: '' })
    if (!appId) throw new UserFacingError('请先填写 AppID。')
    const appSecret = secret ?? (saved.appId === appId && saved.cipher ? readOfficialSecret(saved.cipher, decrypt) : '')
    if (!appSecret) throw new UserFacingError('请填写这个机器人的 AppSecret 后再绑定。')

    const bot = this.createBot(appId, appSecret)
    const code = String(randomInt(100000, 1000000))
    const controller = new AbortController()
    this.active = controller
    let ready = false
    let targetId: string | null = null
    const timeout = (message: string, ms: number): NodeJS.Timeout =>
      setTimeout(() => controller.abort(new UserFacingError(message)), ms)
    let timer = timeout('连接 QQ 超时，请检查网络后重试。', 30_000)
    bot.on('ready', () => {
      if (ready || controller.signal.aborted) return
      ready = true
      clearTimeout(timer)
      timer = timeout('绑定码已过期。请重新绑定，并在所选的 QQ 会话中发送新码。', 120_000)
      showCode(code)
    })
    bot.on('message', (_ctx, message) => {
      if (!ready || controller.signal.aborted || typeof message.content !== 'string') return
      const expected = targetType === 'group' ? 'GROUP_AT_MESSAGE_CREATE' : 'C2C_MESSAGE_CREATE'
      if (message.rawEventType !== expected) return
      const content = message.content.trim()
      const value = targetType === 'group' ? content.replace(/^<@!?[\w-]+>\s*/, '') : content
      const recipient = message.replyTarget.targetId
      if (value !== code || typeof recipient !== 'string' || !/^[\w-]{1,128}$/.test(recipient)) return
      targetId = recipient
      controller.abort()
    })
    try {
      await Promise.race([
        bot.start(controller.signal),
        new Promise<void>(resolve => controller.signal.addEventListener('abort', () => resolve(), { once: true }))
      ])
      if (controller.signal.reason instanceof UserFacingError) throw controller.signal.reason
      if (controller.signal.aborted) return targetId
      throw new UserFacingError('QQ 连接已断开，请重新绑定。')
    } catch (error) {
      if (error instanceof UserFacingError) throw error
      throw new UserFacingError('未能连接 QQ 消息服务。请核对 AppID、AppSecret，并确认机器人已开通所选聊天场景的消息事件权限。')
    } finally {
      clearTimeout(timer)
      controller.abort()
      this.active = undefined
    }
  }
}
