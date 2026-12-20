<template>
  <div class="w-full h-full flex items-center justify-between px-4">
    <div class="flex items-center">
      <ar-space>
        <ar-button @click="handleUndo" :disabled="!canUndo">
          <template #icon>
            <icon-undo />
          </template>
        </ar-button>
        <ar-button @click="handleRedo" :disabled="!canRedo">
          <template #icon>
            <icon-redo />
          </template>
        </ar-button>
      </ar-space>

      <ar-space class="ml-2">
        <ar-dropdown @select="handleEditSelect" :popup-max-height="false">
          <ar-button>
            <ar-space class="flex justify-center items-center px-2">编辑 <icon-down /></ar-space>
          </ar-button>
          <template #content>
            <ar-doption value="copy" :disabled="!props.editorState?.hasSelection">复制</ar-doption>
            <ar-doption value="cut" :disabled="!props.editorState?.hasSelection">剪切</ar-doption>
            <ar-doption value="paste" :disabled="!props.editorState?.hasClipboard">粘贴</ar-doption>
            <ar-doption value="duplicate" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.duplicateLabel || '重复' }}
            </ar-doption>
            <ar-doption value="select-all">全选</ar-doption>
            <ar-doption value="toggle-lock" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.lockLabel || '锁定 / 解锁' }}
            </ar-doption>
            <ar-doption value="group" :disabled="!props.editorState?.canGroup">
              {{ props.editorState?.groupLabel || '编组' }}
            </ar-doption>
            <ar-doption value="ungroup" :disabled="!props.editorState?.canUngroup">
              {{ props.editorState?.ungroupLabel || '取消编组' }}
            </ar-doption>
            <ar-doption value="layer-up" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.layerUpLabel || '上移一层' }}
            </ar-doption>
            <ar-doption value="layer-down" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.layerDownLabel || '下移一层' }}
            </ar-doption>
            <ar-doption value="layer-top" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.layerTopLabel || '置于顶层' }}
            </ar-doption>
            <ar-doption value="layer-bottom" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.layerBottomLabel || '置于底层' }}
            </ar-doption>
            <ar-doption value="delete" :disabled="!props.editorState?.hasSelection">
              {{ props.editorState?.deleteLabel || '删除' }}
            </ar-doption>
            <ar-doption value="check-screen">检查画面</ar-doption>
          </template>
        </ar-dropdown>

        <ar-dropdown @select="handleArrangeSelect" :popup-max-height="false">
          <ar-button>
            <ar-space class="flex justify-center items-center px-2">排列 <icon-down /></ar-space>
          </ar-button>
          <template #content>
            <ar-doption value="align-left" :disabled="!props.editorState?.canAlignSelection">
              <template #icon>
                <img :src="alignLeftIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              左对齐
            </ar-doption>
            <ar-doption value="align-right" :disabled="!props.editorState?.canAlignSelection">
              <template #icon>
                <img :src="alignRightIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              右对齐
            </ar-doption>
            <ar-doption value="align-top" :disabled="!props.editorState?.canAlignSelection">
              <template #icon>
                <img :src="alignTopIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              顶部对齐
            </ar-doption>
            <ar-doption value="align-bottom" :disabled="!props.editorState?.canAlignSelection">
              <template #icon>
                <img :src="alignBottomIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              底部对齐
            </ar-doption>
            <ar-doption
              value="align-center-horizontal"
              :disabled="!props.editorState?.canAlignSelection"
            >
              <template #icon>
                <img :src="alignHorizontallyIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              水平居中
            </ar-doption>
            <ar-doption
              value="align-center-vertical"
              :disabled="!props.editorState?.canAlignSelection"
            >
              <template #icon>
                <img :src="alignVerticallyIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              垂直居中
            </ar-doption>
            <ar-doption
              value="distribute-horizontal"
              :disabled="!props.editorState?.canDistributeSelection"
            >
              <template #icon>
                <img :src="distributeHorizontallyIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              等间距横向分布
            </ar-doption>
            <ar-doption
              value="distribute-vertical"
              :disabled="!props.editorState?.canDistributeSelection"
            >
              <template #icon>
                <img :src="distributeVerticallyIcon" alt="" class="h-4 w-4 object-contain" />
              </template>
              等间距纵向分布
            </ar-doption>
          </template>
        </ar-dropdown>

        <ar-dropdown @select="handleZoomSelect" :popup-max-height="false">
          <ar-button>
            <ar-space class="flex justify-center items-center px-2">
              {{ formatter }} <icon-down />
            </ar-space>
          </ar-button>
          <template #content>
            <ar-doption value="zoom-in" class="min-w-[160px]">放大 + </ar-doption>
            <ar-doption value="zoom-out">缩小 - </ar-doption>
            <ar-doption value="zoom-fit">适合窗口</ar-doption>
            <ar-doption value="zoom-selection" :disabled="!props.editorState?.hasSelection">
              适配到选中
            </ar-doption>
            <ar-doption value="zoom-actual">实际大小</ar-doption>
            <ar-doption value="25">25%</ar-doption>
            <ar-doption value="50">50%</ar-doption>
            <ar-doption value="75">75%</ar-doption>
            <ar-doption value="100">100%</ar-doption>
            <ar-doption value="125">125%</ar-doption>
            <ar-doption value="150">150%</ar-doption>
            <ar-doption value="200">200%</ar-doption>
            <ar-doption value="400">400%</ar-doption>
          </template>
        </ar-dropdown>
      </ar-space>
    </div>

    <div class="flex items-center gap-2">
      <span
        v-if="editorStore.hasDocument"
        class="text-xs whitespace-nowrap"
        :class="saveStatus.className"
        role="status"
      >
        {{ saveStatus.label }}
      </span>
      <ar-tooltip content="保存后操作员才能看到修改（Ctrl+S）">
        <ar-button
          size="small"
          type="primary"
          :disabled="!editorStore.isDirty"
          :loading="editorStore.saveStatus === 'saving'"
          @click="editorStore.saveDocument"
        >
          保存
        </ar-button>
      </ar-tooltip>
      <ar-button size="small" @click="handleOpenPreview(false)">预览</ar-button>
      <ar-tooltip content="使用模拟数据，不连接真实设备">
        <ar-button size="small" @click="handleOpenPreview(true)">仿真预览</ar-button>
      </ar-tooltip>

      <ar-tooltip content="画布设置">
        <ar-button
          shape="circle"
          size="small"
          :type="canvasSettingVisible ? 'primary' : 'secondary'"
          @click="handleToggleSettings"
        >
          <icon-settings />
        </ar-button>
      </ar-tooltip>

      <ar-tooltip :content="isFullscreen ? '退出全屏' : '全屏'">
        <ar-button size="small" shape="circle" @click="handleToggleFullscreen">
          <icon-fullscreen-exit v-if="isFullscreen" />
          <icon-fullscreen v-else />
        </ar-button>
      </ar-tooltip>
    </div>
  </div>
</template>

<script setup>
import { computed, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { Message } from '@arco-design/web-vue'
import '@arco-design/web-vue/es/message/style/css.js'
import { useEditorStore } from '@/store/modules/useEditorStore'
import { createFullscreen } from '@/utils/fullscreen'
import { IconDown, IconUndo, IconRedo } from '@arco-design/web-vue/es/icon'
import alignBottomIcon from '@/assets/icons/align-bottom.svg'
import alignHorizontallyIcon from '@/assets/icons/align-horizontally.svg'
import alignLeftIcon from '@/assets/icons/align-left.svg'
import alignRightIcon from '@/assets/icons/align-right.svg'
import alignTopIcon from '@/assets/icons/align-top.svg'
import alignVerticallyIcon from '@/assets/icons/align-vertically.svg'
import distributeHorizontallyIcon from '@/assets/icons/distribute-horizontally.svg'
import distributeVerticallyIcon from '@/assets/icons/distribute-vertically.svg'

const SAVE_STATUSES = {
  saved: { label: '已保存', className: 'text-gray-400' },
  unsaved: { label: '未保存', className: 'text-amber-600' },
  saving: { label: '正在保存', className: 'text-gray-400' },
  failed: { label: '保存失败', className: 'text-red-600' },
}
const saveStatus = computed(() => SAVE_STATUSES[editorStore.saveStatus])

const canvasSettingVisible = defineModel('canvasSettingVisible', { default: false })

const emit = defineEmits(['check-screen'])

const props = defineProps({
  getStage: {
    type: Function,
    default: null,
  },
  getMainLayer: {
    type: Function,
    default: null,
  },
  canvasControls: {
    type: Object,
    default: null,
  },
  editorActions: {
    type: Object,
    default: null,
  },
  editorState: {
    type: Object,
    default: null,
  },
})

const editorStore = useEditorStore()
const MIN_SCALE = 0.2
const MAX_SCALE = 4
const SCALE_STEP = 0.1
const scaleValue = computed(() => editorStore.editViewport.scale)
const { canUndo, canRedo } = storeToRefs(editorStore)

const handleUndo = () => {
  editorStore.editorActions.undo?.()
}

const handleRedo = () => {
  editorStore.editorActions.redo?.()
}

const formatter = computed(() => {
  const currentScale = scaleValue.value
  if (!isFinite(currentScale) || currentScale <= 0) {
    return '100%'
  }
  return `${Math.round(currentScale * 100)}%`
})

const zoomIn = () => {
  if (props.canvasControls?.zoomIn) {
    props.canvasControls.zoomIn()
    return
  }

  const newScale = Math.min(MAX_SCALE, scaleValue.value + SCALE_STEP)
  editorStore.canvasControls.setScale(newScale)
}

const zoomOut = () => {
  if (props.canvasControls?.zoomOut) {
    props.canvasControls.zoomOut()
    return
  }

  const newScale = Math.max(MIN_SCALE, scaleValue.value - SCALE_STEP)
  editorStore.canvasControls.setScale(newScale)
}

const zoomToFit = () => {
  if (props.canvasControls?.zoomToFit) {
    props.canvasControls.zoomToFit()
  }
}

const zoomToSelection = () => {
  props.editorActions?.zoomToSelection?.()
}

const zoomToActualSize = () => {
  if (props.canvasControls?.zoomToActualSize) {
    props.canvasControls.zoomToActualSize()
    return
  }

  editorStore.canvasControls.setScale(1)
}

const setScalePercent = (percent) => {
  const newScale = percent / 100
  if (isFinite(newScale) && newScale > 0) {
    if (props.canvasControls?.setScale) {
      props.canvasControls.setScale(newScale)
      return
    }

    editorStore.canvasControls.setScale(newScale)
  }
}

const handleZoomSelect = (value) => {
  switch (value) {
    case 'zoom-in':
      zoomIn()
      break
    case 'zoom-out':
      zoomOut()
      break
    case 'zoom-fit':
      zoomToFit()
      break
    case 'zoom-selection':
      zoomToSelection()
      break
    case 'zoom-actual':
      zoomToActualSize()
      break
    default: {
      const scalePercent = parseFloat(value)
      if (!isNaN(scalePercent) && scalePercent > 0) {
        setScalePercent(scalePercent)
      } else {
        console.warn('Invalid scale percentage:', value)
      }
    }
  }
}

const handleEditSelect = (value) => {
  switch (value) {
    case 'copy':
      props.editorActions?.copySelection?.()
      break
    case 'cut':
      props.editorActions?.cutSelection?.()
      break
    case 'paste':
      props.editorActions?.pasteSelection?.()
      break
    case 'duplicate':
      props.editorActions?.duplicateSelection?.()
      break
    case 'select-all':
      props.editorActions?.selectAll?.()
      break
    case 'toggle-lock':
      props.editorActions?.toggleLockSelection?.()
      break
    case 'group':
      props.editorActions?.groupSelection?.()
      break
    case 'ungroup':
      props.editorActions?.ungroupSelection?.()
      break
    case 'layer-up':
      props.editorActions?.moveSelectionForward?.()
      break
    case 'layer-down':
      props.editorActions?.moveSelectionBackward?.()
      break
    case 'layer-top':
      props.editorActions?.bringSelectionToFront?.()
      break
    case 'layer-bottom':
      props.editorActions?.sendSelectionToBack?.()
      break
    case 'delete':
      props.editorActions?.deleteSelection?.()
      break
    case 'check-screen':
      emit('check-screen')
      break
  }
}

const handleArrangeSelect = (value) => {
  switch (value) {
    case 'align-left':
      props.editorActions?.alignSelectionLeft?.()
      break
    case 'align-right':
      props.editorActions?.alignSelectionRight?.()
      break
    case 'align-top':
      props.editorActions?.alignSelectionTop?.()
      break
    case 'align-bottom':
      props.editorActions?.alignSelectionBottom?.()
      break
    case 'align-center-horizontal':
      props.editorActions?.alignSelectionCenterHorizontally?.()
      break
    case 'align-center-vertical':
      props.editorActions?.alignSelectionCenterVertically?.()
      break
    case 'distribute-horizontal':
      props.editorActions?.distributeSelectionHorizontally?.()
      break
    case 'distribute-vertical':
      props.editorActions?.distributeSelectionVertically?.()
      break
  }
}

const { isFullscreen, toggle: toggleFullscreen, dispose: disposeFullscreen } = createFullscreen()
onUnmounted(disposeFullscreen)

const handleToggleFullscreen = async () => {
  try {
    await toggleFullscreen()
  } catch {
    Message.error(isFullscreen.value ? '无法退出全屏' : '无法进入全屏')
  }
}

const handleToggleSettings = () => {
  canvasSettingVisible.value = !canvasSettingVisible.value
}

const handleOpenPreview = (simulate) => {
  props.editorActions?.openPreview?.({ simulate })
}
</script>
}
