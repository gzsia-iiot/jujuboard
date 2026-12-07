type AnimationFrameCallback = (time: number) => void

const setGlobal = (key: 'document' | 'requestAnimationFrame' | 'cancelAnimationFrame', value: unknown) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  return () => {
    if (previous) {
      Object.defineProperty(globalThis, key, previous)
    } else {
      Reflect.deleteProperty(globalThis, key)
    }
  }
}

const createContext = (canvas: { width: number; height: number }) => {
  const gradient = { addColorStop: () => {} }
  const target = {
    canvas,
    measureText: (text: unknown) => ({ width: String(text).length * 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
  }

  return new Proxy(target, {
    get(object, property) {
      if (property in object) {
        return object[property as keyof typeof object]
      }
      return () => {}
    },
  })
}

export const installKonvaTestEnvironment = () => {
  const document = {
    createElement: (tagName: string) => {
      if (tagName !== 'canvas') {
        return { style: {} }
      }

      const canvas = {
        width: 0,
        height: 0,
        style: {} as Record<string, string>,
        getContext: () => context,
        toDataURL: () => '',
      }
      const context = createContext(canvas)
      return canvas
    },
  }
  const frames = new Map<number, AnimationFrameCallback>()
  let nextFrameId = 1

  const restoreGlobals = [
    setGlobal('document', document),
    setGlobal('requestAnimationFrame', (callback: AnimationFrameCallback) => {
      const id = nextFrameId++
      frames.set(id, callback)
      return id
    }),
    setGlobal('cancelAnimationFrame', (id: number) => {
      frames.delete(id)
    }),
  ]

  return {
    createContainer: (width = 1280, height = 720) =>
      ({ clientWidth: width, clientHeight: height, style: {} }) as HTMLDivElement,
    getPendingFrameCount: () => frames.size,
    flushAnimationFrames: () => {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach((callback) => callback(16))
    },
    restore: () => {
      frames.clear()
      restoreGlobals.reverse().forEach((restore) => restore())
    },
  }
}
