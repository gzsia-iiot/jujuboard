import { Message, Modal } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import '@arco-design/web-vue/es/modal/style/css.js'
import { useEditorStore } from '@/store/modules/useEditorStore'

const run = async (task: () => Promise<unknown>, failure: string) => {
  try {
    await task()
  } catch (error) {
    Message.error(`${failure}：${error instanceof Error ? error.message : '未知错误'}`)
  }
}

export const confirmDiscard = () => {
  const { discardChanges } = useEditorStore()
  Modal.confirm({
    title: '放弃未保存的修改',
    content: '将恢复为已保存的内容，您的修改会丢失，无法撤销。',
    okText: '放弃修改',
    okButtonProps: { status: 'danger' },
    cancelText: '取消',
    onOk: () => void run(discardChanges, '修改没有放弃'),
  })
}

export const confirmOverwrite = () => {
  const { overwriteSaved } = useEditorStore()
  Modal.confirm({
    title: '覆盖已保存的内容',
    content: '将保存您的内容，其他人的修改会丢失，无法撤销。',
    okText: '覆盖',
    okButtonProps: { status: 'danger' },
    cancelText: '取消',
    onOk: () => void run(overwriteSaved, '没有覆盖'),
  })
}
