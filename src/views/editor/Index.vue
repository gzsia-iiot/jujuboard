<template>
  <div>
    编辑器页面

    <div class="relative">
      <v-stage v-if="isReady" :config="{ width: 800, height: 800 }" class="absolute top-0 left-0">
        <v-layer>
          <konva-html
            :group-props="{ x: 100, y: 100, width: 200, height: 200 }"
            :div-props="{
              style: { background: 'lightblue', padding: '10px', border: '1px solid black' },
            }"
            :transform="true"
            parent-node="#html-container"
          >
            <h3>这是一个 DOM 元素</h3>
            <ar-input placeholder="输入文本" />
            <ar-button @click="handleClick">点击我</ar-button>
          </konva-html>
        </v-layer>
      </v-stage>
      <div id="html-container" class="absolute top-0 left-0"></div>
    </div>
  </div>
</template>

<script setup>
import KonvaHtml from '@/components/KonvaHtml.vue'
import { ref, onMounted } from 'vue'
const handleClick = () => {
  alert('按钮被点击了！')
}

const isReady = ref(false)

onMounted(() => {
  isReady.value = true
})
</script>
