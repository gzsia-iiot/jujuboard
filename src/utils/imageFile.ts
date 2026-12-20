export interface LoadedImage {
  url: string
  width: number
  height: number
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const getImageSize = (url: string) =>
  new Promise<{ width: number; height: number }>((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => resolve({ width: 0, height: 0 })
    image.src = url
  })

/** 读取本地图片，内容直接保存在画面中。 */
export const readImageFile = async (file: File): Promise<LoadedImage> => {
  const url = await readAsDataUrl(file)
  return { url, ...(await getImageSize(url)) }
}
