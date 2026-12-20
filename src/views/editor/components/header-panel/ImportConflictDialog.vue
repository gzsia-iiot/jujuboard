<template>
  <ar-modal
    :visible="Boolean(conflict)"
    title="已有相同标识的画面"
    width="520px"
    :mask-closable="false"
    @cancel="emit('choose', 'cancel')"
  >
    <template v-if="conflict">
      <p>
        {{ conflict.isCurrent ? '当前画面' : '已有画面' }}“{{ conflict.title }}”（{{
          conflict.error || `${conflict.nodeCount} 个图元`
        }}）与导入的文件标识相同：{{ conflict.screenId }}
      </p>
      <ul class="mt-3 list-disc pl-5 text-gray-500">
        <li>替换：先打开导入的内容，点击“保存”后才替换原来的画面。原画面中还没有保存的修改会丢失。</li>
        <li>导入为新画面：两个画面都保留，其他画面中的跳转仍指向原来的画面。</li>
      </ul>
    </template>
    <template #footer>
      <ar-button @click="emit('choose', 'cancel')">取消</ar-button>
      <ar-button status="danger" @click="emit('choose', 'replace')">替换</ar-button>
      <ar-button type="primary" @click="emit('choose', 'new')">导入为新画面</ar-button>
    </template>
  </ar-modal>
</template>

<script setup lang="ts">
import type { ImportConflict } from '@/store/modules/useEditorStore'

defineProps<{ conflict: ImportConflict | null }>()
const emit = defineEmits<{ choose: [choice: 'replace' | 'new' | 'cancel'] }>()
</script>
