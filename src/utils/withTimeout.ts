export const withTimeout = <T>(task: Promise<T>, milliseconds: number, message: string) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds)
    }),
  ]).finally(() => clearTimeout(timer))
}
