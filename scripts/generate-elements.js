import fs from 'fs'
import path from 'path'
import { imageSize } from 'image-size'

// __dirname 在 ES Module 中不可用，用以下方式获取当前文件所在目录
import { fileURLToPath } from 'url'
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// 定义源目录和目标文件路径
const elementsSourceDir = path.resolve(__dirname, '../public/elements')
const manifestFilePath = path.resolve(__dirname, '../public/elements-manifest.json')

// 最终的json
const results = []

/**
 * 递归遍历目录并生成图元信息的函数
 * @param {string} dirPath - 当前要遍历的目录的物理路径
 * @param {string} webPath - 对应的 Web 访问路径
 * @returns {Array} - 包含分类和图元对象的数组
 */
function traverseDirectory(dirPath, webPath) {
  const items = fs.readdirSync(dirPath)

  for (const item of items) {
    const fullPath = path.join(dirPath, item)
    const stat = fs.statSync(fullPath)

    if (stat.isDirectory()) {
      traverseDirectory(fullPath, `${webPath}/${item}`)
    } else if (
      stat.isFile() &&
      (item.endsWith('.svg') ||
        item.endsWith('.png') ||
        item.endsWith('.jpg') ||
        item.endsWith('.jpeg') ||
        item.endsWith('.gif') ||
        item.endsWith('.webp'))
    ) {
      // 如果是 SVG 或 PNG 文件，则视为一个图元
      const fileType = path.extname(item).substring(1) // 'svg' or 'png'

      const name = path.basename(item, `.${fileType}`) // '矩形'
      let width = 100
      let height = 100
      if (!item.endsWith('.svg')) {
        const buffer = fs.readFileSync(fullPath)
        const dimensions = imageSize(buffer)
        width = dimensions.width
        height = dimensions.height
      }

      results.push({
        id: `${webPath}/${item}`.replace(/\//g, '-'), // 生成唯一ID
        name: name,
        component: 'konva-image',
        category: webPath.split('/').pop(), // 使用最后一部分作为分类
        type: fileType, // 'svg' or 'png'
        url: `${webPath}/${item}`, // Web 可访问的 URL
        width: width,
        height: height,
      })
    }
  }
}

// 主执行函数
function generateManifest() {
  console.log('🚀 Generating elements manifest...')
  try {
    if (!fs.existsSync(elementsSourceDir)) {
      console.warn(`Directory not found: ${elementsSourceDir}. Skipping manifest generation.`)
      // 创建一个空的 manifest 文件，避免前端 fetch 失败
      fs.writeFileSync(manifestFilePath, JSON.stringify([]), 'utf-8')
      return
    }

    traverseDirectory(elementsSourceDir, '/elements')
    fs.writeFileSync(manifestFilePath, JSON.stringify(results, null, 2), 'utf-8')
    console.log(`✅ Manifest generated successfully at ${manifestFilePath}`)
  } catch (error) {
    console.error('❌ Error generating manifest:', error)
  }
}

// 执行生成
generateManifest()
