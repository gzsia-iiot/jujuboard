type AnimationFrameCallback = (time: number) => void
type TestResizeObserver = {
  callback: ResizeObserverCallback
  elements: Set<HTMLDivElement>
  disconnected: boolean
}

const setGlobal = (
  key: 'document' | 'requestAnimationFrame' | 'cancelAnimationFrame' | 'ResizeObserver',
  value: unknown,
) => {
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
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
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
  const observers = new Set<TestResizeObserver>()
  let nextFrameId = 1

  class MockResizeObserver {
    private observer: TestResizeObserver

    constructor(callback: ResizeObserverCallback) {
      this.observer = { callback, elements: new Set(), disconnected: false }
      observers.add(this.observer)
    }

    observe(element: HTMLDivElement) {
      this.observer.elements.add(element)
    }

    disconnect() {
      this.observer.disconnected = true
      this.observer.elements.clear()
      observers.delete(this.observer)
    }
  }

  const restoreGlobals = [
    setGlobal('document', document),
    setGlobal('ResizeObserver', MockResizeObserver),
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
    getResizeObserverCount: () => observers.size,
    resizeContainer: (container: HTMLDivElement, width: number, height: number) => {
      Object.assign(container, { clientWidth: width, clientHeight: height })
      for (const observer of observers) {
        if (!observer.elements.has(container)) continue
        observer.callback(
          [{ contentRect: { width, height } } as ResizeObserverEntry],
          observer as unknown as ResizeObserver,
        )
      }
    },
    flushAnimationFrames: () => {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach((callback) => callback(16))
    },
    settleAnimationFrames: () => {
      for (let count = 0; count < 10 && frames.size > 0; count += 1) {
        const callbacks = [...frames.values()]
        frames.clear()
        callbacks.forEach((callback) => callback(16))
      }
    },
    restore: () => {
      frames.clear()
      restoreGlobals.reverse().forEach((restore) => restore())
    },
  }
}
