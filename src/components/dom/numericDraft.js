import { ref, watch } from 'vue'

// 输入草稿与实测值分开管理：只有明确提交（回车或点击写入）才下发，
// 放弃编辑或命令结束后恢复显示实测值，不让草稿冒充回读。
export const createNumericDraft = ({ currentValue, feedbackState, isDisabled, onCommit }) => {
  const draftValue = ref('')
  const editing = ref(false)

  const reset = () => {
    const value = currentValue.value
    draftValue.value = value == null ? '' : String(value)
  }

  watch(currentValue, () => {
    if (!editing.value) reset()
  }, { immediate: true, flush: 'sync' })

  watch(feedbackState, (state, previous) => {
    if (previous === 'sending' && state !== 'sending') reset()
  }, { flush: 'sync' })

  const begin = () => {
    editing.value = true
  }
  const cancel = () => {
    if (!editing.value) return
    editing.value = false
    reset()
  }
  const commit = () => {
    if (isDisabled() || draftValue.value === '') return
    editing.value = false
    onCommit(draftValue.value)
  }

  return { draftValue, editing, begin, cancel, commit }
}
