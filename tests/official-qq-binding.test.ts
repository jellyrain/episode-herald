import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { test } from 'node:test'
import { OfficialQqBinding } from '../src/main/official-qq-binding'

const saved = { appId: '123', cipher: 'saved-cipher', targetType: 'private', targetId: '', enabled: false } as const
class TestBot extends EventEmitter {
  async start(signal: AbortSignal): Promise<void> {
    await once(signal, 'abort')
  }
}

for (const targetType of ['private', 'group'] as const) {
  test(`binds the selected ${targetType} conversation only on its exact one-time code`, async () => {
    const bot = new TestBot()
    const binding = new OfficialQqBinding((id, secret) => {
      assert.equal(id, saved.appId)
      assert.equal(secret, 'secret')
      return bot
    })
    let code = ''
    const result = binding.find({ appId: '123', targetType }, saved, cipher => {
      assert.equal(cipher, saved.cipher)
      return 'secret'
    }, value => { code = value })
    const group = targetType === 'group'
    const expected = group ? 'GROUP_AT_MESSAGE_CREATE' : 'C2C_MESSAGE_CREATE'
    function message(rawEventType: string, content: string, targetId: string): void {
      bot.emit('message', {}, { rawEventType, content, replyTarget: { targetId } })
    }
    assert.equal(code, '')
    bot.emit('ready')
    assert.match(code, /^\d{6}$/)
    message(group ? 'C2C_MESSAGE_CREATE' : 'GROUP_AT_MESSAGE_CREATE', code, 'wrong-scope')
    message(expected, 'a message containing ' + code, 'wrong-message')
    message(expected, code, '')
    message(expected, group ? ' <@!123> ' + code : code, 'my-recipient')
    message(expected, code, 'late-recipient')
    assert.equal(await result, 'my-recipient')
  })
}

test('binding can be cancelled or expire, and a different app requires its own secret', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const binding = new OfficialQqBinding((id, secret) => {
    assert.equal(id, '456')
    assert.equal(secret, 'new-secret')
    return new TestBot()
  })
  const input = { appId: '456', targetType: 'group' }
  const decrypt = (): never => assert.fail('must not read the previous bot secret')
  const ready = (): never => assert.fail('not connected')
  await assert.rejects(binding.find(input, saved, decrypt, ready), /AppSecret/)
  const attempt = () => binding.find({ ...input, secret: 'new-secret' }, saved, decrypt, ready)
  const first = attempt()
  await assert.rejects(attempt(), /正在绑定/)
  binding.cancel()
  assert.equal(await first, null)
  const second = attempt()
  t.mock.timers.tick(30_001)
  await assert.rejects(second, /连接 QQ 超时/)
})

test('a ready binding expires two minutes after the code is displayed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const bot = new TestBot()
  const binding = new OfficialQqBinding(() => bot)
  let code = ''
  const result = binding.find({ appId: saved.appId, targetType: 'private', secret: 'secret' }, saved,
    () => assert.fail('explicit secret supplied'), value => { code = value })
  t.mock.timers.tick(25_000)
  bot.emit('ready')
  assert.match(code, /^\d{6}$/)
  t.mock.timers.tick(120_001)
  bot.emit('message', {}, { rawEventType: 'C2C_MESSAGE_CREATE', content: code, replyTarget: { targetId: 'late' } })
  await assert.rejects(result, /绑定码已过期/)
})
